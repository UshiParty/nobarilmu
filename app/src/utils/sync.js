// Perhitungan sinkron pemutaran ruang nobar (fungsi murni, diuji di __tests__).
// Server mengirim { playback, positionSec, serverTime }. Setiap HP menghitung posisi yang
// seharusnya sekarang, lalu hanya melompat (seek) bila selisihnya cukup besar, supaya video
// tidak tersendat karena koreksi kecil terus-menerus.

export const SEEK_TOLERANCE_SEC = 1.5;

/**
 * Selisih jam server - jam HP (ms) dari satu pasangan ping/pong.
 * sentAt & receivedAt = Date.now() di HP; serverTime = Date.now() di server saat membalas.
 */
export function clockOffset(sentAt, serverTime, receivedAt) {
  return serverTime - (sentAt + receivedAt) / 2;
}

/** Posisi (detik) yang seharusnya sedang diputar sekarang. */
export function expectedPosition({ playback, positionSec, serverTime }, now = Date.now(), offsetMs = 0, durationSec = Infinity) {
  let pos = Number(positionSec) || 0;
  if (playback === 'playing') pos += (now + offsetMs - serverTime) / 1000;
  return Math.max(0, Math.min(pos, durationSec));
}

export function needsSeek(currentSec, expectedSec, tolerance = SEEK_TOLERANCE_SEC) {
  return Math.abs((Number(currentSec) || 0) - expectedSec) > tolerance;
}

/** Catatan Detik yang baru saja "dilewati" pemutar: detiknya di (prev, now]. */
export function notesCrossed(notes, prevSec, nowSec) {
  if (nowSec < prevSec || nowSec - prevSec > 3) return []; // seek / lompat jauh: jangan banjiri layar
  return notes.filter((n) => n.second > prevSec && n.second <= nowSec);
}
