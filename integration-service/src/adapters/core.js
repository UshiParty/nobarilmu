// Klien ke microservice NobarIlmu sendiri (core-service di STB).
// Layanan integrasi tidak punya JWT_SECRET: token pengguna diteruskan apa adanya,
// jadi semua aturan otorisasi (host, anggota ruang, dsb.) tetap dijaga oleh core.
const crypto = require('node:crypto');
const config = require('../config');
const { fetchJson, HttpError, UpstreamError } = require('../lib/http');
const { TtlCache } = require('../lib/cache');

const meCache = new TtlCache(60 * 1000);

async function call(method, path, token, body) {
  try {
    return await fetchJson('NobarIlmu core', `${config.coreApiUrl}${path}`, {
      method,
      body,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (err) {
    // Error dari core (400/401/403/404/409) diteruskan apa adanya ke aplikasi.
    if (err instanceof UpstreamError && err.status >= 400 && err.status < 500 && err.body && err.body.error) {
      const e = err.body.error;
      throw new HttpError(err.status, e.code, e.message, e.details);
    }
    throw err;
  }
}

/** Pengguna dari token (di-cache 60 detik), atau null bila token tidak valid. */
async function me(token) {
  const key = crypto.createHash('sha256').update(token).digest('hex');
  const hit = meCache.get(key);
  if (hit) return hit;
  try {
    const { data } = await call('GET', '/users/me', token);
    meCache.set(key, data);
    return data;
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) return null;
    throw err;
  }
}

module.exports = {
  me,
  health: () => fetchJson('NobarIlmu core', `${config.coreApiUrl}/health`, { timeoutMs: 3000 }),
  classDetail: (token, idOrSlug) => call('GET', `/classes/${encodeURIComponent(idOrSlug)}`, token).then((r) => r.data),
  classesByTag: (token, tag) => call('GET', `/classes?tag=${encodeURIComponent(tag)}`, token).then((r) => r.data),
  room: (token, code) => call('GET', `/rooms/${encodeURIComponent(code)}`, token).then((r) => r.data),
  createQuiz: (token, code, quiz) => call('POST', `/rooms/${encodeURIComponent(code)}/quizzes`, token, quiz).then((r) => r.data),
};
