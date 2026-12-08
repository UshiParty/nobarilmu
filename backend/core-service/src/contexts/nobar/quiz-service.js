// Logika domain Kuis Live (bagian dari bounded context Nobar, sub-subdomain core).
// Aturan domain:
// - hanya host ruang yang menyiapkan, menghapus, memulai, dan mengakhiri kuis;
// - detik kuis harus berada di dalam durasi video;
// - soal punya 2–4 pilihan berbeda dan tepat satu kunci jawaban;
// - dalam satu ruang hanya satu kuis yang tampil pada satu waktu;
// - setiap anggota hanya boleh menjawab sekali, selama kuis masih tampil;
// - kunci jawaban baru dikirim ke peserta setelah kuis diakhiri.
// Soal dari layanan kelompok lain (LensAjar, kelompok Dita; sebagian dibuat AI mereka) disimpan
// dengan source = 'ai' setelah host memeriksanya; di sini diperlakukan sama dengan soal manual.
const { db, transaction } = require('../../db');
const { badRequest, forbidden, notFound, conflict } = require('../../shared/errors');
const v = require('../../shared/validate');
const rooms = require('./room-service');

function requireHost(room, userId) {
  if (room.host_id !== userId) throw forbidden('Hanya host yang boleh mengatur kuis');
}

function findQuiz(room, quizId) {
  const q = db.prepare('SELECT * FROM quizzes WHERE id = ? AND room_id = ?').get(quizId, room.id);
  if (!q) throw notFound('Kuis tidak ditemukan di ruang ini');
  return q;
}

function counts(quiz) {
  const options = JSON.parse(quiz.options);
  const rows = db.prepare('SELECT choice, COUNT(*) AS c FROM quiz_answers WHERE quiz_id = ? GROUP BY choice').all(quiz.id);
  const perOption = options.map((_, i) => (rows.find((r) => r.choice === i) || { c: 0 }).c);
  const answered = perOption.reduce((a, b) => a + b, 0);
  return { perOption, answered, correct: perOption[quiz.correct_index] || 0 };
}

/**
 * Bentuk kuis untuk dikirim. `reveal` = sertakan kunci & hasil (untuk host, atau setelah kuis selesai).
 * `forUserId` = sertakan jawaban pengguna itu sendiri.
 */
function toQuiz(q, { reveal = false, forUserId = null } = {}) {
  const out = {
    id: q.id,
    videoId: q.video_id,
    atSecond: q.at_second,
    question: q.question,
    options: JSON.parse(q.options),
    source: q.source,
    status: q.status,
    startedAt: q.started_at,
    endedAt: q.ended_at,
  };
  if (reveal || q.status === 'selesai') {
    const c = counts(q);
    out.correctIndex = q.correct_index;
    out.explanation = q.explanation;
    out.results = { counts: c.perOption, answered: c.answered, correct: c.correct };
  }
  if (forUserId) {
    const a = db.prepare('SELECT choice FROM quiz_answers WHERE quiz_id = ? AND user_id = ?').get(q.id, forUserId);
    out.myChoice = a ? a.choice : null;
  }
  return out;
}

function parseQuizInput(body, durationSec) {
  const question = v.str(body.question, 'question', { min: 5, max: 200 });
  if (!Array.isArray(body.options) || body.options.length < 2 || body.options.length > 4) {
    throw badRequest('Pilihan jawaban harus 2–4', { field: 'options' });
  }
  const options = body.options.map((o, i) => v.str(o, `options[${i}]`, { min: 1, max: 100 }));
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
    throw badRequest('Pilihan jawaban tidak boleh sama', { field: 'options' });
  }
  const correctIndex = v.int(body.correctIndex, 'correctIndex', { min: 0, max: options.length - 1 });
  const atSecond = body.atSecond === undefined ? 0 : v.int(body.atSecond, 'atSecond', { min: 0, max: durationSec });
  const explanation = body.explanation ? v.str(body.explanation, 'explanation', { max: 300 }) : null;
  const source = v.oneOf(body.source || 'manual', 'source', ['manual', 'ai']);
  return { question, options, correctIndex, atSecond, explanation, source };
}

function list(code, userId) {
  const room = rooms.getRoom(code);
  if (!rooms.isMember(room.id, userId)) throw forbidden('Gabung ke ruang dulu untuk melihat kuis');
  const isHost = room.host_id === userId;
  const rows = db
    .prepare(
      `SELECT * FROM quizzes WHERE room_id = ? ${isHost ? '' : "AND status != 'siap'"} ORDER BY at_second, id`
    )
    .all(room.id);
  return rows.map((q) => toQuiz(q, { reveal: isHost, forUserId: userId }));
}

function create(code, userId, body) {
  const room = rooms.getRoom(code);
  requireHost(room, userId);
  const videoId = body.videoId === undefined ? room.video_id : v.int(body.videoId, 'videoId', { min: 1 });
  const video = db.prepare("SELECT id, duration_sec FROM videos WHERE id = ? AND status = 'disetujui'").get(videoId);
  if (!video) throw badRequest('Video tidak ditemukan', { field: 'videoId' });
  const q = parseQuizInput(body, video.duration_sec);
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO quizzes (room_id, video_id, at_second, question, options, correct_index, explanation, source, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(room.id, video.id, q.atSecond, q.question, JSON.stringify(q.options), q.correctIndex, q.explanation, q.source, userId);
  return toQuiz(db.prepare('SELECT * FROM quizzes WHERE id = ?').get(Number(lastInsertRowid)), { reveal: true });
}

function remove(code, userId, quizId) {
  const room = rooms.getRoom(code);
  requireHost(room, userId);
  const q = findQuiz(room, quizId);
  if (q.status !== 'siap') throw conflict('Kuis yang sudah ditampilkan tidak bisa dihapus');
  db.prepare('DELETE FROM quizzes WHERE id = ?').run(q.id);
}

/** Tampilkan kuis ke semua anggota. Video ikut dijeda supaya peserta fokus menjawab. */
function start(code, userId, quizId) {
  const room = rooms.getRoom(code);
  requireHost(room, userId);
  return transaction(() => {
    const q = findQuiz(room, quizId);
    if (q.status !== 'siap') throw conflict(`Kuis sudah ${q.status}`);
    const active = db.prepare("SELECT id FROM quizzes WHERE room_id = ? AND status = 'tampil'").get(room.id);
    if (active) throw conflict('Masih ada kuis yang tampil, akhiri dulu');
    db.prepare("UPDATE quizzes SET status = 'tampil', started_at = ? WHERE id = ?").run(Date.now(), q.id);
    rooms.pauseForQuiz(room);
    return toQuiz(db.prepare('SELECT * FROM quizzes WHERE id = ?').get(q.id));
  });
}

function answer(code, userId, quizId, choice) {
  const room = rooms.getRoom(code);
  if (!rooms.isMember(room.id, userId)) throw forbidden('Gabung ke ruang dulu untuk menjawab');
  const q = findQuiz(room, quizId);
  if (q.status !== 'tampil') throw conflict('Kuis ini tidak sedang berlangsung');
  const options = JSON.parse(q.options);
  const c = v.int(choice, 'choice', { min: 0, max: options.length - 1 });
  const r = db
    .prepare('INSERT OR IGNORE INTO quiz_answers (quiz_id, user_id, choice, answered_at) VALUES (?, ?, ?, ?)')
    .run(q.id, userId, c, Date.now());
  if (r.changes === 0) throw conflict('Kamu sudah menjawab kuis ini');
  return { quizId: q.id, choice: c, answered: counts(q).answered };
}

function end(code, userId, quizId) {
  const room = rooms.getRoom(code);
  requireHost(room, userId);
  const q = findQuiz(room, quizId);
  if (q.status !== 'tampil') throw conflict('Kuis ini tidak sedang berlangsung');
  db.prepare("UPDATE quizzes SET status = 'selesai', ended_at = ? WHERE id = ?").run(Date.now(), q.id);
  return toQuiz(db.prepare('SELECT * FROM quizzes WHERE id = ?').get(q.id), { reveal: true });
}

/** Kuis yang sedang tampil (tanpa kunci), untuk snapshot saat seseorang baru tersambung. */
function active(roomId) {
  const q = db.prepare("SELECT * FROM quizzes WHERE room_id = ? AND status = 'tampil'").get(roomId);
  return q ? toQuiz(q) : null;
}

module.exports = { list, create, remove, start, answer, end, active, toQuiz };
