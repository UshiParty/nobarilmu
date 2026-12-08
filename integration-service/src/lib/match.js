// Pencocokan hasil scan LensAjar -> kelas mini NobarIlmu lewat tag kelas.
// Teks yang dicocokkan: nama benda + judul, mapel, & alasan topik dari LensAjar.
// Tag umum (budaya, sejarah, sains, lingkungan) berbobot 1, tag spesifik (batik, banjir, kimia, …) berbobot 2;
// kelas baru dianggap cocok bila skornya >= 2, supaya satu kata umum saja tidak cukup.
const GENERIC = new Set(['budaya', 'sejarah', 'sains', 'lingkungan', 'seni', 'bahasa', 'teknologi', 'kesehatan']);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function scanText(scan) {
  return [scan.object, scan.detected.name, ...scan.topics.map((t) => `${t.title} ${t.subject || ''} ${t.reason}`)].join(' ').toLowerCase();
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
      const matched = (c.tags || []).filter((tag) => new RegExp(`(^|[^a-z])${escape(tag.toLowerCase())}([^a-z]|$)`).test(text));
      const score = matched.reduce((s, t) => s + (GENERIC.has(t.toLowerCase()) ? 1 : 2), 0);
      return { c, matched, score };
    })
    .filter((x) => x.score >= 2 && x.c.videoCount > 0)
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
  const word = (needle, hay) => new RegExp(`(^|[^a-z])${escape(needle)}([^a-z]|$)`).test(hay);
  const hits = topics.filter(
    (t) => t.count > 0 && (tags.includes(t.topic) || tags.some((tag) => word(tag, t.topic)) || word(t.topic, title))
  );
  hits.sort((a, b) => (tags.includes(b.topic) ? 1 : 0) - (tags.includes(a.topic) ? 1 : 0) || b.count - a.count);
  return hits[0] ? hits[0].topic : null;
}

module.exports = { matchClasses, bestTopicForClass, pahaminTopicForClass };
