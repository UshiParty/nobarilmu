// Konfigurasi dari environment (.env, tidak di-commit).
// Kosongkan *_BASE_URL untuk memakai mock (API kelompok lain belum siap; diizinkan oleh guide tubes).
const trim = (u) => (u || '').trim().replace(/\/+$/, '');

const config = {
  port: Number(process.env.PORT || 4000),
  coreApiUrl: trim(process.env.CORE_API_URL) || 'https://kelompokFarizRiko.stei.site/api',

  // Kelompok Andin: AI pembuat soal (Pembangkitan Soal -> Kuis Live)
  aiBaseUrl: trim(process.env.AI_BASE_URL),
  aiApiKey: process.env.AI_API_KEY || '',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 20000),

  // Kelompok Dita: scan benda -> konsep (Pemetaan Benda-Konsep)
  scanBaseUrl: trim(process.env.SCAN_BASE_URL),
  scanApiKey: process.env.SCAN_API_KEY || '',

  wikipediaBaseUrl: trim(process.env.WIKIPEDIA_BASE_URL) || 'https://id.wikipedia.org/api/rest_v1',
  timeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS || 5000),
  userAgent: 'TugasBesar-TST/1.0 (kelompokfarizriko)',
};

module.exports = config;
