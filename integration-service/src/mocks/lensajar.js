// MOCK LensAjar (kelompok Dita), bentuk respons SAMA dengan API asli https://imut.stei.site/api
// (dicek 8 Des 2026). Dipakai untuk pengujian otomatis dan saat LENSAJAR_BASE_URL dikosongkan.
// Datanya contoh, disusun dari bentuk respons asli mereka.
const SCANS = {
  roda: {
    object: 'roda',
    detected: { id: 'roda-sepeda', name: 'Roda Sepeda', emoji: '🚲' },
    candidate_topics: [
      { id: 'gerak-rotasi', topic: 'Gerak & Rotasi', subject: 'Fisika', level: 'SMP', minutes: 7, reason: 'Materi inti LensAjar tentang gerak & rotasi' },
      { id: 'lingkaran', topic: 'Keliling & Luas Lingkaran', subject: 'Matematika', level: 'SD', minutes: 6, reason: 'Materi inti LensAjar tentang keliling & luas lingkaran' },
    ],
  },
  canting: {
    object: 'canting',
    detected: { id: 'ai-canting', name: 'canting', emoji: '🎨' },
    candidate_topics: [
      { id: 'ai-canting-sejarah-dan-asal-usul-batik-nusantara', topic: 'Sejarah dan Asal-Usul Batik Nusantara', subject: 'IPS', level: 'SMP', minutes: 5, reason: 'Canting adalah alat tradisional yang menjadi bagian penting dalam sejarah perkembangan batik di Indonesia.', ai: true },
    ],
  },
  selokan: {
    object: 'selokan',
    detected: { id: 'ai-selokan', name: 'selokan', emoji: '🚧' },
    candidate_topics: [
      { id: 'ai-selokan-peran-selokan-mencegah-banjir', topic: 'Peran Selokan Mencegah Banjir', subject: 'IPS', level: 'SD', minutes: 6, reason: 'Kondisi selokan yang bersih sangat memengaruhi pencegahan banjir di lingkungan sekitar.', ai: true },
    ],
  },
};

const CONTENT = {
  lingkaran: {
    id: 'lingkaran',
    title: 'Keliling & Luas Lingkaran',
    subject: 'Matematika',
    level: 'SD',
    minutes: 6,
    summary: 'Roda, piring, dan jam berbentuk lingkaran. Keliling K = pi x d dan luas L = pi x r^2, dengan pi kira-kira 22/7.',
    keyPoints: ['d = 2 x r', 'K = pi x d', 'L = pi x r^2'],
    activity: 'Ukur diameter roda sepeda lalu hitung kelilingnya.',
    quiz: [
      { q: 'Roda d = 70 cm, kelilingnya (pi=22/7)…', options: ['110 cm', '220 cm', '154 cm', '440 cm'], answer: 1 },
      { q: 'Rumus luas lingkaran…', options: ['pi x d', '2 pi r', 'pi x r^2', 'r x r'], answer: 2 },
    ],
    resources: [{ title: 'Wikipedia: Keliling & Luas Lingkaran', url: 'https://id.wikipedia.org/w/index.php?search=Keliling%20%26%20Luas%20Lingkaran' }],
  },
  'ai-canting-sejarah-dan-asal-usul-batik-nusantara': {
    id: 'ai-canting-sejarah-dan-asal-usul-batik-nusantara',
    title: 'Sejarah dan Asal-Usul Batik Nusantara',
    subject: 'IPS',
    level: 'SMP',
    minutes: 5,
    summary: 'Batik Nusantara adalah warisan budaya Indonesia yang dibuat menggunakan lilin malam dan alat khusus bernama canting.',
    keyPoints: ['Batik dibuat dengan menutupi bagian kain menggunakan lilin panas agar tidak terkena warna.'],
    activity: 'Membuat sketsa motif batik sederhana di atas kertas menggunakan pensil.',
    quiz: [
      { q: 'Apa fungsi utama dari alat canting dalam proses pembuatan batik tulis?', options: ['Memotong kain batik', 'Menorehkan cairan lilin malam pada kain', 'Memberikan warna dasar pada kain', 'Menjemur kain setelah diwarnai'], answer: 1 },
    ],
    resources: [],
  },
};

class MockError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function scan(object) {
  const key = String(object || '').trim().toLowerCase();
  if (!key) throw new MockError(400, 'object kosong');
  return SCANS[key] || { object: key, detected: { id: `ai-${key}`, name: key, emoji: '🔎' }, candidate_topics: [] };
}

function content(id) {
  if (!CONTENT[id]) throw new MockError(404, 'topik tidak ditemukan');
  return CONTENT[id];
}

/** Dipakai adapter dalam mode mock (tanpa HTTP). */
function handle(method, path, body) {
  const { UpstreamError } = require('../lib/http');
  try {
    if (method === 'POST' && path === '/scan') return scan(body && body.object);
    if (method === 'POST' && path === '/scan/image') return SCANS.roda;
    const m = /^\/content\/(.+)$/.exec(path);
    if (method === 'GET' && m) return content(decodeURIComponent(m[1]));
  } catch (err) {
    throw new UpstreamError('LensAjar (kelompok Dita)', err.message, err.status, { error: err.message });
  }
  throw new UpstreamError('LensAjar (kelompok Dita)', 'endpoint tidak dikenal', 404);
}

module.exports = { SCANS, CONTENT, scan, content, handle, MockError };
