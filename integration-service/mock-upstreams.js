// Server mock API kelompok lain, bentuk respons SAMA dengan API asli (dicek 8 Des 2026).
// Dipakai untuk menguji jalur HTTP "live" (timeout, error, header key) tanpa memanggil server mereka.
//
//   node mock-upstreams.js   -> http://localhost:4100
//   LENSAJAR_BASE_URL=http://localhost:4100/lensajar LENSAJAR_API_KEY=mock-key \
//   PAHAMIN_BASE_URL=http://localhost:4100/pahamin PAHAMIN_API_KEY=mock-key npm start
const express = require('express');
const lensajar = require('./src/mocks/lensajar');
const pahamin = require('./src/mocks/pahamin');

const MOCK_KEY = 'mock-key';

function createMockApp({ failNext = { count: 0 }, lastSearch = {} } = {}) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // --- LensAjar (kelompok Dita): https://imut.stei.site/api ---
  const auth = (req, res, next) =>
    req.get('x-api-key') === MOCK_KEY ? next() : res.status(401).json({ error: 'Unauthorized: missing or invalid x-api-key header' });
  // Tiruan kegagalan AI mereka (500) untuk menguji coba-ulang.
  const flaky = (_req, res, next) => (failNext.count > 0 ? (failNext.count--, res.status(500).json({ error: 'Unexpected token > in JSON' })) : next());
  const send = (res, fn) => {
    try {
      res.json(fn());
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  };
  app.post('/lensajar/scan', auth, flaky, (req, res) => send(res, () => lensajar.scan(req.body && req.body.object)));
  app.post('/lensajar/scan/image', auth, flaky, (req, res) =>
    send(res, () => {
      if (!req.body || !req.body.image) throw new lensajar.MockError(400, 'image kosong');
      if (req.body.image === 'BURAM') throw new lensajar.MockError(422, 'Benda di foto tidak jelas');
      return lensajar.SCANS.roda;
    })
  );
  app.get('/lensajar/content/:id', auth, flaky, (req, res) => send(res, () => lensajar.content(req.params.id)));

  // --- PahamIn (kelompok Nadine): https://sakitkepala.stei.site/api/public/v1 ---
  app.get(/^\/pahamin\/public\/v1\/(topics|qa|questions)$/, (req, res) => {
    if (req.get('x-api-key') !== MOCK_KEY) return res.status(401).json({ detail: 'X-API-Key tidak valid' });
    if (failNext.count > 0) {
      failNext.count--;
      return res.status(429).set('Retry-After', '60').json({ detail: 'Batas pemanggilan terlampaui' });
    }
    res.json(pahamin.handle(req.originalUrl.replace('/pahamin/public/v1', '')));
  });

  // Sesi belajar (memanggil AI di server asli). failNext di sini meniru AI mereka mati (503).
  app.all(/^\/pahamin\/public\/v1\/sessions(\/.*)?$/, (req, res) => {
    if (req.get('x-api-key') !== MOCK_KEY) return res.status(401).json({ detail: 'X-API-Key tidak valid' });
    if (failNext.count > 0) {
      failNext.count--;
      return res.status(503).json({ detail: { code: 'AI_UNAVAILABLE', message: 'AI sedang tidak tersedia' } });
    }
    try {
      res.status(req.method === 'POST' && req.path === '/pahamin/public/v1/sessions' ? 201 : 200).json(
        pahamin.session(req.method, req.originalUrl.replace('/pahamin/public/v1', ''), req.body)
      );
    } catch (err) {
      res.status(err.status || 500).json(err.body || { detail: err.message });
    }
  });

  // --- YouTube Data API v3 (search.list + videos.list), bentuk respons sama dengan API asli ---
  const YT = [
    { id: 'bungaID0001', title: 'Bagian-bagian Bunga &amp; Fungsinya', ch: 'Kanal Sains', dur: 'PT4M30S', embed: true, lang: 'id', cat: '27' },
    { id: 'bungaLAGU06', title: 'BUNGA - LIRIK VIDEO OFFICIAL', ch: 'Planet Musik', dur: 'PT6M27S', embed: true, cat: '27' },
    { id: 'bungaMUSIK7', title: 'Mengenal Bunga untuk Anak', ch: 'Label Musik', dur: 'PT4M', embed: true, cat: '10' },
    { id: 'bungaEN0002', title: 'Parts of a Flower', ch: 'English Science', dur: 'PT5M', embed: true, lang: 'en' },
    { id: 'bungaLONG03', title: 'Kuliah Botani 2 Jam', ch: 'Kampus', dur: 'PT2H', embed: true, lang: 'id' },
    { id: 'bungaNOEMB4', title: 'Bunga Langka', ch: 'TV', dur: 'PT3M', embed: false },
    { id: 'bungaSHORT5', title: 'Bunga #shorts', ch: 'Kreator', dur: 'PT30S', embed: true },
  ];
  app.get('/youtube/search', (req, res) => {
    if (req.query.key !== MOCK_KEY) return res.status(400).json({ error: { message: 'API key not valid' } });
    lastSearch.q = req.query.q;
    lastSearch.videoCategoryId = req.query.videoCategoryId;
    const items = String(req.query.q).includes('bunga') ? YT.map((v) => ({ id: { kind: 'youtube#video', videoId: v.id } })) : [];
    res.json({ items });
  });
  app.get('/youtube/videos', (req, res) => {
    const ids = String(req.query.id).split(',');
    res.json({
      items: YT.filter((v) => ids.includes(v.id)).map((v) => ({
        id: v.id,
        snippet: { title: v.title, channelTitle: v.ch, ...(v.cat ? { categoryId: v.cat } : {}), ...(v.lang ? { defaultAudioLanguage: v.lang } : {}) },
        contentDetails: { duration: v.dur },
        status: { embeddable: v.embed },
      })),
    });
  });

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
  createMockApp().listen(port, () => console.log(`[mock] API kelompok lain di http://localhost:${port} (key: ${MOCK_KEY})`));
}

module.exports = { createMockApp, MOCK_KEY };
