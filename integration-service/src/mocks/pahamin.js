// MOCK PahamIn (kelompok Nadine), bentuk respons SAMA dengan kontrak v1.0 mereka
// (https://sakitkepala.stei.site/api, dicek 8 Des 2026). Untuk pengujian / saat PAHAMIN_BASE_URL kosong.
const DATA = {
  batik: [
    { question: 'Apa fungsi utama dari malam atau lilin dalam proses membatik?', answer: 'Malam berfungsi sebagai zat perintang warna agar bagian yang tertutup tidak terkena pewarna saat pencelupan.' },
    { question: 'Apa alat utama yang digunakan dalam teknik pembuatan batik tulis tradisional?', answer: 'Canting, yaitu alat untuk menorehkan cairan malam panas pada kain.' },
  ],
  'komponen perangkat keras komputer': [
    { question: 'Apa fungsi CPU pada komputer?', answer: 'CPU memproses instruksi dan menjalankan perhitungan program.' },
  ],
};

const norm = (t) => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();

function handle(path) {
  const url = new URL(path, 'http://mock');
  const limit = Number(url.searchParams.get('limit')) || 20;
  if (url.pathname === '/topics') {
    return { contract_version: '1.0', topics: Object.entries(DATA).map(([topic, items]) => ({ topic, count: items.length })).slice(0, limit) };
  }
  const topic = norm(url.searchParams.get('topic'));
  const items = (DATA[topic] || []).slice(0, limit);
  if (url.pathname === '/qa') return { contract_version: '1.0', topic, count: items.length, items };
  if (url.pathname === '/questions') return { contract_version: '1.0', topic, count: items.length, questions: items.map((i) => i.question) };
  const { UpstreamError } = require('../lib/http');
  throw new UpstreamError('PahamIn (kelompok Nadine)', 'endpoint tidak dikenal', 404);
}

// ---------- Sesi belajar dengan pertanyaan bebas (kontrak v1.0, ditambahkan 9 Des 2026) ----------
// Tiruan aturan mereka: status LOCKED -> checkpoint ringkasan (30-2000 huruf, maks. 3 percobaan)
// -> UNLOCKED dengan final_result. Kuota 5 sesi/hari per external_user_id. Setiap sesi juga
// menambah Q&A untuk topiknya (seperti di PahamIn asli).
const sessions = new Map();
const used = new Map(); // external_user_id -> jumlah sesi
const USER_LIMIT = 5;
const ID_RE = /^[A-Za-z0-9._:@-]{1,64}$/;

function fail(status, detail) {
  const { UpstreamError } = require('../lib/http');
  throw new UpstreamError('PahamIn (kelompok Nadine)', `PahamIn (kelompok Nadine) membalas HTTP ${status}`, status, { detail });
}

const view = (s, withQuota) => ({
  contract_version: '1.0',
  session_id: s.id,
  external_user_id: s.user,
  topic: s.topic,
  question: s.question,
  status: s.status,
  explanation: s.explanation,
  attempts_left: s.attemptsLeft,
  final_result: s.status === 'UNLOCKED' ? s.final : null,
  created_at: s.createdAt,
  ...(withQuota ? { quota: { user_limit: USER_LIMIT, user_remaining: USER_LIMIT - (used.get(s.user) || 0) } } : {}),
});

/** @param method 'GET' | 'POST'  @param path mis. '/sessions', '/sessions/ab12/checkpoint', '/sessions?external_user_id=u1' */
function session(method, path, body = {}) {
  const url = new URL(path, 'http://mock');
  const parts = url.pathname.split('/').filter(Boolean); // ['sessions', id?, 'checkpoint'?]
  if (method === 'POST' && parts.length === 1) {
    const user = String(body.external_user_id || '');
    const topic = norm(body.topic);
    const question = String(body.question || '').trim();
    if (!ID_RE.test(user) || topic.length < 2 || topic.length > 80 || question.length < 5 || question.length > 1000) {
      fail(422, [{ msg: 'parameter tidak valid' }]);
    }
    if ((used.get(user) || 0) >= USER_LIMIT) fail(429, { code: 'QUOTA_EXCEEDED', message: 'Kuota harian pengguna habis' });
    used.set(user, (used.get(user) || 0) + 1);
    const s = {
      id: Math.random().toString(16).slice(2).padEnd(32, '0').slice(0, 32),
      user,
      topic,
      question,
      status: 'LOCKED',
      explanation: `Penjelasan contoh tentang ${topic}: konsep utamanya dijelaskan langkah demi langkah dengan contoh sehari-hari.`,
      attemptsLeft: 3,
      final: `Jawaban lengkap contoh untuk pertanyaan "${question}".`,
      createdAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    };
    sessions.set(s.id, s);
    (DATA[topic] = DATA[topic] || []).push({ question, answer: `Jawaban konsep contoh untuk "${question}".` });
    return view(s, true);
  }
  if (method === 'GET' && parts.length === 1) {
    const user = url.searchParams.get('external_user_id');
    const list = [...sessions.values()].filter((s) => s.user === user).reverse().slice(0, 50);
    return {
      contract_version: '1.0',
      external_user_id: user,
      sessions: list.map((s) => ({ session_id: s.id, topic: s.topic, status: s.status, attempts_left: s.attemptsLeft, created_at: s.createdAt })),
    };
  }
  const s = sessions.get(parts[1]);
  const user = method === 'GET' ? url.searchParams.get('external_user_id') : body.external_user_id;
  if (!s || s.user !== user) fail(404, 'Sesi tidak ditemukan');
  if (method === 'GET' && parts.length === 2) return view(s, false);
  if (method === 'POST' && parts[2] === 'checkpoint') {
    const summary = String(body.summary || '').trim();
    if (summary.length < 30 || summary.length > 2000) fail(422, [{ msg: 'summary 30-2000 karakter' }]);
    if (s.status === 'UNLOCKED') fail(409, { code: 'ALREADY_UNLOCKED', message: 'Sesi sudah terbuka' });
    if (s.attemptsLeft <= 0) fail(409, { code: 'ATTEMPTS_EXHAUSTED', message: 'Percobaan habis' });
    s.attemptsLeft -= 1;
    // Tiruan penilaian AI: ringkasan yang menyalin penjelasan atau terlalu pendek (< 8 kata) gagal.
    const passed = !s.explanation.toLowerCase().includes(summary.toLowerCase()) && summary.split(/\s+/).length >= 8;
    if (passed) s.status = 'UNLOCKED';
    return {
      contract_version: '1.0',
      passed,
      status: s.status,
      attempts_left: s.attemptsLeft,
      locked_final: !passed && s.attemptsLeft === 0,
      feedback: passed ? 'Bagus, intinya sudah tertangkap.' : 'Belum menyebut inti konsepnya dengan kata-katamu sendiri.',
      final_result: passed ? s.final : null,
    };
  }
  fail(404, 'Not Found');
}

module.exports = { DATA, handle, session };
