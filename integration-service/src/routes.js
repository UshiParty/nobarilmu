// Endpoint layanan gabungan NobarIlmu (Tugas 3).
// Setiap bagian yang berasal dari layanan lain memberi tahu asal datanya:
//   source: siapa penyedianya, mode: 'live' | 'mock', status: 'ok' | 'cache' | 'unavailable'
// sehingga aplikasi tetap tampil walaupun kelompok lain mati (status 'unavailable' + pesan).
const crypto = require('node:crypto');
const express = require('express');
const core = require('./adapters/core');
const ai = require('./adapters/ai-andin');
const scan = require('./adapters/scan-dita');
const wikipedia = require('./adapters/wikipedia');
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

router.get(
  '/health',
  ah(async (_req, res) => {
    const coreOk = await core.health().then(() => true, () => false);
    res.json({
      status: 'ok',
      service: 'nobarilmu-integration',
      core: coreOk ? 'up' : 'down',
      upstreams: { aiAndin: ai.mode(), scanDita: scan.mode(), wikipedia: 'live' },
      time: new Date().toISOString(),
    });
  })
);

// ---------- Detail Kelas: Ringkasan Topik (Wikipedia) + "Cari di sekitarmu" (kelompok Dita) ----------

router.get(
  '/classes/:idOrSlug/context',
  requireUser,
  ah(async (req, res) => {
    const cls = await core.classDetail(req.token, req.params.idOrSlug);

    const topicP = cls.wikiTitle
      ? wikipedia
          .summary(cls.wikiTitle)
          .then(({ value, status }) => ({ source: 'Wikipedia', mode: 'live', status, ...value }))
          .catch((err) => unavailable('Wikipedia', 'live', err))
      : Promise.resolve(null);

    // Konsep = tag kelas; pakai tag pertama yang dikenal layanan scan.
    const nearbyP = (async () => {
      let lastStatus = 'ok';
      for (const tag of cls.tags) {
        const { objects, status } = await scan.objectsForConcept(tag);
        if (status === 'cache') lastStatus = 'cache';
        if (objects.length) return { source: scan.SERVICE, mode: scan.mode(), status, concept: tag, objects };
      }
      return { source: scan.SERVICE, mode: scan.mode(), status: lastStatus, concept: null, objects: [] };
    })().catch((err) => ({ ...unavailable(scan.SERVICE, scan.mode(), err), concept: null, objects: [] }));

    const [topic, nearby] = await Promise.all([topicP, nearbyP]);
    res.json({ data: { classId: cls.id, topic, nearby } });
  })
);

// ---------- Beranda: benda yang sedang sering di-scan -> kelas mini yang cocok ----------

router.get(
  '/home/trending',
  requireUser,
  ah(async (req, res) => {
    let trend;
    try {
      trend = await scan.trending(5);
    } catch (err) {
      return res.json({ data: { ...unavailable(scan.SERVICE, scan.mode(), err), items: [] } });
    }
    const byConcept = {};
    for (const concept of new Set(trend.items.map((t) => t.concept))) {
      byConcept[concept] = await core.classesByTag(req.token, concept).catch(() => []);
    }
    const items = trend.items.map((t) => {
      const c = byConcept[t.concept][0];
      return { ...t, class: c ? { id: c.id, slug: c.slug, title: c.title, thumbnailUrl: c.thumbnailUrl } : null };
    });
    res.json({ data: { source: scan.SERVICE, mode: scan.mode(), status: trend.status, items } });
  })
);

// ---------- Kuis Live: soal dari AI kelompok Andin, host wajib menjelaskan dulu ----------

/** Sesi pembuatan soal disimpan sementara (1 jam). id -> { remoteId, roomCode, userId, items, expires } */
const generations = new Map();
const GENERATION_TTL_MS = 60 * 60 * 1000;

function pruneGenerations() {
  const now = Date.now();
  for (const [id, g] of generations) if (g.expires < now) generations.delete(id);
}

async function requireHostOf(req, roomCode) {
  const room = await core.room(req.token, roomCode);
  if (room.host.id !== req.user.id) throw new HttpError(403, 'FORBIDDEN', 'Hanya host yang boleh membuat soal kuis');
  return room;
}

router.post(
  '/quiz/generate',
  requireUser,
  ah(async (req, res) => {
    const b = req.body || {};
    const roomCode = String(b.roomCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(roomCode)) throw bad('Kode ruang harus 6 huruf/angka', 'roomCode');
    const summary = typeof b.summary === 'string' ? b.summary.trim() : '';
    if (summary.length < 50) throw bad('Ringkasan bagian video minimal 50 karakter', 'summary');
    if (summary.length > 2000) throw bad('Ringkasan maksimal 2000 karakter', 'summary');
    const count = b.count === undefined ? 3 : Number(b.count);
    if (!Number.isInteger(count) || count < 1 || count > 5) throw bad('Jumlah soal 1–5', 'count');

    const room = await requireHostOf(req, roomCode);
    let gen;
    try {
      gen = await ai.generateQuestions(summary, count);
    } catch (err) {
      if (err instanceof UpstreamError) {
        throw new HttpError(503, 'UPSTREAM_UNAVAILABLE', `${err.message}. Tulis soal manual dulu, atau coba lagi nanti.`);
      }
      throw err;
    }
    if (gen.items.length === 0) {
      throw new HttpError(422, 'NO_QUESTIONS', 'AI tidak menghasilkan soal yang valid. Coba ringkasan yang lebih panjang dan jelas.');
    }

    pruneGenerations();
    const id = crypto.randomBytes(8).toString('hex');
    generations.set(id, {
      remoteId: gen.remoteId,
      roomCode: room.code,
      userId: req.user.id,
      items: gen.items,
      expires: Date.now() + GENERATION_TTL_MS,
    });
    res.status(201).json({
      data: {
        generationId: id,
        source: 'Layanan AI kelompok Andin',
        mode: gen.mode,
        requiresExplanation: true,
        items: gen.items,
      },
    });
  })
);

/**
 * Host mengirim soal (boleh sudah disunting / sebagian) + penjelasannya.
 * Penjelasan dinilai oleh layanan AI kelompok Andin; bila diterima, soal disimpan ke ruang di core.
 */
router.post(
  '/quiz/generations/:id/publish',
  requireUser,
  ah(async (req, res) => {
    pruneGenerations();
    const gen = generations.get(req.params.id);
    if (!gen || gen.userId !== req.user.id) throw new HttpError(404, 'NOT_FOUND', 'Sesi soal AI tidak ditemukan atau sudah kedaluwarsa');

    const b = req.body || {};
    const explanation = typeof b.explanation === 'string' ? b.explanation.trim() : '';
    if (explanation.length < 30) throw bad('Jelaskan dulu soalnya minimal 30 karakter', 'explanation');
    if (explanation.length > 1000) throw bad('Penjelasan maksimal 1000 karakter', 'explanation');
    if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > 5) throw bad('Pilih 1–5 soal untuk dipakai', 'items');

    await requireHostOf(req, gen.roomCode);
    let verdict;
    try {
      verdict = await ai.submitExplanation(gen.remoteId, explanation);
    } catch (err) {
      if (err instanceof UpstreamError) throw new HttpError(503, 'UPSTREAM_UNAVAILABLE', `${err.message}. Coba lagi nanti.`);
      throw err;
    }
    if (!verdict.accepted) {
      throw new HttpError(422, 'EXPLANATION_REJECTED', verdict.feedback || 'Penjelasan belum diterima', { field: 'explanation' });
    }

    // Validasi akhir (detik, jumlah pilihan, dsb.) dijaga oleh core.
    const created = [];
    for (const it of b.items) {
      created.push(
        await core.createQuiz(req.token, gen.roomCode, {
          question: it.question,
          options: it.options,
          correctIndex: it.correctIndex,
          atSecond: it.atSecond,
          explanation: it.explanation || undefined,
          source: 'ai',
        })
      );
    }
    generations.delete(req.params.id);
    res.status(201).json({ data: { feedback: verdict.feedback, quizzes: created } });
  })
);

module.exports = { router };
