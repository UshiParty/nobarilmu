// Anti-Corruption Layer untuk PahamIn / Uji Paham Belajar (kelompok Nadine, SakitKepala):
// https://sakitkepala.stei.site/api — kontrak v1.0, prefix /api/public/v1, header X-API-Key.
//   GET /public/v1/topics?limit=           -> { contract_version, topics: [{ topic, count }] }
//   GET /public/v1/qa?topic=&limit=        -> { contract_version, topic, count, items: [{ question, answer }] }
//   GET /public/v1/questions?topic=&limit= -> { contract_version, topic, count, questions: [string] }
//   POST /public/v1/sessions                 -> sesi belajar dengan pertanyaan bebas (memanggil AI, kuota)
//   POST /public/v1/sessions/{id}/checkpoint -> ringkasan pemahaman; lolos = final_result dikirim
//   GET  /public/v1/sessions[/{id}]?external_user_id=
// Topik tanpa data = 200 dengan count 0 (bukan error). 429 bila > 60 panggilan/menit per key.
// Dipakai NobarIlmu untuk: "Bahan diskusi" di Ruang Nobar (questions), "Uji pahammu" di Detail Kelas
// (qa), dan "Tanya PahamIn" (sesi). Sesuai saran mereka: Q&A timeout 5 detik + cache 10 menit
// (topik 1 jam); sesi timeout 60 detik, tanpa cache, tanpa coba-ulang otomatis.
const config = require('../config');
const { fetchJson } = require('../lib/http');
const { TtlCache, cached } = require('../lib/cache');
const mock = require('../mocks/pahamin');

const SERVICE = 'PahamIn (kelompok Nadine)';
const mode = () => (config.pahaminBaseUrl ? 'live' : 'mock');

const topicsCache = new TtlCache(60 * 60 * 1000);
const qaCache = new TtlCache(10 * 60 * 1000);
const questionsCache = new TtlCache(10 * 60 * 1000);

/** Rapikan topik seperti di sisi mereka: huruf kecil, spasi berlebih dibuang. */
const normTopic = (t) => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();

function get(path) {
  if (mode() === 'mock') return Promise.resolve(mock.handle(path));
  return fetchJson(SERVICE, `${config.pahaminBaseUrl}/public/v1${path}`, {
    headers: config.pahaminApiKey ? { 'X-API-Key': config.pahaminApiKey } : {},
    timeoutMs: config.pahaminTimeoutMs,
  });
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** @returns {Promise<{value: Array<{topic, count}>, status}>} */
function topics() {
  return cached(topicsCache, 'all', async () => {
    const raw = await get('/topics?limit=100');
    return (Array.isArray(raw && raw.topics) ? raw.topics : [])
      .filter((t) => t && typeof t.topic === 'string')
      .map((t) => ({ topic: normTopic(t.topic), count: Number(t.count) || 0 }));
  });
}

/** @returns {Promise<{value: Array<{question, answer}>, status}>} */
function qa(topic, limit = 8) {
  const key = normTopic(topic);
  return cached(qaCache, `${key}|${limit}`, async () => {
    const raw = await get(`/qa?topic=${encodeURIComponent(key)}&limit=${limit}`);
    return (Array.isArray(raw && raw.items) ? raw.items : [])
      .filter((i) => i && typeof i.question === 'string' && typeof i.answer === 'string')
      .map((i) => ({ question: str(i.question, 300), answer: str(i.answer, 800) }));
  });
}

/** @returns {Promise<{value: string[], status}>} */
function questions(topic, limit = 10) {
  const key = normTopic(topic);
  return cached(questionsCache, `${key}|${limit}`, async () => {
    const raw = await get(`/questions?topic=${encodeURIComponent(key)}&limit=${limit}`);
    // Pertanyaan yang sama persis (beda kapital/spasi) cukup tampil sekali.
    const seen = new Set();
    return (Array.isArray(raw && raw.questions) ? raw.questions : [])
      .filter((q) => typeof q === 'string' && q.trim())
      .map((q) => str(q, 300))
      .filter((q) => {
        const k = q.toLowerCase();
        return seen.has(k) ? false : seen.add(k);
      });
  });
}

// ---------- Sesi belajar "Tanya PahamIn" ----------
// Pengguna NobarIlmu dikenali di PahamIn lewat external_user_id = "nbi-<id pengguna>" (ID internal,
// bukan email/nama, sesuai saran mereka). PahamIn sendiri membatasi sesi hanya bisa dibaca oleh
// API key kami + external_user_id yang sama, jadi pengguna tidak bisa membuka sesi orang lain.

const externalUserId = (userId) => `nbi-${userId}`;

function send(method, path, body) {
  if (mode() === 'mock') return Promise.resolve().then(() => mock.session(method, path, body));
  return fetchJson(SERVICE, `${config.pahaminBaseUrl}/public/v1${path}`, {
    method,
    body,
    headers: config.pahaminApiKey ? { 'X-API-Key': config.pahaminApiKey } : {},
    timeoutMs: config.pahaminSessionTimeoutMs,
  });
}

/** Bentuk sesi versi NobarIlmu (camelCase, status huruf kecil). */
function toSession(raw) {
  return {
    id: str(raw.session_id, 64),
    topic: str(raw.topic, 80),
    question: str(raw.question, 1000),
    status: raw.status === 'UNLOCKED' ? 'unlocked' : 'locked',
    explanation: str(raw.explanation, 8000),
    attemptsLeft: Number(raw.attempts_left) || 0,
    // final_result hanya ada setelah UNLOCKED (dijaga juga di sini, jangan percaya buta pada hulu)
    finalResult: raw.status === 'UNLOCKED' && typeof raw.final_result === 'string' ? raw.final_result.slice(0, 8000) : null,
    createdAt: raw.created_at || null,
    ...(raw.quota ? { quota: { userLimit: Number(raw.quota.user_limit) || 0, userRemaining: Number(raw.quota.user_remaining) || 0 } } : {}),
  };
}

/** Topik baru punya Q&A setelah sesi dibuat: buang cache supaya "Uji pahammu" ikut terbarui. */
function forgetTopic(topic) {
  topicsCache.map.delete('all');
  for (const k of [...qaCache.map.keys()]) if (k.startsWith(`${topic}|`)) qaCache.map.delete(k);
  for (const k of [...questionsCache.map.keys()]) if (k.startsWith(`${topic}|`)) questionsCache.map.delete(k);
}

async function startSession(userId, topic, question) {
  const raw = await send('POST', '/sessions', { external_user_id: externalUserId(userId), topic: normTopic(topic), question });
  const s = toSession(raw);
  forgetTopic(s.topic || normTopic(topic));
  return s;
}

async function checkpoint(userId, sessionId, summary) {
  const raw = await send('POST', `/sessions/${encodeURIComponent(sessionId)}/checkpoint`, { external_user_id: externalUserId(userId), summary });
  return {
    passed: raw.passed === true,
    status: raw.status === 'UNLOCKED' ? 'unlocked' : 'locked',
    attemptsLeft: Number(raw.attempts_left) || 0,
    lockedFinal: raw.locked_final === true,
    feedback: str(raw.feedback, 2000),
    finalResult: raw.status === 'UNLOCKED' && typeof raw.final_result === 'string' ? raw.final_result.slice(0, 8000) : null,
  };
}

async function sessionDetail(userId, sessionId) {
  return toSession(await send('GET', `/sessions/${encodeURIComponent(sessionId)}?external_user_id=${encodeURIComponent(externalUserId(userId))}`));
}

async function sessionHistory(userId) {
  const raw = await send('GET', `/sessions?external_user_id=${encodeURIComponent(externalUserId(userId))}`);
  return (Array.isArray(raw && raw.sessions) ? raw.sessions : []).map((x) => ({
    id: str(x.session_id, 64),
    topic: str(x.topic, 80),
    status: x.status === 'UNLOCKED' ? 'unlocked' : 'locked',
    attemptsLeft: Number(x.attempts_left) || 0,
    createdAt: x.created_at || null,
  }));
}

module.exports = { SERVICE, mode, topics, qa, questions, normTopic, startSession, checkpoint, sessionDetail, sessionHistory, externalUserId };
