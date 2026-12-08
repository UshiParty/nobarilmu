// Anti-Corruption Layer untuk LensAjar (kelompok Dita): https://imut.stei.site/api
// Mereka: kenali benda (nama atau foto) -> topik belajar lintas mapel, plus materi per topik
//         (ringkasan, poin penting, aktivitas, kuis pilihan ganda).
// Kita pakai untuk: Scan benda -> kelas mini NobarIlmu, soal Kuis Live, dan "Coba di sekitarmu".
//
// Kontrak (dari halaman docs mereka, dicek 8 Des 2026), header x-api-key:
//   POST /scan        {"object":"roda"}
//   POST /scan/image  {"image":"<base64 tanpa data:>","mimeType":"image/jpeg"}
//     -> { object, detected:{id,name,emoji}, confidence?, candidate_topics:[{id,topic,subject,level,minutes,reason,ai?}] }
//   GET  /content/:topicId
//     -> { id, title, subject, level, minutes, summary, keyPoints[], activity, quiz:[{q,options[],answer}], resources[] }
// Topik ber-"ai": true dibuat AI mereka saat itu juga, jadi panggilan bisa 3–8 detik dan kadang gagal (5xx).
// Bila bentuk API mereka berubah, cukup ubah file ini.
const config = require('../config');
const { fetchJson, UpstreamError } = require('../lib/http');
const { TtlCache, cached } = require('../lib/cache');
const mock = require('../mocks/lensajar');

const SERVICE = 'LensAjar (kelompok Dita)';
const mode = () => (config.lensajarBaseUrl ? 'live' : 'mock');
const headers = () => (config.lensajarApiKey ? { 'x-api-key': config.lensajarApiKey } : {});

const scanCache = new TtlCache(6 * 60 * 60 * 1000);
const contentCache = new TtlCache(6 * 60 * 60 * 1000);

/** Panggil LensAjar; coba ulang sekali bila mereka membalas 5xx (AI mereka kadang gagal). */
async function call(method, path, body, timeoutMs) {
  if (mode() === 'mock') return mock.handle(method, path, body);
  const opts = { method, body, headers: headers(), timeoutMs };
  try {
    return await fetchJson(SERVICE, `${config.lensajarBaseUrl}${path}`, opts);
  } catch (err) {
    if (err instanceof UpstreamError && err.status >= 500) {
      return fetchJson(SERVICE, `${config.lensajarBaseUrl}${path}`, opts);
    }
    throw err;
  }
}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function toScan(raw) {
  const d = (raw && raw.detected) || {};
  const topics = (Array.isArray(raw && raw.candidate_topics) ? raw.candidate_topics : [])
    .filter((t) => t && typeof t.id === 'string' && typeof t.topic === 'string')
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      title: str(t.topic, 120),
      subject: str(t.subject, 40),
      level: str(t.level, 20),
      minutes: Number(t.minutes) || null,
      reason: str(t.reason, 240),
      aiGenerated: t.ai === true,
    }));
  return {
    object: str(raw && raw.object, 60),
    detected: { id: str(d.id, 80), name: str(d.name, 60), emoji: str(d.emoji, 8) },
    confidence: typeof raw.confidence === 'number' ? raw.confidence : null,
    // Benda yang tidak ada di data inti mereka ditebak AI (id diawali "ai-").
    aiGuess: String(d.id || '').startsWith('ai-'),
    topics,
  };
}

function toContent(raw) {
  const quiz = (Array.isArray(raw.quiz) ? raw.quiz : [])
    .filter(
      (q) =>
        q &&
        typeof q.q === 'string' &&
        Array.isArray(q.options) &&
        q.options.length >= 2 &&
        q.options.length <= 4 &&
        Number.isInteger(q.answer) &&
        q.answer >= 0 &&
        q.answer < q.options.length
    )
    .map((q) => ({ question: str(q.q, 200), options: q.options.map((o) => str(String(o), 100)), correctIndex: q.answer }));
  return {
    id: raw.id,
    title: str(raw.title || raw.topic, 120),
    subject: str(raw.subject, 40),
    level: str(raw.level, 20),
    minutes: Number(raw.minutes) || null,
    summary: str(raw.summary, 800),
    keyPoints: (Array.isArray(raw.keyPoints) ? raw.keyPoints : []).map((k) => str(String(k), 240)).filter(Boolean).slice(0, 8),
    activity: str(raw.activity, 400),
    quiz,
    resources: (Array.isArray(raw.resources) ? raw.resources : [])
      .filter((r) => r && typeof r.url === 'string' && /^https?:\/\//.test(r.url))
      .slice(0, 4)
      .map((r) => ({ title: str(r.title, 120), url: r.url })),
  };
}

/** Scan dari nama benda (di-cache per nama). @returns {Promise<{value, status}>} */
function scanByName(name) {
  const key = name.trim().toLowerCase();
  return cached(scanCache, key, async () => toScan(await call('POST', '/scan', { object: key }, config.lensajarTimeoutMs)));
}

/** Scan dari foto (tidak di-cache). */
async function scanByImage(image, mimeType) {
  return toScan(await call('POST', '/scan/image', { image, mimeType }, config.lensajarTimeoutMs));
}

/** Materi satu topik (di-cache). @returns {Promise<{value, status}>} */
function content(topicId) {
  return cached(contentCache, topicId, async () => toContent(await call('GET', `/content/${encodeURIComponent(topicId)}`, undefined, config.lensajarTimeoutMs)));
}

module.exports = { SERVICE, mode, scanByName, scanByImage, content, toScan, toContent };
