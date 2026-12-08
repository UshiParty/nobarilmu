// Anti-Corruption Layer untuk PahamIn / Uji Paham Belajar (kelompok Nadine, SakitKepala):
// https://sakitkepala.stei.site/api — kontrak v1.0, prefix /api/public/v1, header X-API-Key.
//   GET /public/v1/topics?limit=           -> { contract_version, topics: [{ topic, count }] }
//   GET /public/v1/qa?topic=&limit=        -> { contract_version, topic, count, items: [{ question, answer }] }
//   GET /public/v1/questions?topic=&limit= -> { contract_version, topic, count, questions: [string] }
// Topik tanpa data = 200 dengan count 0 (bukan error). 429 bila > 60 panggilan/menit per key.
// Dipakai NobarIlmu untuk: "Bahan diskusi" di Ruang Nobar (questions) dan "Tanya-jawab konsep"
// di Detail Kelas (qa). Sesuai saran mereka: timeout 5 detik, cache 10 menit (topik 1 jam).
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

module.exports = { SERVICE, mode, topics, qa, questions, normTopic };
