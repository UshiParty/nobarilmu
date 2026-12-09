// Konfigurasi dari environment (.env, tidak di-commit).
// LENSAJAR_BASE_URL kosong = pakai mock (untuk pengujian / saat API mereka mati total).
const trim = (u) => (u || '').trim().replace(/\/+$/, '');

const config = {
  port: Number(process.env.PORT || 4000),
  coreApiUrl: trim(process.env.CORE_API_URL) || 'https://kelompokFarizRiko.stei.site/api',

  // Kelompok Dita: LensAjar (scan benda -> topik belajar, materi & kuis per topik)
  lensajarBaseUrl: trim(process.env.LENSAJAR_BASE_URL),
  lensajarApiKey: process.env.LENSAJAR_API_KEY || '',
  // Topik buatan AI mereka bisa 3–8 detik, scan foto lebih lama.
  lensajarTimeoutMs: Number(process.env.LENSAJAR_TIMEOUT_MS || 25000),

  // Kelompok Nadine: PahamIn (Uji Paham Belajar) — Q&A konseptual per topik, hanya baca.
  // Saran mereka: timeout 4–5 detik, cache 5–10 menit, batas 60 panggilan/menit per key.
  pahaminBaseUrl: trim(process.env.PAHAMIN_BASE_URL),
  pahaminApiKey: process.env.PAHAMIN_API_KEY || '',
  pahaminTimeoutMs: Number(process.env.PAHAMIN_TIMEOUT_MS || 5000),
  // Sesi belajar "Tanya PahamIn" memanggil AI mereka: saran mereka timeout 35–60 detik.
  pahaminSessionTimeoutMs: Number(process.env.PAHAMIN_SESSION_TIMEOUT_MS || 60000),

  // YouTube Data API v3: cari video terkait untuk topik yang belum punya kelas mini.
  // Key sama dengan YOUTUBE_API_KEY di backend/.env STB. Kosong = fitur "video terkait" dimatikan.
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
  youtubeBaseUrl: trim(process.env.YOUTUBE_BASE_URL) || 'https://www.googleapis.com/youtube/v3',

  wikipediaBaseUrl: trim(process.env.WIKIPEDIA_BASE_URL) || 'https://id.wikipedia.org/api/rest_v1',
  timeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS || 5000),
  userAgent: 'TugasBesar-TST/1.0 (kelompokfarizriko)',
};

module.exports = config;
