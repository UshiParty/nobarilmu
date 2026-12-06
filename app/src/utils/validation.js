// Validasi form. Fungsi murni: mengembalikan pesan error (string) atau null kalau valid.
// Aturan sama dengan di server, jadi pesan error muncul di bawah kolom sebelum request dikirim.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value) {
  const v = (value || '').trim();
  if (!v) return 'Email wajib diisi.';
  if (!EMAIL_RE.test(v)) return 'Format email tidak valid.';
  return null;
}

export function validatePassword(value) {
  if (!value) return 'Kata sandi wajib diisi.';
  if (value.length < 8) return 'Kata sandi minimal 8 karakter.';
  if (value.length > 72) return 'Kata sandi maksimal 72 karakter.';
  return null;
}

export function validateName(value) {
  const v = (value || '').trim();
  if (!v) return 'Nama wajib diisi.';
  if (v.length < 2) return 'Nama minimal 2 karakter.';
  if (v.length > 60) return 'Nama maksimal 60 karakter.';
  return null;
}

export function validateConfirm(password, confirm) {
  if (!confirm) return 'Ulangi kata sandi.';
  if (password !== confirm) return 'Kata sandi tidak sama.';
  return null;
}

// Sama dengan pola di server (backend/core-service/src/shared/validate.js).
const YOUTUBE_RE =
  /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/;

/** ID video YouTube dari link, atau null. */
export function youtubeIdFromUrl(url) {
  const m = YOUTUBE_RE.exec((url || '').trim());
  return m ? m[1] : null;
}

export function validateYoutubeUrl(value) {
  if (!(value || '').trim()) return 'Link YouTube wajib diisi.';
  if (!youtubeIdFromUrl(value)) return 'Link YouTube tidak valid. Contoh: https://youtu.be/abc123XYZ_0';
  return null;
}

export function validateReason(value) {
  const v = (value || '').trim();
  if (!v) return 'Alasan wajib diisi.';
  if (v.length < 20) return `Alasan minimal 20 karakter (sekarang ${v.length}).`;
  if (v.length > 500) return 'Alasan maksimal 500 karakter.';
  return null;
}

export function validateNote(value) {
  const v = (value || '').trim();
  if (!v) return 'Catatan wajib diisi.';
  if (v.length < 3) return 'Catatan minimal 3 karakter.';
  if (v.length > 200) return 'Catatan maksimal 200 karakter.';
  return null;
}

export function normalizeRoomCode(value) {
  return (value || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6);
}

export function validateRoomCode(value) {
  const v = normalizeRoomCode(value);
  if (!v) return 'Kode ruang wajib diisi.';
  if (v.length !== 6) return 'Kode ruang terdiri dari 6 huruf/angka.';
  return null;
}

/**
 * Validasi soal Kuis Live (aturan sama dengan server).
 * @returns {object} error per kolom: { question, options, correctIndex, atSecond }; kosong = valid
 */
export function validateQuiz({ question, options, correctIndex, atSecond }, durationSec) {
  const errors = {};
  const q = (question || '').trim();
  if (q.length < 5) errors.question = 'Pertanyaan minimal 5 karakter.';
  else if (q.length > 200) errors.question = 'Pertanyaan maksimal 200 karakter.';

  const opts = (options || []).map((o) => (o || '').trim());
  if (opts.length < 2 || opts.length > 4) errors.options = 'Pilihan jawaban harus 2–4.';
  else if (opts.some((o) => !o)) errors.options = 'Semua pilihan jawaban wajib diisi.';
  else if (opts.some((o) => o.length > 100)) errors.options = 'Pilihan jawaban maksimal 100 karakter.';
  else if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) errors.options = 'Pilihan jawaban tidak boleh sama.';

  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= opts.length) {
    errors.correctIndex = 'Pilih kunci jawaban.';
  }
  if (!Number.isInteger(atSecond) || atSecond < 0 || (durationSec && atSecond > durationSec)) {
    errors.atSecond = `Detik harus di antara 0 dan ${durationSec || 0}.`;
  }
  return errors;
}

export function validateExplanation(value) {
  const v = (value || '').trim();
  if (v.length < 30) return `Jelaskan dulu dengan kata-katamu sendiri, minimal 30 karakter (sekarang ${v.length}).`;
  if (v.length > 1000) return 'Penjelasan maksimal 1000 karakter.';
  return null;
}
