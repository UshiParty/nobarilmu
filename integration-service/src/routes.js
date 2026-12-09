// Endpoint layanan gabungan NobarIlmu (Tugas 3).
// Setiap bagian yang berasal dari layanan lain memberi tahu asal datanya:
//   source: siapa penyedianya, mode: 'live' | 'mock', status: 'ok' | 'cache' | 'unavailable'
// sehingga aplikasi tetap tampil walaupun kelompok lain mati (status 'unavailable' + pesan).
const express = require('express');
const core = require('./adapters/core');
const lensajar = require('./adapters/lensajar');
const pahamin = require('./adapters/pahamin');
const wikipedia = require('./adapters/wikipedia');
const youtube = require('./adapters/youtube');
const { matchClasses, bestTopicForClass, pahaminTopicForClass } = require('./lib/match');
const { HttpError, UpstreamError } = require('./lib/http');

const router = express.Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (message, field) => new HttpError(400, 'VALIDATION_ERROR', message, field ? { field } : undefined);

/** Wajib login NobarIlmu; token diperiksa oleh core (layanan ini tidak menyimpan rahasia JWT). */
const requireUser = ah(async (req, _res, next) => {
  const h = req.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  const user = token ? await core.me(token) : null;
  if (!user) throw new HttpError(401, 'UNAUTHORIZED', 'Silakan login terlebih dahulu');
  req.token = token;
  req.user = user;
  next();
});

const unavailable = (source, mode, err) => ({ source, mode, status: 'unavailable', message: `${err.message}. Coba lagi nanti.` });

/** Ubah kegagalan LensAjar menjadi pesan yang jelas untuk pengguna. */
function lensajarError(err) {
  if (!(err instanceof UpstreamError)) return err;
  const map = {
    400: [400, 'VALIDATION_ERROR', 'Nama benda atau foto belum diisi.'],
    404: [404, 'NOT_FOUND', 'LensAjar tidak mengenali benda atau topik ini.'],
    413: [413, 'IMAGE_TOO_LARGE', 'Foto terlalu besar, coba lagi.'],
    422: [422, 'UNCLEAR_IMAGE', 'Benda di foto kurang jelas. Coba foto lebih dekat dan terang, atau ketik namanya.'],
    503: [503, 'UPSTREAM_UNAVAILABLE', 'Pengenalan foto LensAjar sedang tidak aktif. Ketik nama bendanya saja.'],
  };
  const m = map[err.status];
  if (m) return new HttpError(m[0], m[1], m[2]);
  return new HttpError(503, 'UPSTREAM_UNAVAILABLE', `${err.message}. Coba lagi sebentar.`);
}

router.get(
  '/health',
  ah(async (_req, res) => {
    const coreOk = await core.health().then(() => true, () => false);
    res.json({
      status: 'ok',
      service: 'nobarilmu-integration',
      core: coreOk ? 'up' : 'down',
      upstreams: { lensajar: lensajar.mode(), pahamin: pahamin.mode(), wikipedia: 'live', youtube: youtube.enabled() ? 'live' : 'off' },
      time: new Date().toISOString(),
    });
  })
);

// ---------- Scan benda (LensAjar) -> topik belajar + kelas mini NobarIlmu yang cocok ----------

const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

router.post(
  '/scan',
  requireUser,
  ah(async (req, res) => {
    const b = req.body || {};
    let scan;
    try {
      if (typeof b.image === 'string' && b.image) {
        const mimeType = b.mimeType || 'image/jpeg';
        if (!IMAGE_MIME.includes(mimeType)) throw bad('Foto harus JPEG, PNG, atau WebP', 'image');
        if (b.image.startsWith('data:')) throw bad('Kirim base64 tanpa awalan data:', 'image');
        if (b.image.length > 4 * 1024 * 1024) throw new HttpError(413, 'IMAGE_TOO_LARGE', 'Foto terlalu besar (maks ~3 MB)');
        scan = await lensajar.scanByImage(b.image, mimeType);
      } else {
        const object = typeof b.object === 'string' ? b.object.trim() : '';
        if (object.length < 2) throw bad('Nama benda minimal 2 huruf', 'object');
        if (object.length > 60) throw bad('Nama benda maksimal 60 huruf', 'object');
        scan = (await lensajar.scanByName(object)).value;
      }
    } catch (err) {
      throw lensajarError(err);
    }
    const classes = matchClasses(scan, await core.allClasses(req.token));
    res.json({ data: { source: lensajar.SERVICE, mode: lensajar.mode(), ...scan, classes } });
  })
);

// Materi satu topik LensAjar: ringkasan, poin penting, aktivitas, kuis (format soal Kuis Live NobarIlmu).
router.get(
  '/lensajar/topics/:id',
  requireUser,
  ah(async (req, res) => {
    const id = String(req.params.id);
    if (!/^[a-z0-9-]{1,150}$/.test(id)) throw bad('ID topik tidak valid', 'id');
    let result;
    try {
      result = await lensajar.content(id);
    } catch (err) {
      throw lensajarError(err);
    }
    res.json({ data: { source: lensajar.SERVICE, mode: lensajar.mode(), status: result.status, ...result.value } });
  })
);

// ---------- Detail Kelas: Ringkasan Topik (Wikipedia) + "Uji pahammu" (PahamIn) ----------
// "Coba di sekitarmu" (LensAjar) punya endpoint sendiri (/nearby) karena LensAjar bisa 6–60 detik:
// bagian yang cepat tidak boleh ikut menunggu bagian yang lambat.

/** Kata yang di-scan untuk sebuah kelas: judul kelas memberi topik LensAjar yang paling nyambung
 *  (dicoba 8 Des: "Sains di Dapur" -> "Reaksi Kimia Pengembang Roti", sedangkan tag "eksperimen" -> "Metode Ilmiah"). */
const scanSeed = (cls) => cls.title;
const NEARBY_DEADLINE_MS = 20000;

/** Gagal bila lebih lama dari `ms`; permintaan aslinya tetap jalan dan hasilnya masuk cache. */
function withDeadline(promise, ms, service) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UpstreamError(service, `${service} masih memproses (lebih dari ${ms / 1000} detik)`)), ms);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

async function nearbyFor(cls) {
  const seed = scanSeed(cls);
  const scan = await lensajar.scanByName(seed);
  const topic = bestTopicForClass(scan.value, cls);
  if (!topic) return { source: lensajar.SERVICE, mode: lensajar.mode(), status: scan.status, seed, topic: null };
  const c = await lensajar.content(topic.id);
  return {
    source: lensajar.SERVICE,
    mode: lensajar.mode(),
    status: scan.status === 'cache' || c.status === 'cache' ? 'cache' : 'ok',
    seed,
    topic: { id: topic.id, title: c.value.title || topic.title, subject: topic.subject, level: topic.level, aiGenerated: topic.aiGenerated },
    activity: c.value.activity,
    keyPoints: c.value.keyPoints.slice(0, 3),
    quizCount: c.value.quiz.length,
  };
}

/** Siapkan cache LensAjar untuk semua kelas di belakang layar (paling sering 1x / 30 menit). */
let lastWarm = 0;
function warmNearby(token) {
  if (lensajar.mode() !== 'live' || Date.now() - lastWarm < 30 * 60 * 1000) return;
  lastWarm = Date.now();
  (async () => {
    const classes = await core.allClasses(token);
    for (const c of classes) {
      try {
        await nearbyFor({ title: c.title, tags: c.tags });
      } catch {
        // gagal satu kelas tidak apa-apa; dicoba lagi saat kelas itu dibuka
      }
    }
  })().catch(() => {});
}

router.get(
  '/classes/:idOrSlug/context',
  requireUser,
  ah(async (req, res) => {
    const cls = await core.classDetail(req.token, req.params.idOrSlug);
    warmNearby(req.token);

    const topicP = cls.wikiTitle
      ? wikipedia
          .summary(cls.wikiTitle)
          .then(({ value, status }) => ({ source: 'Wikipedia', mode: 'live', status, ...value }))
          .catch((err) => unavailable('Wikipedia', 'live', err))
      : Promise.resolve(null);

    // Tanya-jawab konsep dari PahamIn (kelompok Nadine).
    const faqP = (async () => {
      const t = await pahaminTopicFor(cls);
      if (!t.topic) return { source: pahamin.SERVICE, mode: pahamin.mode(), status: t.status === 'cache' ? 'cache' : 'empty', topic: null, items: [] };
      const r = await pahamin.qa(t.topic, 6);
      const status = r.value.length === 0 ? 'empty' : t.status === 'cache' || r.status === 'cache' ? 'cache' : 'ok';
      return { source: pahamin.SERVICE, mode: pahamin.mode(), status, topic: t.topic, items: r.value };
    })().catch((err) => ({ ...unavailable(pahamin.SERVICE, pahamin.mode(), err), topic: null, items: [] }));

    const [topic, faq] = await Promise.all([topicP, faqP]);
    res.json({ data: { classId: cls.id, topic, faq } });
  })
);

// "Coba di sekitarmu": aktivitas & poin penting dari topik LensAjar yang paling cocok dengan kelas.
router.get(
  '/classes/:idOrSlug/nearby',
  requireUser,
  ah(async (req, res) => {
    const cls = await core.classDetail(req.token, req.params.idOrSlug);
    try {
      res.json({ data: await withDeadline(nearbyFor(cls), NEARBY_DEADLINE_MS, lensajar.SERVICE) });
    } catch (err) {
      res.json({ data: { ...unavailable(lensajar.SERVICE, lensajar.mode(), err), topic: null } });
    }
  })
);

// ---------- Video terkait dari YouTube (belum dikurasi) ----------
// Untuk topik yang belum punya kelas mini (mis. scan "bunga"). Pengguna bisa menonton langsung dan
// mengusulkannya ke kurator (POST /videos di core dengan proposedTopic). Tidak pernah langsung jadi kelas.

router.get(
  '/youtube/related',
  requireUser,
  ah(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 60) throw bad('Kata kunci 2–60 huruf', 'q');
    // topic (opsional): judul topik belajar yang lebih spesifik, mis. dari LensAjar.
    const topic = typeof req.query.topic === 'string' ? req.query.topic.trim().slice(0, 100) : '';
    const base = { source: youtube.SERVICE, mode: 'live', curated: false, query: q };
    if (!youtube.enabled()) {
      return res.json({ data: { ...base, mode: 'off', status: 'unavailable', message: 'Pencarian YouTube belum diatur (YOUTUBE_API_KEY di layanan integrasi).', videos: [] } });
    }
    try {
      const r = await youtube.related(q, topic);
      res.json({ data: { ...base, searchQuery: r.searchQuery, status: r.value.length ? r.status : 'empty', videos: r.value } });
    } catch (err) {
      res.json({ data: { ...base, ...unavailable(youtube.SERVICE, 'live', err), videos: [] } });
    }
  })
);

// ---------- Ruang Nobar: "Bahan diskusi" dari PahamIn (kelompok Nadine) ----------

/** Topik PahamIn untuk sebuah kelas, dari daftar /topics (cache 1 jam). */
async function pahaminTopicFor(cls) {
  const { value, status } = await pahamin.topics();
  return { topic: pahaminTopicForClass(cls, value), status };
}

router.get(
  '/classes/:idOrSlug/discussion',
  requireUser,
  ah(async (req, res) => {
    const cls = await core.classDetail(req.token, req.params.idOrSlug);
    const base = { source: pahamin.SERVICE, mode: pahamin.mode() };
    try {
      const t = await pahaminTopicFor(cls);
      if (!t.topic) return res.json({ data: { ...base, status: 'empty', topic: null, questions: [] } });
      const q = await pahamin.questions(t.topic, 10);
      const status = q.value.length === 0 ? 'empty' : t.status === 'cache' || q.status === 'cache' ? 'cache' : 'ok';
      res.json({ data: { ...base, status, topic: t.topic, questions: q.value } });
    } catch (err) {
      res.json({ data: { ...unavailable(pahamin.SERVICE, pahamin.mode(), err), topic: null, questions: [] } });
    }
  })
);

// ---------- "Tanya PahamIn": sesi belajar dengan pertanyaan bebas (PahamIn, kelompok Nadine) ----------
// Pengguna bertanya bebas tentang topik kelas / hasil scan -> AI PahamIn memberi penjelasan ->
// pengguna menulis ringkasan pemahaman (checkpoint, maks. 3x) -> jawaban lengkap baru terbuka.
// Memanggil AI mereka dan memakai kuota (5 sesi/hari per pengguna, 100/hari untuk NobarIlmu), jadi
// input diperiksa dulu di sini, tidak ada coba-ulang otomatis, dan tidak ada cache.

/** Ubah kegagalan sesi PahamIn menjadi pesan yang jelas untuk pengguna NobarIlmu. */
function pahaminSessionError(err, { creating = false } = {}) {
  if (!(err instanceof UpstreamError)) return err;
  const code = err.body && err.body.detail && typeof err.body.detail === 'object' && !Array.isArray(err.body.detail) ? err.body.detail.code : null;
  switch (err.status) {
    case 0:
      return creating
        ? new HttpError(504, 'UPSTREAM_TIMEOUT', 'PahamIn belum menjawab dalam 60 detik. Sesimu mungkin sudah terbuat: cek Riwayat dulu sebelum bertanya lagi.')
        : new HttpError(504, 'UPSTREAM_TIMEOUT', 'PahamIn belum menjawab dalam 60 detik. Coba lagi sebentar.');
    case 401:
      return new HttpError(503, 'UPSTREAM_UNAVAILABLE', 'Akses NobarIlmu ke PahamIn sedang ditolak (API key). Kabari pengelola NobarIlmu.');
    case 404:
      return new HttpError(404, 'NOT_FOUND', 'Sesi Tanya PahamIn tidak ditemukan.');
    case 409:
      return code === 'ALREADY_UNLOCKED'
        ? new HttpError(409, 'ALREADY_UNLOCKED', 'Sesi ini sudah terbuka. Muat ulang untuk melihat jawabannya.')
        : new HttpError(409, 'ATTEMPTS_EXHAUSTED', 'Kesempatan menulis ringkasan (3x) sudah habis. Mulai pertanyaan baru, ya.');
    case 422:
      return new HttpError(400, 'VALIDATION_ERROR', 'Isian belum sesuai aturan PahamIn. Periksa panjang pertanyaan / ringkasan.');
    case 429:
      if (code === 'QUOTA_EXCEEDED') return new HttpError(429, 'QUOTA_EXCEEDED', 'Jatah 5 pertanyaan Tanya PahamIn-mu hari ini sudah habis. Coba lagi besok (reset 00.00 WIB).');
      if (code === 'PARTNER_QUOTA_EXCEEDED') return new HttpError(429, 'PARTNER_QUOTA_EXCEEDED', 'Jatah harian NobarIlmu di PahamIn sudah habis. Coba lagi besok (reset 00.00 WIB).');
      return new HttpError(429, 'RATE_LIMITED', 'PahamIn sedang ramai. Tunggu 1 menit lalu coba lagi.');
    case 503:
      return new HttpError(503, 'UPSTREAM_UNAVAILABLE', 'AI PahamIn sedang tidak tersedia. Jatah dan kesempatanmu tidak terpotong, coba lagi sebentar.');
    default:
      return new HttpError(503, 'UPSTREAM_UNAVAILABLE', `${err.message}. Coba lagi sebentar.`);
  }
}

const textField = (v, field, min, max, label) => {
  const t = typeof v === 'string' ? v.trim() : '';
  if (t.length < min || t.length > max) throw bad(`${label} ${min}–${max} huruf`, field);
  return t;
};
const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const sessionId = (id) => {
  if (!SESSION_ID.test(id)) throw new HttpError(404, 'NOT_FOUND', 'Sesi Tanya PahamIn tidak ditemukan.');
  return id;
};
const sessionBase = () => ({ source: pahamin.SERVICE, mode: pahamin.mode() });

router.post(
  '/pahamin/sessions',
  requireUser,
  ah(async (req, res) => {
    const b = req.body || {};
    const topic = textField(b.topic, 'topic', 2, 80, 'Topik');
    const question = textField(b.question, 'question', 5, 1000, 'Pertanyaan');
    try {
      const s = await pahamin.startSession(req.user.id, topic, question);
      res.status(201).json({ data: { ...sessionBase(), ...s } });
    } catch (err) {
      throw pahaminSessionError(err, { creating: true });
    }
  })
);

router.get(
  '/pahamin/sessions',
  requireUser,
  ah(async (req, res) => {
    try {
      res.json({ data: { ...sessionBase(), status: 'ok', sessions: await pahamin.sessionHistory(req.user.id) } });
    } catch (err) {
      if (!(err instanceof UpstreamError)) throw err;
      res.json({ data: { ...unavailable(pahamin.SERVICE, pahamin.mode(), err), sessions: [] } });
    }
  })
);

router.get(
  '/pahamin/sessions/:id',
  requireUser,
  ah(async (req, res) => {
    try {
      res.json({ data: { ...sessionBase(), ...(await pahamin.sessionDetail(req.user.id, sessionId(req.params.id))) } });
    } catch (err) {
      throw pahaminSessionError(err);
    }
  })
);

router.post(
  '/pahamin/sessions/:id/checkpoint',
  requireUser,
  ah(async (req, res) => {
    const id = sessionId(req.params.id);
    const summary = textField((req.body || {}).summary, 'summary', 30, 2000, 'Ringkasan');
    try {
      res.json({ data: { ...sessionBase(), ...(await pahamin.checkpoint(req.user.id, id, summary)) } });
    } catch (err) {
      throw pahaminSessionError(err);
    }
  })
);

module.exports = { router };
