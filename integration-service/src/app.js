const express = require('express');
const { router } = require('./routes');
const { HttpError, UpstreamError } = require('./lib/http');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Foto scan (base64, ~768 px) butuh batas lebih besar; rute lain tetap kecil.
const smallJson = express.json({ limit: '20kb' });
const scanJson = express.json({ limit: '5mb' });
app.use((req, res, next) => (req.path === '/api/scan' ? scanJson : smallJson)(req, res, next));

app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

// Batas pemanggilan sederhana: 60 request / menit per IP (layanan ini memanggil kelompok lain).
const hits = new Map();
app.use((req, res, next) => {
  const now = Date.now();
  const key = req.ip;
  const h = hits.get(key);
  if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60000 });
  else if (++h.n > 60) {
    return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Terlalu banyak permintaan, tunggu sebentar.' } });
  }
  if (hits.size > 5000) hits.clear();
  next();
});

app.use('/api', router);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'Endpoint tidak ditemukan')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
  }
  if (err instanceof UpstreamError) {
    return res.status(502).json({ error: { code: 'UPSTREAM_ERROR', message: `${err.message}. Coba lagi nanti.` } });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Data yang dikirim terlalu besar' } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Body bukan JSON yang valid' } });
  }
  console.error(err);
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan di layanan integrasi' } });
});

module.exports = app;
