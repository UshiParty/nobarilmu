// Pencocokan hasil scan LensAjar -> kelas mini NobarIlmu lewat tag kelas.
// Aturan: kelas cocok hanya bila ada TAG SPESIFIK (mis. batik, roda, banjir, lingkaran) yang muncul
// sebagai kata utuh di nama benda atau JUDUL topik LensAjar. Tag umum / nama mapel (seni, budaya,
// matematika, sains, ...) boleh menambah skor tetapi tidak cukup sendirian, dan mapel & alasan topik
// tidak ikut dicocokkan: kalau ikut, "bunga" (topik bermapel Matematika & Seni Budaya) keliru cocok
// dengan kelas Lingkaran dan Gamelan.
const GENERIC = new Set([
  'budaya', 'sejarah', 'sains', 'lingkungan', 'seni', 'bahasa', 'teknologi', 'kesehatan',
  'matematika', 'kimia', 'fisika', 'biologi', 'musik', 'geometri', 'eksperimen', 'bencana', 'mitigasi', 'jawa',
]);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (word, text) => new RegExp(`(^|[^a-z])${escape(word)}([^a-z]|$)`).test(text);

/** Teks yang dicocokkan: nama benda + judul topik saja (tanpa mapel & alasan yang panjang/umum). */
function scanText(scan) {
  return [scan.object, scan.detected.name, ...scan.topics.map((t) => t.title)].join(' ').toLowerCase();
}

/**
 * @param scan hasil lensajar.toScan
 * @param classes ringkasan kelas dari core (GET /classes)
 * @returns kelas yang cocok, skor tertinggi dulu, dengan daftar tag yang cocok
 */
function matchClasses(scan, classes) {
  const text = scanText(scan);
  return classes
    .map((c) => {
      const matched = (c.tags || []).filter((tag) => hasWord(tag.toLowerCase(), text));
      const specific = matched.filter((t) => !GENERIC.has(t.toLowerCase()));
      const score = specific.length * 2 + (matched.length - specific.length);
      return { c, matched, specific, score };
    })
    .filter((x) => x.specific.length > 0 && x.c.videoCount > 0)
    .sort((a, b) => b.score - a.score || a.c.id - b.c.id)
    .map(({ c, matched }) => ({
      id: c.id,
      slug: c.slug,
      title: c.title,
      category: c.category,
      videoCount: c.videoCount,
      totalDurationSec: c.totalDurationSec,
      thumbnailUrl: c.thumbnailUrl,
      matchedTags: matched,
    }));
}

/** Topik LensAjar yang paling cocok dengan sebuah kelas (untuk "Coba di sekitarmu"). */
function bestTopicForClass(scan, cls) {
  const tags = (cls.tags || []).map((t) => t.toLowerCase());
  let best = null;
  for (const t of scan.topics) {
    const text = `${t.title} ${t.reason}`.toLowerCase();
    const score = tags.filter((tag) => text.includes(tag)).length;
    if (!best || score > best.score) best = { topic: t, score };
  }
  return best ? best.topic : null;
}

/**
 * Topik PahamIn yang cocok dengan sebuah kelas (topik mereka = apa yang diketik pengguna, huruf kecil).
 * Cocok bila topik sama dengan tag kelas, topik memuat tag kelas sebagai kata utuh
 * ("komponen perangkat keras komputer" ~ tag "komputer"), atau judul kelas memuat topik itu.
 * Bila beberapa cocok, pilih yang Q&A-nya paling banyak.
 */
function pahaminTopicForClass(cls, topics) {
  const tags = (cls.tags || []).map((t) => t.toLowerCase());
  const title = String(cls.title || '').toLowerCase();
  const word = hasWord;
  const hits = topics.filter(
    (t) => t.count > 0 && (tags.includes(t.topic) || tags.some((tag) => word(tag, t.topic)) || word(t.topic, title))
  );
  hits.sort((a, b) => (tags.includes(b.topic) ? 1 : 0) - (tags.includes(a.topic) ? 1 : 0) || b.count - a.count);
  return hits[0] ? hits[0].topic : null;
}

module.exports = { matchClasses, bestTopicForClass, pahaminTopicForClass };
