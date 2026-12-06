// Uji layanan integrasi melawan core-service asli (in-process, database sementara)
// dan server mock kelompok lain. Tidak butuh internet.
// Jalankan:  npm test   (butuh  npm install  di ../backend/core-service juga)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nobarilmu-int-'));
process.env.DB_PATH = path.join(tmp, 'core.db');
process.env.JWT_SECRET = 'y'.repeat(40);
process.env.SEED_PASSWORD = 'rahasia-uji-123';

const CORE = path.join(__dirname, '..', '..', 'backend', 'core-service', 'src');
const { seedIfEmpty } = require(path.join(CORE, 'db', 'seed'));
const coreApp = require(path.join(CORE, 'app'));
const realtime = require(path.join(CORE, 'contexts', 'nobar', 'realtime'));

const config = require('../src/config');
const intApp = require('../src/app');
const { createMockApp } = require('../mock-upstreams');

const servers = [];
const listen = (handler) =>
  new Promise((resolve) => {
    const s = http.createServer(handler);
    servers.push(s);
    s.listen(0, () => resolve(`http://127.0.0.1:${s.address().port}`));
  });

let intUrl;
let mockUrl;
let token;
let roomCode;

before(async () => {
  seedIfEmpty();
  const coreServer = http.createServer(coreApp);
  realtime.attach(coreServer);
  servers.push(coreServer);
  const coreUrl = await new Promise((r) => coreServer.listen(0, () => r(`http://127.0.0.1:${coreServer.address().port}`)));
  mockUrl = await listen(createMockApp());
  config.coreApiUrl = `${coreUrl}/api`;
  config.wikipediaBaseUrl = `${mockUrl}/wiki`;
  config.aiBaseUrl = '';
  config.scanBaseUrl = '';
  intUrl = await listen(intApp);

  const login = await fetch(`${coreUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'riko@nobarilmu.test', password: 'rahasia-uji-123' }),
  }).then((r) => r.json());
  token = login.token;

  const cls = await fetch(`${coreUrl}/api/classes/asal-usul-batik`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  const room = await fetch(`${coreUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ videoId: cls.data.videos[0].id, visibility: 'privat' }),
  }).then((r) => r.json());
  roomCode = room.data.code;
});

after(() => {
  for (const s of servers) s.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function call(method, p, body, { auth = true } = {}) {
  const res = await fetch(`${intUrl}/api${p}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

const SUMMARY =
  'Batik adalah teknik menghias kain dengan malam lalu dicelup pewarna. Malam berfungsi sebagai perintang warna pada bagian kain. ' +
  'Batik diakui UNESCO sebagai warisan budaya takbenda pada tahun 2009. Motif parang berasal dari lingkungan keraton Jawa.';

test('tanpa login ditolak', async () => {
  const r = await call('GET', '/home/trending', undefined, { auth: false });
  assert.equal(r.status, 401);
});

test('health melaporkan mode tiap hulu', async () => {
  const r = await call('GET', '/health', undefined, { auth: false });
  assert.equal(r.body.core, 'up');
  assert.deepEqual(r.body.upstreams, { aiAndin: 'mock', scanDita: 'mock', wikipedia: 'live' });
});

test('konteks kelas: Wikipedia + "Cari di sekitarmu" (mode mock)', async () => {
  const r = await call('GET', '/classes/asal-usul-batik/context');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.topic.title, 'Batik');
  assert.equal(r.body.data.nearby.mode, 'mock');
  assert.equal(r.body.data.nearby.concept, 'batik');
  assert.ok(r.body.data.nearby.objects.length > 0);
});

test('trending: benda -> kelas mini lewat ?tag=, konsep tanpa kelas -> null', async () => {
  const r = await call('GET', '/home/trending');
  const items = r.body.data.items;
  assert.equal(items.find((i) => i.concept === 'banjir').class.slug, 'siaga-banjir');
  assert.equal(items.find((i) => i.concept === 'lingkaran').class, null);
});

test('jalur live (HTTP ke server mock kontrak DRAF) dan kelompok lain mati', async () => {
  config.scanBaseUrl = `${mockUrl}/scan`;
  const live = await call('GET', '/classes/sains-di-dapur/context');
  assert.equal(live.body.data.nearby.mode, 'live');
  assert.equal(live.body.data.nearby.concept, 'eksperimen');

  // Kelompok Dita mati, tapi data siaga-banjir belum pernah di-cache -> unavailable, halaman tetap jalan.
  config.scanBaseUrl = 'http://127.0.0.1:9';
  const down = await call('GET', '/classes/siaga-banjir/context');
  assert.equal(down.status, 200);
  assert.equal(down.body.data.nearby.status, 'unavailable');
  assert.equal(down.body.data.topic.title, 'Banjir', 'Wikipedia tetap tampil');

  // Yang pernah berhasil dipakai dari cache.
  const cachedR = await call('GET', '/classes/sains-di-dapur/context');
  assert.equal(cachedR.body.data.nearby.objects.length > 0, true);
  config.scanBaseUrl = '';
});

test('Kuis Live dari AI: wajib dijelaskan dulu, lalu tersimpan di core', async () => {
  const shortSummary = await call('POST', '/quiz/generate', { roomCode, summary: 'terlalu pendek' });
  assert.equal(shortSummary.status, 400);

  const gen = await call('POST', '/quiz/generate', { roomCode, summary: SUMMARY, count: 2 });
  assert.equal(gen.status, 201, JSON.stringify(gen.body));
  assert.equal(gen.body.data.requiresExplanation, true);
  assert.equal(gen.body.data.items.length, 2);
  const it = gen.body.data.items[0];
  assert.ok(it.options[it.correctIndex]);

  const items = gen.body.data.items.map((x) => ({ ...x, atSecond: 60 }));
  const rejected = await call('POST', `/quiz/generations/${gen.body.data.generationId}/publish`, {
    explanation: 'oke sudah benar semua ya ini',
    items,
  });
  assert.equal(rejected.status, 400, 'kurang dari 30 karakter ditolak sebelum dikirim ke AI');

  const tooFewWords = await call('POST', `/quiz/generations/${gen.body.data.generationId}/publish`, {
    explanation: 'sudahbenarsemuanyasudahkuperiksabaik',
    items,
  });
  assert.equal(tooFewWords.status, 422);
  assert.equal(tooFewWords.body.error.code, 'EXPLANATION_REJECTED');

  const ok = await call('POST', `/quiz/generations/${gen.body.data.generationId}/publish`, {
    explanation: 'Soal pertama benar karena malam memang dipakai untuk menahan warna pada kain batik.',
    items,
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.data.quizzes.length, 2);
  assert.equal(ok.body.data.quizzes[0].source, 'ai');
  assert.equal(ok.body.data.quizzes[0].status, 'siap');

  const again = await call('POST', `/quiz/generations/${gen.body.data.generationId}/publish`, {
    explanation: 'Soal pertama benar karena malam memang dipakai untuk menahan warna pada kain batik.',
    items,
  });
  assert.equal(again.status, 404, 'sesi hanya bisa dipakai sekali');
});

test('AI kelompok Andin mati -> 503 dengan pesan untuk tulis manual', async () => {
  config.aiBaseUrl = 'http://127.0.0.1:9';
  const r = await call('POST', '/quiz/generate', { roomCode, summary: SUMMARY });
  assert.equal(r.status, 503);
  assert.match(r.body.error.message, /manual/);
  config.aiBaseUrl = `${mockUrl}/ai`;
  const live = await call('POST', '/quiz/generate', { roomCode, summary: SUMMARY, count: 1 });
  assert.equal(live.status, 201);
  assert.equal(live.body.data.mode, 'live');
  config.aiBaseUrl = '';
});
