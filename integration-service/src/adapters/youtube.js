// Pencarian video MATERI BELAJAR terkait di YouTube Data API v3, untuk topik yang belum punya kelas
// mini (mis. hasil scan "bunga"). Kata kunci = topik belajar + "materi pelajaran", kategori Education,
// dan judul lagu/hiburan dibuang, supaya "bunga" tidak menghasilkan lagu berjudul "Bunga". Hasilnya BELUM dikurasi: aplikasi menandainya begitu, dan pengguna
// bisa mengusulkannya ke kurator lewat alur Sumbang. Kuota: search.list 100 unit + videos.list 1 unit
// per pencarian (jatah gratis 10.000 unit/hari), jadi hasil di-cache 24 jam per kata kunci.
const config = require('../config');
const { fetchJson } = require('../lib/http');
const { TtlCache, cached } = require('../lib/cache');

const SERVICE = 'YouTube';
const cache = new TtlCache(24 * 60 * 60 * 1000);
const MIN_SEC = 60; // terlalu pendek: biasanya Shorts / potongan
const MAX_SEC = 20 * 60; // kelas mini = video pendek

const enabled = () => !!config.youtubeApiKey;

// Hanya video materi belajar: kategori YouTube 27 = Education, 28 = Science & Technology.
const EDU_CATEGORY = '27';
const ALLOWED_CATEGORIES = new Set(['27', '28']);
// Judul yang jelas bukan materi pelajaran (lagu, hiburan) dibuang walau lolos kategori.
const BLOCKED = /\b(lirik|lyrics?|official (music )?video|music video|mv|karaoke|cover|dangdut|koplo|remix|live (music|session|concert)|konser|prank|vlog|reaction|tiktok|shorts|trailer|fyp|ft\.|feat\.)\b/i;

/** Kata kunci pencarian: topik belajar (mis. dari LensAjar) + penanda materi pelajaran. */
function buildQuery(q, topic) {
  const base = (topic || q).trim().replace(/\s+/g, ' ');
  return `${base} materi pelajaran`.toLowerCase();
}

function isoToSec(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

/** Bahasa audio diketahui dan bukan Indonesia -> buang (judul bisa saja terjemahan otomatis). */
function notIndonesian(snippet) {
  const lang = snippet.defaultAudioLanguage || snippet.defaultLanguage;
  return !!lang && !String(lang).toLowerCase().startsWith('id');
}

const decode = (s) =>
  String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

async function search(q) {
  const key = encodeURIComponent(config.youtubeApiKey);
  const s = await fetchJson(
    SERVICE,
    `${config.youtubeBaseUrl}/search?part=snippet&type=video&maxResults=20&relevanceLanguage=id&regionCode=ID` +
      `&videoEmbeddable=true&safeSearch=strict&videoCategoryId=${EDU_CATEGORY}&q=${encodeURIComponent(q)}&key=${key}`
  );
  const ids = (s.items || []).map((i) => i.id && i.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const d = await fetchJson(SERVICE, `${config.youtubeBaseUrl}/videos?part=snippet,contentDetails,status&id=${ids.join(',')}&key=${key}`);
  return (d.items || [])
    .map((v) => ({
      youtubeId: v.id,
      title: decode(v.snippet && v.snippet.title).slice(0, 150),
      channel: decode(v.snippet && v.snippet.channelTitle).slice(0, 60),
      durationSec: isoToSec(v.contentDetails && v.contentDetails.duration),
      embeddable: !!(v.status && v.status.embeddable),
      snippet: v.snippet || {},
    }))
    .filter(
      (v) =>
        v.embeddable &&
        v.durationSec >= MIN_SEC &&
        v.durationSec <= MAX_SEC &&
        !notIndonesian(v.snippet) &&
        ALLOWED_CATEGORIES.has(String(v.snippet.categoryId || EDU_CATEGORY)) &&
        !BLOCKED.test(v.title)
    )
    .slice(0, 8)
    .map(({ youtubeId, title, channel, durationSec }) => ({
      youtubeId,
      title,
      channel,
      durationSec,
      thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
    }));
}

/**
 * @param query topik yang dicari pengguna (mis. "bunga")
 * @param topic judul topik belajar yang lebih spesifik, bila ada (mis. dari LensAjar)
 * @returns {Promise<{value: Array, status: 'ok'|'cache', searchQuery: string}>}
 */
async function related(query, topic) {
  const searchQuery = buildQuery(query, topic);
  const r = await cached(cache, searchQuery, () => search(searchQuery));
  return { ...r, searchQuery };
}

module.exports = { SERVICE, enabled, related, isoToSec, buildQuery, BLOCKED };
