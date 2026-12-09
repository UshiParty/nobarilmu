// Bounded context: Katalog (core: Kurasi Kelas Mini, supporting: Sumbangan Video)
// Hulu bagi konteks lain: Catatan Detik, Nobar, dan Belajar hanya menyimpan videoId.
const express = require('express');
const { db } = require('../../db');
const v = require('../../shared/validate');
const { ah, badRequest, notFound, conflict, forbidden } = require('../../shared/errors');
const { requireUser, requireUserOrApiKey, requireRole } = require('../../shared/auth');
const { fetchVideoMeta, thumbnailUrl, relatedVideos } = require('./youtube');

const router = express.Router();

// ---------- helper ----------

const CLASS_SUMMARY_SQL = `
  SELECT c.*,
         COUNT(v.id)                  AS video_count,
         COALESCE(SUM(v.duration_sec), 0) AS total_duration_sec,
         (SELECT youtube_id FROM videos
            WHERE class_id = c.id AND status = 'disetujui'
            ORDER BY position LIMIT 1) AS cover_youtube_id
  FROM classes c
  LEFT JOIN videos v ON v.class_id = c.id AND v.status = 'disetujui'
  WHERE c.status = 'terbit'`;

function toClassSummary(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    tags: JSON.parse(row.tags || '[]'),
    videoCount: row.video_count,
    totalDurationSec: row.total_duration_sec,
    thumbnailUrl: row.cover_youtube_id ? thumbnailUrl(row.cover_youtube_id) : null,
  };
}

function toVideo(row) {
  return {
    id: row.id,
    youtubeId: row.youtube_id,
    title: row.title,
    durationSec: row.duration_sec,
    classId: row.class_id,
    position: row.position,
    status: row.status,
    thumbnailUrl: thumbnailUrl(row.youtube_id),
    ...(row.proposed_topic ? { proposedTopic: row.proposed_topic } : {}),
  };
}

/** "Mengenal Bunga!" -> "mengenal-bunga" */
function slugify(title) {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function publishedClass(id, field = 'classId') {
  if (!db.prepare("SELECT 1 FROM classes WHERE id = ? AND status = 'terbit'").get(id)) {
    throw badRequest('Kelas mini tujuan tidak ditemukan', { field });
  }
  return id;
}

function findClass(idOrSlug) {
  const byId = /^\d+$/.test(idOrSlug);
  return db
    .prepare(`SELECT * FROM classes WHERE ${byId ? 'id' : 'slug'} = ? AND status = 'terbit'`)
    .get(byId ? Number(idOrSlug) : idOrSlug);
}

// ---------- kelas mini ----------

router.get('/classes', requireUserOrApiKey, (req, res) => {
  const where = [];
  const params = [];
  if (req.query.q) {
    const q = `%${String(req.query.q).trim().toLowerCase()}%`;
    where.push('(LOWER(c.title) LIKE ? OR LOWER(c.tags) LIKE ? OR LOWER(c.description) LIKE ?)');
    params.push(q, q, q);
  }
  // Filter tag persis, dipakai kelompok scan benda: konsep hasil scan -> kelas mini (mis. ?tag=lingkaran).
  if (req.query.tag) {
    where.push('EXISTS (SELECT 1 FROM json_each(c.tags) WHERE LOWER(json_each.value) = ?)');
    params.push(String(req.query.tag).trim().toLowerCase());
  }
  if (req.query.category) {
    where.push('c.category = ?');
    params.push(String(req.query.category));
  }
  const sql = `${CLASS_SUMMARY_SQL} ${where.length ? 'AND ' + where.join(' AND ') : ''}
               GROUP BY c.id ORDER BY c.id`;
  const rows = db.prepare(sql).all(...params);
  res.json({ data: rows.map(toClassSummary) });
});

// Kurator membuat kelas mini baru (mis. untuk menampung usulan video topik baru dari pengguna).
// Kelas baru kosong sampai kurator menyetujui video ke dalamnya.
router.post('/classes', requireUser, requireRole('kurator'), (req, res) => {
  const b = req.body || {};
  const title = v.str(b.title, 'title', { min: 3, max: 80 });
  const category = v.oneOf(b.category, 'category', v.INTERESTS);
  const description = v.str(b.description, 'description', { min: 10, max: 300 });
  if (!Array.isArray(b.tags) || b.tags.length < 1 || b.tags.length > 6) throw badRequest('Tag harus 1–6', { field: 'tags' });
  const tags = [...new Set(b.tags.map((t, i) => v.str(t, `tags[${i}]`, { min: 2, max: 30 }).toLowerCase()))];
  const wikiTitle = b.wikiTitle ? v.str(b.wikiTitle, 'wikiTitle', { max: 80 }) : null;
  const slug = slugify(title);
  if (!slug) throw badRequest('Judul harus mengandung huruf atau angka', { field: 'title' });
  if (db.prepare('SELECT 1 FROM classes WHERE slug = ?').get(slug)) throw conflict('Kelas dengan judul ini sudah ada');
  const { lastInsertRowid } = db
    .prepare('INSERT INTO classes (slug, title, description, category, tags, wiki_title) VALUES (?, ?, ?, ?, ?, ?)')
    .run(slug, title, description, category, JSON.stringify(tags), wikiTitle);
  res.status(201).json({ data: { id: Number(lastInsertRowid), slug, title, category, tags, description, wikiTitle, videoCount: 0 } });
});

// Rekomendasi (supporting: Rekomendasi Minat) dari minat + riwayat tontonan.
router.get('/classes/recommended', requireUser, (req, res) => {
  const me = db.prepare('SELECT interests FROM users WHERE id = ?').get(req.user.id);
  const interests = JSON.parse(me.interests || '[]');
  const rows = db.prepare(`${CLASS_SUMMARY_SQL} GROUP BY c.id`).all();

  const stats = db.prepare(`
    SELECT v.class_id AS class_id,
           COUNT(p.video_id) AS started,
           SUM(p.completed)  AS completed
    FROM progress p JOIN videos v ON v.id = p.video_id
    WHERE p.user_id = ? AND v.status = 'disetujui'
    GROUP BY v.class_id`).all(req.user.id);
  const byClass = Object.fromEntries(stats.map((s) => [s.class_id, s]));

  const scored = rows
    .filter((r) => r.video_count > 0)
    .map((r) => {
      const s = byClass[r.id];
      let score = 0;
      let reason = 'Kelas populer';
      if (interests.includes(r.category)) {
        score += 2;
        reason = `Sesuai minatmu: ${r.category}`;
      }
      if (s && s.completed < r.video_count) {
        score += 3;
        reason = 'Lanjutkan kelas yang sedang kamu tonton';
      }
      if (s && s.completed >= r.video_count) {
        score -= 5;
        reason = 'Sudah selesai kamu tonton';
      }
      return { ...toClassSummary(r), score, reason };
    })
    .sort((a, b) => b.score - a.score || a.id - b.id);

  res.json({ data: scored });
});

router.get('/classes/:idOrSlug', requireUserOrApiKey, (req, res) => {
  const cls = findClass(req.params.idOrSlug);
  if (!cls) throw notFound('Kelas mini tidak ditemukan');

  const videos = db
    .prepare("SELECT * FROM videos WHERE class_id = ? AND status = 'disetujui' ORDER BY position")
    .all(cls.id)
    .map(toVideo);

  let nextVideoId = videos[0] ? videos[0].id : null;
  if (req.user && videos.length) {
    const prog = db
      .prepare(
        `SELECT video_id, last_second, completed FROM progress
         WHERE user_id = ? AND video_id IN (${videos.map(() => '?').join(',')})`
      )
      .all(req.user.id, ...videos.map((x) => x.id));
    const byVideo = Object.fromEntries(prog.map((p) => [p.video_id, p]));
    for (const vid of videos) {
      const p = byVideo[vid.id];
      vid.progress = p
        ? {
            lastSecond: p.last_second,
            completed: !!p.completed,
            percent: Math.min(100, Math.round((p.last_second / Math.max(vid.durationSec, 1)) * 100)),
          }
        : { lastSecond: 0, completed: false, percent: 0 };
    }
    const next = videos.find((x) => !x.progress.completed);
    nextVideoId = next ? next.id : videos[0].id;
  }

  res.json({
    data: {
      id: cls.id,
      slug: cls.slug,
      title: cls.title,
      description: cls.description,
      category: cls.category,
      tags: JSON.parse(cls.tags || '[]'),
      wikiTitle: cls.wiki_title,
      videoCount: videos.length,
      totalDurationSec: videos.reduce((t, x) => t + x.durationSec, 0),
      thumbnailUrl: videos[0] ? videos[0].thumbnailUrl : null,
      nextVideoId,
      videos,
    },
  });
});

// ---------- video & sumbangan ----------

// Didefinisikan sebelum /videos/:id supaya tidak tertangkap sebagai :id.
router.get('/videos/submissions/mine', requireUser, (req, res) => {
  const rows = db
    .prepare(
      `SELECT v.*, c.title AS class_title FROM videos v
       LEFT JOIN classes c ON c.id = v.class_id
       WHERE v.submitted_by = ? ORDER BY v.id DESC`
    )
    .all(req.user.id);
  res.json({
    data: rows.map((r) => ({ ...toVideo(r), classTitle: r.class_title, reviewNote: r.review_note })),
  });
});

// Video terkait sebuah benda/topik, untuk kelompok scan benda (LensAjar): bagian "Video" di aplikasi
// mereka. Isinya dua lapis, berurutan:
//   1. curated : video dari kelas mini NobarIlmu yang tag spesifiknya muncul di q/topic (sudah dikurasi)
//   2. youtube : pencarian video materi belajar di YouTube (BELUM dikurasi, curated:false)
// ?q=laptop (wajib, nama benda)  &topic=Mengenal Komponen Dasar Komputer (opsional, lebih spesifik)
const GENERIC_TAGS = new Set([
  'budaya', 'sejarah', 'sains', 'lingkungan', 'seni', 'bahasa', 'teknologi', 'kesehatan',
  'matematika', 'kimia', 'fisika', 'biologi', 'musik', 'geometri', 'eksperimen', 'bencana', 'mitigasi', 'jawa',
]);
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (word, text) => new RegExp(`(^|[^a-z0-9])${escapeRe(word)}([^a-z0-9]|$)`).test(text);

router.get(
  '/videos/related',
  requireUserOrApiKey,
  ah(async (req, res) => {
    const q = v.str(req.query.q, 'q', { min: 2, max: 60 });
    const topic = req.query.topic ? v.str(req.query.topic, 'topic', { min: 2, max: 120 }) : null;
    const limit = req.query.limit ? v.int(req.query.limit, 'limit', { min: 1, max: 8 }) : 8;
    const text = `${q} ${topic || ''}`.toLowerCase();

    const classes = db
      .prepare(`${CLASS_SUMMARY_SQL} GROUP BY c.id HAVING video_count > 0 ORDER BY c.id`)
      .all()
      .map(toClassSummary)
      .map((c) => ({ c, tags: c.tags.filter((t) => !GENERIC_TAGS.has(t.toLowerCase()) && hasWord(t.toLowerCase(), text)) }))
      .filter((x) => x.tags.length > 0);
    const curated = [];
    for (const { c, tags } of classes) {
      const rows = db
        .prepare("SELECT * FROM videos WHERE class_id = ? AND status = 'disetujui' ORDER BY position")
        .all(c.id);
      for (const r of rows) {
        curated.push({
          ...toVideo(r),
          url: `https://www.youtube.com/watch?v=${r.youtube_id}`,
          curated: true,
          class: { id: c.id, slug: c.slug, title: c.title, category: c.category },
          matchedTags: tags,
        });
      }
    }

    const yt = await relatedVideos(q, topic);
    const seen = new Set(curated.map((x) => x.youtubeId));
    const youtube = yt.videos.filter((x) => !seen.has(x.youtubeId)).slice(0, limit);

    res.json({
      data: {
        query: q,
        topic,
        curated,
        youtube,
        youtubeStatus: yt.status,
        searchQuery: yt.searchQuery,
      },
    });
  })
);

router.get('/videos/pending', requireUser, requireRole('kurator'), (_req, res) => {
  const rows = db
    .prepare(
      `SELECT v.*, c.title AS class_title, u.name AS submitter FROM videos v
       LEFT JOIN classes c ON c.id = v.class_id
       LEFT JOIN users u ON u.id = v.submitted_by
       WHERE v.status = 'menunggu' ORDER BY v.id`
    )
    .all();
  res.json({
    data: rows.map((r) => ({ ...toVideo(r), classTitle: r.class_title, submittedBy: r.submitter, reason: r.reason })),
  });
});

router.get('/videos/:id', requireUserOrApiKey, (req, res) => {
  const id = v.int(req.params.id, 'id', { min: 1 });
  const row = db.prepare('SELECT * FROM videos WHERE id = ?').get(id);
  const canSee =
    row &&
    (row.status === 'disetujui' ||
      (req.user && (req.user.role === 'kurator' || req.user.id === row.submitted_by)));
  if (!canSee) throw notFound('Video tidak ditemukan');
  res.json({ data: toVideo(row) });
});

router.post(
  '/videos',
  requireUser,
  ah(async (req, res) => {
    const youtubeId = v.youtubeId(req.body.youtubeUrl);
    // Tujuan: kelas mini yang sudah ada (classId), ATAU topik baru (proposedTopic) bila belum ada
    // kelasnya, mis. "bunga" dari hasil scan. Kurator memilih / membuat kelasnya saat meninjau.
    const hasClass = req.body.classId !== undefined && req.body.classId !== null && req.body.classId !== '';
    const classId = hasClass ? publishedClass(v.int(req.body.classId, 'classId', { min: 1 })) : null;
    const proposedTopic = hasClass ? null : v.str(req.body.proposedTopic, 'proposedTopic', { min: 2, max: 60 }).toLowerCase();
    const reason = v.str(req.body.reason, 'reason', { min: 20, max: 500 });
    const dup = hasClass
      ? db.prepare("SELECT 1 FROM videos WHERE youtube_id = ? AND class_id = ? AND status != 'ditolak'").get(youtubeId, classId)
      : db.prepare("SELECT 1 FROM videos WHERE youtube_id = ? AND class_id IS NULL AND status = 'menunggu'").get(youtubeId);
    if (dup) throw conflict('Video ini sudah ada atau sedang ditinjau');

    const meta = await fetchVideoMeta(youtubeId);
    if (meta.embeddable === false) {
      throw badRequest('Video ini tidak boleh diputar di aplikasi lain (embed dimatikan)', { field: 'youtubeUrl' });
    }
    const durationSec =
      meta.durationSec ??
      (req.body.durationSec !== undefined ? v.int(req.body.durationSec, 'durationSec', { min: 1, max: 4 * 3600 }) : 0);
    const title = meta.title || (req.body.title ? v.str(req.body.title, 'title', { max: 150 }) : `Video YouTube ${youtubeId}`);

    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO videos (youtube_id, title, duration_sec, class_id, status, submitted_by, reason, proposed_topic)
         VALUES (?, ?, ?, ?, 'menunggu', ?, ?, ?)`
      )
      .run(youtubeId, title, durationSec, classId, req.user.id, reason, proposedTopic);
    const row = db.prepare('SELECT * FROM videos WHERE id = ?').get(Number(lastInsertRowid));
    res.status(201).json({ data: toVideo(row), message: 'Terima kasih! Video akan ditinjau kurator.' });
  })
);

router.patch('/videos/:id/review', requireUser, requireRole('kurator'), (req, res) => {
  const id = v.int(req.params.id, 'id', { min: 1 });
  const decision = v.oneOf(req.body.decision, 'decision', ['disetujui', 'ditolak']);
  const note = req.body.note ? v.str(req.body.note, 'note', { max: 300 }) : null;
  const row = db.prepare('SELECT * FROM videos WHERE id = ?').get(id);
  if (!row) throw notFound('Video tidak ditemukan');
  if (row.status !== 'menunggu') throw conflict(`Video sudah ${row.status}`);
  if (row.submitted_by === req.user.id) throw forbidden('Kurator tidak boleh meninjau sumbangannya sendiri');

  let duration = row.duration_sec;
  if (req.body.durationSec !== undefined) duration = v.int(req.body.durationSec, 'durationSec', { min: 1, max: 4 * 3600 });
  if (decision === 'disetujui' && duration < 1) {
    throw badRequest('Isi durationSec dulu sebelum menyetujui (durasi video belum diketahui)', { field: 'durationSec' });
  }
  // Usulan topik baru belum punya kelas: kurator wajib memilih (atau membuat) kelas tujuannya.
  let classId = row.class_id;
  if (req.body.classId !== undefined && req.body.classId !== null) classId = publishedClass(v.int(req.body.classId, 'classId', { min: 1 }));
  if (decision === 'disetujui' && !classId) {
    throw badRequest('Pilih atau buat kelas mini tujuan untuk usulan topik baru ini', { field: 'classId' });
  }
  if (decision === 'disetujui') {
    const dup = db.prepare("SELECT 1 FROM videos WHERE youtube_id = ? AND class_id = ? AND status = 'disetujui' AND id != ?").get(row.youtube_id, classId, id);
    if (dup) throw conflict('Video ini sudah ada di kelas tujuan');
  }
  const position =
    decision === 'disetujui'
      ? db.prepare("SELECT COALESCE(MAX(position), 0) + 1 AS p FROM videos WHERE class_id = ? AND status = 'disetujui'").get(classId).p
      : row.position;

  db.prepare(
    'UPDATE videos SET status = ?, review_note = ?, reviewed_by = ?, duration_sec = ?, position = ?, class_id = ? WHERE id = ?'
  ).run(decision, note, req.user.id, duration, position, classId, id);
  res.json({ data: toVideo(db.prepare('SELECT * FROM videos WHERE id = ?').get(id)) });
});

module.exports = { router, toVideo };
