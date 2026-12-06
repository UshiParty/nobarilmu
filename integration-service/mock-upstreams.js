// Server mock untuk API kelompok lain, mengikuti DRAF kontrak di folder contracts/.
// Pengganti Postman mock server: dipakai untuk menguji jalur "live" layanan integrasi
// (HTTP sungguhan, timeout, error) sebelum API asli kelompok Andin & Dita tersedia.
//
//   node mock-upstreams.js            -> http://localhost:4100
//   AI_BASE_URL=http://localhost:4100/ai  SCAN_BASE_URL=http://localhost:4100/scan  npm start
const express = require('express');
const aiMock = require('./src/mocks/ai');
const scanMock = require('./src/mocks/scan');

function createMockApp() {
  const app = express();
  app.use(express.json());

  // --- DRAF kontrak AI kelompok Andin ---
  app.post('/ai/generations', (req, res) => {
    const { context, count = 3 } = req.body || {};
    if (typeof context !== 'string' || !context.trim()) return res.status(400).json({ message: 'context wajib diisi' });
    res.json(aiMock.generate({ context, count: Math.min(Number(count) || 3, 5) }));
  });
  app.post('/ai/generations/:id/explanations', (req, res) => {
    const verdict = aiMock.explain(req.params.id, req.body || {});
    if (!verdict) return res.status(404).json({ message: 'generation tidak ditemukan' });
    res.json(verdict);
  });

  // --- DRAF kontrak scan kelompok Dita ---
  app.get('/scan/concepts/:concept/objects', (req, res) => {
    const found = scanMock.objectsFor(req.params.concept);
    if (!found) return res.status(404).json({ message: 'konsep tidak dikenal' });
    res.json(found);
  });
  app.get('/scan/objects/trending', (req, res) => res.json(scanMock.trending(Math.min(Number(req.query.limit) || 5, 20))));

  // --- Pengganti Wikipedia untuk pengujian tanpa internet ---
  app.get('/wiki/page/summary/:title', (req, res) =>
    res.json({
      title: req.params.title.replace(/_/g, ' '),
      extract: `Ringkasan contoh untuk ${req.params.title}.`,
      content_urls: { mobile: { page: `https://id.m.wikipedia.org/wiki/${req.params.title}` } },
    })
  );
  return app;
}

if (require.main === module) {
  const port = Number(process.env.MOCK_PORT || 4100);
  createMockApp().listen(port, () => console.log(`[mock] API kelompok lain (DRAF) di http://localhost:${port}`));
}

module.exports = { createMockApp };
