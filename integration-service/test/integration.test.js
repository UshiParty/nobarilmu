// Uji layanan integrasi melawan core-service asli (in-process, database sementara)
// dan server mock LensAjar (bentuk respons sama dengan API asli). Tidak butuh internet.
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

const config = require('../src/config');
const intApp = require('../src/app');
const { createMockApp, MOCK_KEY } = require('../mock-upstreams');
const { matchClasses, pahaminTopicForClass } = require('../src/lib/match');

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
const failNext = { count: 0 };
const lastSearch = {};

before(async () => {
  seedIfEmpty();
  const coreUrl = await listen(coreApp);
  mockUrl = await listen(createMockApp({ failNext, lastSearch }));
  config.coreApiUrl = `${coreUrl}/api`;
  config.wikipediaBaseUrl = `${mockUrl}/wiki`;
  config.lensajarBaseUrl = '';
  config.pahaminBaseUrl = '';
  intUrl = await listen(intApp);
  const login = await fetch(`${coreUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'riko@nobarilmu.test', password: 'rahasia-uji-123' }),
  }).then((r) => r.json());
  token = login.token;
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

const live = () => {
  config.lensajarBaseUrl = `${mockUrl}/lensajar`;
  config.lensajarApiKey = MOCK_KEY;
};

test('tanpa login ditolak', async () => {
  assert.equal((await call('POST', '/scan', { object: 'roda' }, { auth: false })).status, 401);
});

test('health melaporkan mode LensAjar', async () => {
  const r = await call('GET', '/health', undefined, { auth: false });
  assert.equal(r.body.core, 'up');
  assert.deepEqual(r.body.upstreams, { lensajar: 'mock', pahamin: 'mock', wikipedia: 'live', youtube: 'off' });
});

test('pencocokan benda -> kelas mini memakai tag, tag umum saja tidak cukup', () => {
  const classes = [
    { id: 1, tags: ['batik', 'budaya', 'sejarah'], videoCount: 4 },
    { id: 3, tags: ['banjir', 'lingkungan'], videoCount: 3 },
  ];
  const scan = (title) => ({ object: 'x', detected: { name: 'x' }, topics: [{ title, reason: '' }] });
  assert.deepEqual(matchClasses(scan('Sejarah dan Asal-Usul Batik'), classes).map((c) => c.id), [1]);
  assert.deepEqual(matchClasses(scan('Peran Selokan Mencegah Banjir'), classes).map((c) => c.id), [3]);
  assert.deepEqual(matchClasses(scan('Sejarah Kerajaan'), classes), [], 'hanya "sejarah" (umum) tidak cukup');
  assert.deepEqual(matchClasses(scan('Sejarah dan Seni Budaya Banten'), [{ id: 8, tags: ['gamelan', 'seni', 'budaya'], videoCount: 4 }]), [], 'tag umum saja (seni, budaya) tidak cukup');
  // Kasus nyata: scan "bunga" -> topik bermapel Matematika & Seni Budaya; tidak boleh cocok dengan Lingkaran/Gamelan.
  const bunga = { object: 'bunga', detected: { name: 'bunga' }, topics: [
    { title: 'Bagian-Bagian Tumbuhan dan Fungsinya', subject: 'Biologi', reason: '' },
    { title: 'Menghitung Jumlah Kelopak Bunga', subject: 'Matematika', reason: 'Belajar matematika dari bunga' },
    { title: 'Merangkai Bunga', subject: 'Seni Budaya', reason: 'seni dan budaya merangkai' },
  ] };
  const real = [{ id: 6, tags: ['lingkaran', 'matematika', 'roda', 'geometri'], videoCount: 3 }, { id: 8, tags: ['gamelan', 'musik', 'seni', 'budaya', 'jawa'], videoCount: 4 }];
  assert.deepEqual(matchClasses(bunga, real), []);
  assert.deepEqual(matchClasses(scan('Membatik'), classes), [], 'harus kata utuh');
});

test('scan nama benda (jalur HTTP live): topik LensAjar + kelas mini yang cocok', async () => {
  live();
  const r = await call('POST', '/scan', { object: 'Canting' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.mode, 'live');
  assert.equal(r.body.data.aiGuess, true);
  assert.equal(r.body.data.topics[0].aiGenerated, true);
  assert.deepEqual(r.body.data.classes.map((c) => c.slug), ['asal-usul-batik']);

  const roda = await call('POST', '/scan', { object: 'roda' });
  assert.equal(roda.body.data.aiGuess, false);
  assert.equal(roda.body.data.topics.length, 2);
  assert.deepEqual(roda.body.data.classes.map((c) => c.slug), ['lingkaran-di-sekitar-kita'], 'roda -> topik lingkaran -> kelas Lingkaran');
  assert.deepEqual(roda.body.data.classes[0].matchedTags.sort(), ['lingkaran', 'roda']);

  const none = await call('POST', '/scan', { object: 'kursi' });
  assert.deepEqual(none.body.data.classes, [], 'benda tanpa topik -> tidak ada kelas');
});

test('scan foto: diteruskan ke /scan/image, foto buram -> 422 dengan pesan jelas', async () => {
  live();
  const ok = await call('POST', '/scan', { image: 'QUJD', mimeType: 'image/jpeg' });
  assert.equal(ok.body.data.detected.name, 'Roda Sepeda');
  const blur = await call('POST', '/scan', { image: 'BURAM', mimeType: 'image/jpeg' });
  assert.equal(blur.status, 422);
  assert.match(blur.body.error.message, /kurang jelas/);
  const bad = await call('POST', '/scan', { image: 'data:image/jpeg;base64,QUJD' });
  assert.equal(bad.status, 400);
});

test('validasi input scan', async () => {
  assert.equal((await call('POST', '/scan', { object: 'a' })).status, 400);
  assert.equal((await call('POST', '/scan', {})).status, 400);
});

test('materi topik -> format soal Kuis Live NobarIlmu', async () => {
  live();
  const r = await call('GET', '/lensajar/topics/lingkaran');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.activity, 'Ukur diameter roda sepeda lalu hitung kelilingnya.');
  assert.deepEqual(r.body.data.quiz[1], { question: 'Rumus luas lingkaran…', options: ['pi x d', '2 pi r', 'pi x r^2', 'r x r'], correctIndex: 2 });
  assert.equal((await call('GET', '/lensajar/topics/tidak-ada')).status, 404);
  assert.equal((await call('GET', '/lensajar/topics/..%2Fetc')).status, 400);
});

test('LensAjar gagal sekali (500) -> dicoba ulang otomatis', async () => {
  live();
  failNext.count = 1;
  const r = await call('POST', '/scan', { object: 'selokan' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.classes.map((c) => c.slug), ['siaga-banjir']);
});

test('Detail Kelas: Wikipedia (context) dan "Coba di sekitarmu" LensAjar (nearby) terpisah', async () => {
  config.lensajarBaseUrl = '';
  const r = await call('GET', '/classes/asal-usul-batik/context');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.topic.title, 'Batik');
  assert.equal(r.body.data.nearby, undefined, 'LensAjar tidak ikut di context supaya tidak memperlambat');
  // Mock tidak mengenal "batik" -> tidak ada topik, tapi halaman tetap jalan.
  const n = await call('GET', '/classes/asal-usul-batik/nearby');
  assert.equal(n.body.data.seed, 'Asal-usul Batik');
  assert.equal(n.body.data.topic, null);
});

test('LensAjar mati -> scan 503 dengan pesan, Detail Kelas tetap jalan', async () => {
  config.lensajarBaseUrl = 'http://127.0.0.1:9';
  const scan = await call('POST', '/scan', { object: 'meja' });
  assert.equal(scan.status, 503);
  assert.match(scan.body.error.message, /LensAjar/);
  const near = await call('GET', '/classes/siaga-banjir/nearby');
  assert.equal(near.status, 200);
  assert.equal(near.body.data.status, 'unavailable');
  const ctx = await call('GET', '/classes/siaga-banjir/context');
  assert.equal(ctx.body.data.topic.title, 'Banjir', 'Wikipedia tetap tampil');

  // Hasil scan yang pernah berhasil tetap tersedia dari cache.
  const cachedScan = await call('POST', '/scan', { object: 'canting' });
  assert.equal(cachedScan.status, 200);
  config.lensajarBaseUrl = '';
});

// ---------------- PahamIn (kelompok Nadine) ----------------

test('PahamIn: pencocokan kelas -> topik (tag persis, kata utuh, judul)', () => {
  const topics = [
    { topic: 'batik', count: 10 },
    { topic: 'komponen perangkat keras komputer', count: 3 },
    { topic: 'rekursi', count: 4 },
    { topic: 'nyanyi', count: 0 },
  ];
  assert.equal(pahaminTopicForClass({ title: 'Asal-usul Batik', tags: ['batik', 'budaya'] }, topics), 'batik');
  assert.equal(pahaminTopicForClass({ title: 'Cara Kerja Internet', tags: ['internet', 'komputer'] }, topics), 'komponen perangkat keras komputer');
  assert.equal(pahaminTopicForClass({ title: 'Mengenal Gamelan', tags: ['gamelan', 'musik'] }, topics), null);
  assert.equal(pahaminTopicForClass({ title: 'Nyanyi Bersama', tags: [] }, topics), null, 'topik dengan count 0 diabaikan');
});

test('PahamIn live (HTTP ke mock kontrak v1.0): bahan diskusi untuk Ruang Nobar', async () => {
  config.pahaminBaseUrl = `${mockUrl}/pahamin`;
  config.pahaminApiKey = MOCK_KEY;
  const r = await call('GET', '/classes/asal-usul-batik/discussion');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.mode, 'live');
  assert.equal(r.body.data.topic, 'batik');
  assert.equal(r.body.data.questions.length, 2);

  const none = await call('GET', '/classes/mengenal-gamelan/discussion');
  assert.equal(none.body.data.status, 'empty', 'topik tanpa data = kosong, bukan error');
});

test('PahamIn: tanya-jawab di Detail Kelas', async () => {
  const r = await call('GET', '/classes/asal-usul-batik/context');
  assert.equal(r.body.data.faq.topic, 'batik');
  assert.equal(r.body.data.faq.items[0].answer.length > 0, true);
  const g = await call('GET', '/classes/mengenal-gamelan/context');
  assert.equal(g.body.data.faq.status, 'empty');
});

test('PahamIn mati -> bagian diskusi "tidak tersedia", halaman tetap jalan', async () => {
  config.pahaminBaseUrl = 'http://127.0.0.1:9';
  const r = await call('GET', '/classes/cara-kerja-internet/discussion');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'unavailable');
  // Yang sudah pernah diambil tetap tersedia dari cache.
  const cachedR = await call('GET', '/classes/asal-usul-batik/discussion');
  assert.equal(cachedR.body.data.questions.length, 2);
  config.pahaminBaseUrl = '';
});

// ---------------- YouTube: video terkait (belum dikurasi) ----------------

test('Tanya PahamIn (HTTP ke mock kontrak v1.0): tanya -> checkpoint gagal -> lolos -> jawaban terbuka', async () => {
  config.pahaminBaseUrl = `${mockUrl}/pahamin`;
  config.pahaminApiKey = MOCK_KEY;
  try {
    assert.equal((await call('POST', '/pahamin/sessions', { topic: 'batik', question: 'Apa?' })).status, 400);

    const start = await call('POST', '/pahamin/sessions', { topic: '  Asal-usul   Batik ', question: 'Kenapa batik pakai malam?' });
    assert.equal(start.status, 201);
    const s = start.body.data;
    assert.equal(s.topic, 'asal-usul batik');
    assert.equal(s.status, 'locked');
    assert.equal(s.finalResult, null);
    assert.equal(s.attemptsLeft, 3);
    assert.ok(s.explanation.length > 0);
    assert.equal(s.quota.userLimit, 5);

    // ringkasan terlalu pendek ditolak di sini, tidak memakai kesempatan
    assert.equal((await call('POST', `/pahamin/sessions/${s.id}/checkpoint`, { summary: 'pendek' })).status, 400);

    const copy = await call('POST', `/pahamin/sessions/${s.id}/checkpoint`, { summary: s.explanation });
    assert.equal(copy.body.data.passed, false);
    assert.equal(copy.body.data.finalResult, null);
    assert.equal(copy.body.data.attemptsLeft, 2);

    const ok = await call('POST', `/pahamin/sessions/${s.id}/checkpoint`, {
      summary: 'Malam menutup bagian kain supaya pewarna tidak masuk, jadi motifnya tetap terlihat.',
    });
    assert.equal(ok.body.data.passed, true);
    assert.equal(ok.body.data.status, 'unlocked');
    assert.ok(ok.body.data.finalResult);

    const again = await call('POST', `/pahamin/sessions/${s.id}/checkpoint`, { summary: 'x'.repeat(40) });
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, 'ALREADY_UNLOCKED');

    const detail = await call('GET', `/pahamin/sessions/${s.id}`);
    assert.equal(detail.body.data.status, 'unlocked');
    const history = await call('GET', '/pahamin/sessions');
    assert.ok(history.body.data.sessions.some((x) => x.id === s.id));

    // pertanyaan tadi langsung menambah tanya-jawab topik itu (cache topik dibuang)
    const qa = await call('GET', '/classes/asal-usul-batik/context');
    assert.equal(qa.body.data.faq.status, 'ok');

    // AI mereka mati -> 503 dengan pesan jelas
    failNext.count = 1;
    const down = await call('POST', '/pahamin/sessions', { topic: 'gamelan', question: 'Apa itu laras pelog?' });
    assert.equal(down.status, 503);
    assert.match(down.body.error.message, /tidak terpotong/);
    assert.equal((await call('GET', '/pahamin/sessions/bukan-sesi-saya')).status, 404);
  } finally {
    config.pahaminBaseUrl = '';
    config.pahaminApiKey = '';
    failNext.count = 0;
  }
});

test('YouTube: tanpa key -> fitur mati dengan pesan jelas', async () => {
  config.youtubeApiKey = '';
  const r = await call('GET', '/youtube/related?q=bunga');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'unavailable');
  assert.match(r.body.data.message, /YOUTUBE_API_KEY/);
});

test('YouTube: hanya video Indonesia, 1–20 menit, boleh di-embed; ditandai belum dikurasi', async () => {
  config.youtubeApiKey = MOCK_KEY;
  config.youtubeBaseUrl = `${mockUrl}/youtube`;
  const r = await call('GET', '/youtube/related?q=Bunga');
  assert.equal(r.body.data.curated, false);
  assert.deepEqual(r.body.data.videos.map((v) => v.youtubeId), ['bungaID0001'], 'buang: bahasa Inggris, 2 jam, embed mati, 30 detik, lirik lagu, kategori Musik');
  assert.equal(lastSearch.videoCategoryId, '27', 'hanya kategori Education');
  assert.equal(lastSearch.q, 'bunga materi pelajaran');

  // Topik belajar dari LensAjar dipakai sebagai kata kunci yang lebih spesifik.
  await call('GET', '/youtube/related?q=bunga&topic=' + encodeURIComponent('Bagian-bagian bunga dan fungsinya'));
  assert.equal(lastSearch.q, 'bagian-bagian bunga dan fungsinya materi pelajaran');
  assert.equal(r.body.data.videos[0].title, 'Bagian-bagian Bunga & Fungsinya');
  assert.equal(r.body.data.videos[0].durationSec, 270);
  const none = await call('GET', '/youtube/related?q=xyzxyz');
  assert.equal(none.body.data.status, 'empty');
  assert.equal((await call('GET', '/youtube/related?q=a')).status, 400);

  // YouTube mati -> hasil yang pernah ada tetap dari cache.
  config.youtubeBaseUrl = 'http://127.0.0.1:9';
  const cachedR = await call('GET', '/youtube/related?q=bunga');
  assert.equal(cachedR.body.data.videos.length, 1);
  const down = await call('GET', '/youtube/related?q=kupu-kupu');
  assert.equal(down.body.data.status, 'unavailable');
  config.youtubeApiKey = '';
});
