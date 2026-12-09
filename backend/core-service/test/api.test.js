// Uji end-to-end core-service: HTTP + WebSocket di database sementara.
// Jalankan:  npm test
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nobarilmu-test-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.SEED_PASSWORD = 'rahasia-uji-123';
process.env.DEMO_API_KEY = 'nbi_demo_key_untuk_uji_saja';
process.env.YOUTUBE_API_KEY = ''; // uji tanpa jaringan: pencarian YouTube mati

const http = require('node:http');
const WebSocket = require('ws');
const { seedIfEmpty } = require('../src/db/seed');
const app = require('../src/app');
const realtime = require('../src/contexts/nobar/realtime');

let server;
let base;

before(async () => {
  seedIfEmpty();
  server = http.createServer(app);
  realtime.attach(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  for (const ws of openSockets) ws.terminate();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function call(method, p, { token, apiKey, body } = {}) {
  const res = await fetch(`${base}/api${p}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(apiKey ? { 'X-API-Key': apiKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const login = async (email) => (await call('POST', '/auth/login', { body: { email, password: 'rahasia-uji-123' } })).body.token;

const openSockets = [];
/** Sambung WS dan kumpulkan pesan; `next(type)` menunggu pesan bertipe tertentu. */
function connect(code, token) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws/rooms/${code}?token=${token}`);
  openSockets.push(ws);
  const inbox = [];
  const waiters = [];
  ws.on('message', (d) => {
    const msg = JSON.parse(d.toString());
    const i = waiters.findIndex((w) => w.type === msg.type);
    if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
    else inbox.push(msg);
  });
  const next = (type, ms = 2000) => {
    const i = inbox.findIndex((m) => m.type === type);
    if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`tidak ada pesan ${type}`)), ms);
      waiters.push({ type, resolve: (m) => (clearTimeout(t), resolve(m)) });
    });
  };
  return new Promise((resolve, reject) => {
    ws.on('open', () => resolve({ ws, next, send: (m) => ws.send(JSON.stringify(m)) }));
    ws.on('error', reject);
  });
}

test('durasi video seed sesuai durasi asli YouTube', async () => {
  const token = await login('riko@nobarilmu.test');
  const { body } = await call('GET', '/classes/asal-usul-batik', { token });
  assert.equal(body.data.videos.find((x) => x.youtubeId === 'ZfIKRLlT8Vw').durationSec, 1566);
});

test('filter tag untuk kelompok scan benda (pakai API key)', async () => {
  const ok = await call('GET', '/classes?tag=Banjir', { apiKey: process.env.DEMO_API_KEY });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.data.map((c) => c.slug), ['siaga-banjir']);
  const none = await call('GET', '/classes?tag=ban', { apiKey: process.env.DEMO_API_KEY });
  assert.equal(none.body.data.length, 0, 'tag harus persis, bukan sebagian');
  const noKey = await call('GET', '/classes?tag=banjir');
  assert.equal(noKey.status, 401);
});

test('Video terkait benda untuk LensAjar: video kurasi dulu, YouTube berlabel', async () => {
  const apiKey = process.env.DEMO_API_KEY;
  const noAuth = await call('GET', '/videos/related?q=batik');
  assert.equal(noAuth.status, 401);

  const batik = await call('GET', '/videos/related?q=kain%20batik', { apiKey });
  assert.equal(batik.status, 200);
  assert.ok(batik.body.data.curated.length > 0);
  assert.ok(batik.body.data.curated.every((x) => x.curated === true && x.class.slug === 'asal-usul-batik'));
  assert.equal(batik.body.data.youtubeStatus, 'off');

  // tag umum (budaya) saja tidak cukup; topik yang lebih spesifik ikut dicocokkan
  const laptop = await call('GET', '/videos/related?q=laptop&topic=Mengenal%20Komponen%20Dasar%20Komputer', { apiKey });
  assert.deepEqual([...new Set(laptop.body.data.curated.map((x) => x.class.slug))], ['cara-kerja-internet']);
  const budaya = await call('GET', '/videos/related?q=budaya', { apiKey });
  assert.equal(budaya.body.data.curated.length, 0);

  const bad = await call('GET', '/videos/related', { apiKey });
  assert.equal(bad.status, 400);
});

test('Catatan Detik: detik harus di dalam durasi video', async () => {
  const token = await login('riko@nobarilmu.test');
  const cls = (await call('GET', '/classes/sains-di-dapur', { token })).body.data;
  const vid = cls.videos[0];
  const bad = await call('POST', `/videos/${vid.id}/notes`, { token, body: { second: vid.durationSec + 1, text: 'lewat durasi' } });
  assert.equal(bad.status, 400);
  const good = await call('POST', `/videos/${vid.id}/notes`, { token, body: { second: 30, text: 'Catatan di detik 30' } });
  assert.equal(good.status, 201);
});

test('Progres: selesai bila ditonton >= 90%', async () => {
  const token = await login('riko@nobarilmu.test');
  const vid = (await call('GET', '/classes/siaga-banjir', { token })).body.data.videos[0];
  const half = await call('PUT', `/progress/${vid.id}`, { token, body: { lastSecond: Math.floor(vid.durationSec / 2) } });
  assert.equal(half.body.data.completed, false);
  const almost = await call('PUT', `/progress/${vid.id}`, { token, body: { lastSecond: Math.ceil(vid.durationSec * 0.9) } });
  assert.equal(almost.body.data.completed, true);
});

test('Nobar + Kuis Live: alur lengkap host dan peserta', async () => {
  const host = await login('riko@nobarilmu.test');
  const guest = await login('fariz@nobarilmu.test');
  const cls = (await call('GET', '/classes/asal-usul-batik', { token: host })).body.data;
  const video = cls.videos[0];

  const room = (await call('POST', '/rooms', { token: host, body: { videoId: video.id, visibility: 'privat' } })).body.data;
  assert.match(room.code, /^[A-Z0-9]{6}$/);

  const h = await connect(room.code, host);
  await h.next('state');
  const g = await connect(room.code, guest);
  const gState = await g.next('state');
  assert.equal(gState.room.activeQuiz, null);

  // Peserta bukan pemegang remote: perintah ditolak.
  g.send({ type: 'play', positionSec: 5 });
  const err = await g.next('error');
  assert.equal(err.code, 'FORBIDDEN');

  // Host memutar video -> peserta menerima playback.
  h.send({ type: 'play', positionSec: 10 });
  const pb = await g.next('playback');
  assert.equal(pb.playback, 'playing');
  await h.next('playback'); // host juga menerima siarannya sendiri

  // Validasi soal.
  const tooFew = await call('POST', `/rooms/${room.code}/quizzes`, {
    token: host,
    body: { question: 'Apa itu batik?', options: ['Kain'], correctIndex: 0 },
  });
  assert.equal(tooFew.status, 400);
  const outOfVideo = await call('POST', `/rooms/${room.code}/quizzes`, {
    token: host,
    body: { question: 'Apa itu batik?', options: ['Kain', 'Makanan'], correctIndex: 0, atSecond: video.durationSec + 5 },
  });
  assert.equal(outOfVideo.status, 400);
  const notHost = await call('POST', `/rooms/${room.code}/quizzes`, {
    token: guest,
    body: { question: 'Apa itu batik?', options: ['Kain', 'Makanan'], correctIndex: 0 },
  });
  assert.equal(notHost.status, 403);

  const quiz = (
    await call('POST', `/rooms/${room.code}/quizzes`, {
      token: host,
      body: {
        question: 'Bahan perintang warna pada batik tulis adalah…',
        options: ['Malam (lilin)', 'Garam', 'Tepung'],
        correctIndex: 0,
        atSecond: 95,
        explanation: 'Malam menutup bagian kain agar tidak terkena warna.',
        source: 'ai',
      },
    })
  ).body.data;
  assert.equal(quiz.status, 'siap');

  // Peserta tidak melihat soal yang belum ditampilkan.
  assert.equal((await call('GET', `/rooms/${room.code}/quizzes`, { token: guest })).body.data.length, 0);

  await call('POST', `/rooms/${room.code}/quizzes/${quiz.id}/start`, { token: host });
  const shown = await g.next('quiz');
  assert.equal(shown.quiz.correctIndex, undefined, 'kunci tidak boleh bocor saat kuis tampil');
  const paused = await g.next('state');
  assert.equal(paused.room.playback, 'paused', 'video dijeda saat kuis');
  assert.equal(paused.room.activeQuiz.id, quiz.id);

  const ans = await call('POST', `/rooms/${room.code}/quizzes/${quiz.id}/answer`, { token: guest, body: { choice: 0 } });
  assert.equal(ans.status, 200);
  assert.equal((await h.next('quizProgress')).answered, 1);
  const twice = await call('POST', `/rooms/${room.code}/quizzes/${quiz.id}/answer`, { token: guest, body: { choice: 1 } });
  assert.equal(twice.status, 409);

  await call('POST', `/rooms/${room.code}/quizzes/${quiz.id}/end`, { token: host });
  const result = await g.next('quizResult');
  assert.equal(result.quiz.correctIndex, 0);
  assert.deepEqual(result.quiz.results, { counts: [1, 0, 0], answered: 1, correct: 1 });

  const late = await call('POST', `/rooms/${room.code}/quizzes/${quiz.id}/answer`, { token: host, body: { choice: 0 } });
  assert.equal(late.status, 409);

  // Oper remote lalu peserta boleh mengendalikan.
  await call('POST', `/rooms/${room.code}/remote`, { token: host, body: { userId: gState.room.members.find((m) => m.name.startsWith('Fariz')).id } });
  g.send({ type: 'seekBy', deltaSec: 10 });
  assert.equal((await h.next('playback')).by.name.startsWith('Fariz'), true);

  await call('POST', `/rooms/${room.code}/close`, { token: host });
  assert.equal((await g.next('closed')).type, 'closed');
});

test('Kurator membuat kelas baru; usulan video topik baru disetujui ke kelas itu', async () => {
  const kurator = await login('kurator@nobarilmu.test');
  const riko = await login('riko@nobarilmu.test');

  // Pengguna biasa tidak boleh membuat kelas.
  const forbidden = await call('POST', '/classes', { token: riko, body: { title: 'Mengenal Bunga', category: 'Sains', description: 'Bagian-bagian bunga.', tags: ['bunga'] } });
  assert.equal(forbidden.status, 403);

  // Usulan video untuk topik yang belum punya kelas (mis. hasil scan "bunga").
  const sub = await call('POST', '/videos', {
    token: riko,
    body: { youtubeUrl: 'https://youtu.be/abcdefghijk', proposedTopic: 'Bunga', reason: 'Menjelaskan bagian-bagian bunga dengan jelas', durationSec: 200, title: 'Bagian Bunga' },
  });
  assert.equal(sub.status, 201, JSON.stringify(sub.body));
  assert.equal(sub.body.data.proposedTopic, 'bunga');
  assert.equal(sub.body.data.classId, null);
  const noTarget = await call('POST', '/videos', { token: riko, body: { youtubeUrl: 'https://youtu.be/abcdefghijj', reason: 'Alasan yang cukup panjang di sini' } });
  assert.equal(noTarget.status, 400, 'harus ada classId atau proposedTopic');

  const pending = await call('GET', '/videos/pending', { token: kurator });
  assert.equal(pending.body.data.find((x) => x.id === sub.body.data.id).proposedTopic, 'bunga');

  // Menyetujui tanpa kelas tujuan ditolak.
  const noClass = await call('PATCH', `/videos/${sub.body.data.id}/review`, { token: kurator, body: { decision: 'disetujui' } });
  assert.equal(noClass.status, 400);
  assert.equal(noClass.body.error.details.field, 'classId');

  // Validasi kelas baru.
  const badCat = await call('POST', '/classes', { token: kurator, body: { title: 'Mengenal Bunga', category: 'Botani', description: 'Bagian-bagian bunga.', tags: ['bunga'] } });
  assert.equal(badCat.status, 400);

  const cls = await call('POST', '/classes', {
    token: kurator,
    body: { title: 'Mengenal Bunga!', category: 'Sains', description: 'Bagian-bagian bunga dan fungsinya.', tags: ['Bunga', 'tumbuhan', 'bunga'], wikiTitle: 'Bunga' },
  });
  assert.equal(cls.status, 201);
  assert.equal(cls.body.data.slug, 'mengenal-bunga');
  assert.deepEqual(cls.body.data.tags, ['bunga', 'tumbuhan']);
  const dupCls = await call('POST', '/classes', { token: kurator, body: { title: 'Mengenal bunga', category: 'Sains', description: 'Duplikat judul kelas.', tags: ['bunga'] } });
  assert.equal(dupCls.status, 409);

  const ok = await call('PATCH', `/videos/${sub.body.data.id}/review`, { token: kurator, body: { decision: 'disetujui', classId: cls.body.data.id } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.data.classId, cls.body.data.id);

  const detail = await call('GET', '/classes/mengenal-bunga', { token: riko });
  assert.equal(detail.body.data.videos.length, 1);
  const byTag = await call('GET', '/classes?tag=bunga', { token: riko });
  assert.deepEqual(byTag.body.data.map((c) => c.slug), ['mengenal-bunga']);
});
