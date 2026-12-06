export function formatDuration(totalSec) {
  const sec = Number(totalSec) || 0;
  if (sec <= 0) return '0 mnt';
  if (sec < 60) return '<1 mnt';
  return `${Math.round(sec / 60)} mnt`;
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 4) return 'Selamat malam';
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

export function initial(name) {
  return (String(name || '').trim()[0] || '?').toUpperCase();
}

/** 75 -> "1:15", 3725 -> "1:02:05" */
export function formatTime(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "1:15" / "75" -> 75, atau null kalau formatnya salah. */
export function parseTime(text) {
  const t = String(text || '').trim();
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
