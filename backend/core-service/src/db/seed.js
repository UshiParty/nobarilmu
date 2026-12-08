// Data uji (bukan data pribadi asli). Dijalankan otomatis saat database masih kosong,
// atau manual dengan:  npm run seed
const bcrypt = require('bcryptjs');
const config = require('../config');
const { db, transaction } = require('./index');
const { hashApiKey } = require('../shared/auth');

// Durasi (detik) sesuai video aslinya di YouTube (kelas 1–3 dicek 6 Des 2026, kelas 4–9 dicek 8 Des 2026).
// Semua video sudah dicek: ada, boleh di-embed, berbahasa Indonesia.
const CLASSES = [
  {
    slug: 'asal-usul-batik',
    title: 'Asal-usul Batik',
    category: 'Budaya',
    tags: ['batik', 'budaya', 'sejarah', 'jawa'],
    wiki: 'Batik',
    description:
      'Batik adalah teknik menghias kain dengan malam (lilin) lalu dicelup warna. Kelas ini membahas sejarah, makna motif, dan daerah asalnya.',
    videos: [
      ['T7IlVves8D8', 'Asal-usul Batik Indonesia', 481],
      ['pWZZyJLV5qs', 'Sejarah dan Motif Batik Nusantara', 185],
      ['GqLwyex50hU', 'Fakta Menarik Sejarah Batik', 296],
      ['ZfIKRLlT8Vw', 'Batik, Simbol Budaya dan Peradaban Bangsa', 1566],
    ],
  },
  {
    slug: 'sains-di-dapur',
    title: 'Sains di Dapur',
    category: 'Sains',
    tags: ['sains', 'eksperimen', 'dapur', 'kimia'],
    wiki: 'Eksperimen',
    description: 'Konsep sains sehari-hari yang bisa dicoba dengan bahan dapur: massa jenis, reaksi asam-basa, dan perubahan wujud.',
    videos: [
      ['_p6hCA23nVw', 'Eksperimen Sains dengan Bahan Dapur', 316],
      ['d6Z7Fxm4DvI', 'Air, Minyak, dan Es Batu', 282],
      ['nfRqNWZ0k8o', 'Eksperimen dengan 6 Bahan Murah dari Dapur', 174],
    ],
  },
  {
    slug: 'siaga-banjir',
    title: 'Siaga Banjir',
    category: 'Lingkungan',
    tags: ['banjir', 'bencana', 'mitigasi', 'lingkungan'],
    wiki: 'Banjir',
    description: 'Penyebab banjir, apa yang harus disiapkan, dan apa yang dilakukan sebelum, saat, dan sesudah banjir.',
    videos: [
      ['sJsC6zQCfNI', 'Edukasi Bencana: Banjir', 122],
      ['1B0agZyoPc0', 'Sahabat Siaga: Banjir', 232],
      ['2Mm8oBujeTI', 'Siaga Perlengkapan Bencana', 226],
    ],
  },
  {
    slug: 'kisah-candi-borobudur',
    title: 'Kisah Candi Borobudur',
    category: 'Sejarah',
    tags: ['borobudur', 'candi', 'sejarah', 'budaya'],
    wiki: 'Borobudur',
    description: 'Candi Buddha terbesar di dunia di Magelang: siapa yang membangun, bagaimana batu-batunya disusun, dan kenapa sempat terlupakan.',
    videos: [
      ['bDBTRPLv3A8', 'Jelajah Indonesia: Candi Borobudur', 291],
      ['nU0YTsgmQsY', 'Candi Borobudur, Candi Megah yang Sempat Menghilang', 320],
      ['84vf7vp6de8', 'Bagaimana Candi Borobudur Dibangun?', 214],
      ['W87Awdam298', 'Rekonstruksi: Borobudur Dibangun dari Nol hingga Megah', 648],
    ],
  },
  {
    slug: 'cara-kerja-internet',
    title: 'Cara Kerja Internet',
    category: 'Teknologi',
    tags: ['internet', 'jaringan', 'teknologi', 'komputer'],
    wiki: 'Internet',
    description: 'Apa yang terjadi saat kita membuka sebuah situs: jaringan, server, sampai kabel bawah laut yang menghubungkan Indonesia dengan dunia.',
    videos: [
      ['_fl7wWbV604', 'Kayak Gimana Bentuk Internet Sebenernya?', 253],
      ['wZ85U5LqtqQ', 'Bagaimana Cara Kerja Internet? Penjelasan Sederhana', 228],
      ['OHZ_Eu1WuNU', 'Perjalanan Internet ke Gadgetmu Lewat Dasar Laut', 561],
      ['zKNi-lqYEKA', 'Bagaimana Cara Kerja Internet?', 549],
    ],
  },
  {
    slug: 'lingkaran-di-sekitar-kita',
    title: 'Lingkaran di Sekitar Kita',
    category: 'Sains',
    tags: ['lingkaran', 'matematika', 'roda', 'geometri'],
    wiki: 'Lingkaran',
    description: 'Roda, jam, dan piring berbentuk lingkaran. Pahami keliling dan luas lingkaran tanpa sekadar menghafal rumus.',
    videos: [
      ['v1J5p61TVi0', 'Memahami Keliling dan Luas Lingkaran tanpa Hafal Rumus', 91],
      ['B3KS42rMcs8', 'Cara Menghitung Keliling dan Luas Lingkaran', 536],
      ['xGtVjbjCV7I', 'Cara Menghitung Luas dan Keliling Lingkaran', 580],
    ],
  },
  {
    slug: 'cuci-tangan-lawan-kuman',
    title: 'Cuci Tangan Lawan Kuman',
    category: 'Kesehatan',
    tags: ['kesehatan', 'kuman', 'kebersihan', 'sabun'],
    wiki: 'Cuci tangan',
    description: 'Kenapa kuman mudah berpindah lewat tangan, dan 6 langkah cuci tangan pakai sabun yang benar.',
    videos: [
      ['Jg8S09oHmpE', '6 Langkah Cuci Tangan', 86],
      ['MzuKOouEHnM', 'Nussa: Cuci Tangan Yuk!', 228],
      ['2huH1hov5wo', '6 Langkah Mencuci Tangan', 115],
    ],
  },
  {
    slug: 'mengenal-gamelan',
    title: 'Mengenal Gamelan',
    category: 'Seni',
    tags: ['gamelan', 'musik', 'seni', 'budaya', 'jawa'],
    wiki: 'Gamelan',
    description: 'Musik ansambel tradisional Jawa: nama-nama alat gamelan, bunyinya, dan cara dimainkan bersama.',
    videos: [
      ['OXvvrThoxlc', 'Animasi Gamelan Jawa dan Bunyinya', 455],
      ['NL3yRDmG64o', 'Alat Musik Gamelan', 169],
      ['h_cIKiljqIk', 'Mengenal Nama-nama Alat Musik Gamelan Jawa Tengah', 190],
      ['gbLZlGc6d1M', 'Alat Musik Tradisional (Seni Musik SMP)', 598],
    ],
  },
  {
    slug: 'lahirnya-bahasa-indonesia',
    title: 'Lahirnya Bahasa Indonesia',
    category: 'Bahasa',
    tags: ['bahasa', 'melayu', 'sejarah', 'sumpah pemuda'],
    wiki: 'Bahasa Indonesia',
    description: 'Dari bahasa Melayu sampai Sumpah Pemuda 1928: kenapa bahasa Indonesia dipilih menjadi bahasa persatuan.',
    videos: [
      ['c6FjJrxvDtg', 'Sejarah Bahasa Indonesia: Dari Melayu hingga Sumpah Pemuda', 243],
      ['_NQEaVFTlhs', 'Alasan Bahasa Indonesia Dipilih Saat Sumpah Pemuda', 131],
      ['borOu2CQ-3s', 'Animasi Sejarah Lahirnya Sumpah Pemuda', 120],
      ['YRq4pTiMTJw', 'Propaganda Bahasa dalam Sumpah Pemuda', 310],
    ],
  },
];

const USERS = [
  { name: 'Kurator NobarIlmu', email: 'kurator@nobarilmu.test', role: 'kurator', interests: ['Budaya', 'Sains', 'Lingkungan'] },
  { name: 'Riko (Uji)', email: 'riko@nobarilmu.test', role: 'user', interests: ['Budaya', 'Sains'] },
  { name: 'Fariz (Uji)', email: 'fariz@nobarilmu.test', role: 'user', interests: [] },
];

/**
 * Tambahkan kelas & video seed yang belum ada (idempoten). Kelas yang sudah ada tidak diubah;
 * video baru di kelas lama ditaruh di urutan paling belakang.
 * @returns jumlah kelas & video yang ditambahkan
 */
function insertMissingClasses(curatorId) {
  let classes = 0;
  let videos = 0;
  for (const c of CLASSES) {
    const r = db
      .prepare('INSERT OR IGNORE INTO classes (slug, title, description, category, tags, wiki_title) VALUES (?, ?, ?, ?, ?, ?)')
      .run(c.slug, c.title, c.description, c.category, JSON.stringify(c.tags), c.wiki);
    classes += Number(r.changes);
    const classId = db.prepare('SELECT id FROM classes WHERE slug = ?').get(c.slug).id;
    for (const [yt, title, dur] of c.videos) {
      if (db.prepare('SELECT 1 FROM videos WHERE youtube_id = ? AND class_id = ?').get(yt, classId)) continue;
      const { p } = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM videos WHERE class_id = ?').get(classId);
      db.prepare(
        `INSERT INTO videos (youtube_id, title, duration_sec, class_id, position, status, reviewed_by)
         VALUES (?, ?, ?, ?, ?, 'disetujui', ?)`
      ).run(yt, title, dur, classId, p, curatorId);
      videos += 1;
    }
  }
  return { classes, videos };
}

function seed() {
  if (!config.seedPassword || config.seedPassword.length < 8) {
    console.error('SEED_PASSWORD wajib diisi di .env (minimal 8 karakter) untuk membuat akun uji.');
    process.exit(1);
  }
  const hash = bcrypt.hashSync(config.seedPassword, 10);

  transaction(() => {
    const userIds = {};
    for (const u of USERS) {
      db.prepare(
        'INSERT OR IGNORE INTO users (name, email, password_hash, role, interests) VALUES (?, ?, ?, ?, ?)'
      ).run(u.name, u.email, hash, u.role, JSON.stringify(u.interests));
      userIds[u.email] = db.prepare('SELECT id FROM users WHERE email = ?').get(u.email).id;
    }
    const curator = userIds['kurator@nobarilmu.test'];

    insertMissingClasses(curator);

    // Beberapa Catatan Detik contoh di video pertama kelas Batik.
    const firstVideo = db.prepare("SELECT id FROM videos WHERE youtube_id = 'T7IlVves8D8'").get().id;
    if (!db.prepare('SELECT 1 FROM notes WHERE video_id = ?').get(firstVideo)) {
      const ins = db.prepare('INSERT INTO notes (video_id, user_id, second, text) VALUES (?, ?, ?, ?)');
      ins.run(firstVideo, curator, 15, 'Kata "batik" berasal dari bahasa Jawa: amba (menulis) dan titik.');
      ins.run(firstVideo, userIds['riko@nobarilmu.test'], 95, 'Bagian ini menjelaskan peran malam (lilin) sebagai perintang warna.');
      ins.run(firstVideo, curator, 210, 'Batik diakui UNESCO sebagai Warisan Budaya Takbenda pada 2 Oktober 2009.');
    }

    if (config.demoApiKey) {
      db.prepare('INSERT OR IGNORE INTO api_keys (group_name, key_prefix, key_hash) VALUES (?, ?, ?)').run(
        'kelompok-uji',
        config.demoApiKey.slice(0, 8),
        hashApiKey(config.demoApiKey)
      );
    }
  });
  console.log(`[seed] data uji siap: ${CLASSES.length} kelas mini, 3 akun uji.`);
}

/**
 * Database lama di STB terisi dengan durasi perkiraan. Samakan durasi video seed dengan
 * durasi asli (idempoten, hanya video seed yang bukan sumbangan pengguna).
 */
function syncSeedDurations() {
  const upd = db.prepare('UPDATE videos SET duration_sec = ? WHERE youtube_id = ? AND submitted_by IS NULL AND duration_sec != ?');
  let changed = 0;
  for (const c of CLASSES) for (const [yt, , dur] of c.videos) changed += Number(upd.run(dur, yt, dur).changes);
  if (changed) console.log(`[seed] durasi ${changed} video seed diperbarui.`);
}

/** Database yang sudah berisi (STB) ikut mendapat kelas seed baru tanpa menghapus data lama. */
function syncSeedClasses() {
  const curator = db.prepare("SELECT id FROM users WHERE email = 'kurator@nobarilmu.test'").get();
  if (!curator) return;
  const added = transaction(() => insertMissingClasses(curator.id));
  if (added.classes || added.videos) console.log(`[seed] ditambahkan ${added.classes} kelas mini dan ${added.videos} video baru.`);
}

function seedIfEmpty() {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (c === 0) seed();
  syncSeedClasses();
  syncSeedDurations();
}

if (require.main === module) seed();

module.exports = { seed, seedIfEmpty, syncSeedClasses, CLASSES };
