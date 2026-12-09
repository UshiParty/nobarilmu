// Subdomain generic "Metadata Video": ambil judul & durasi dari YouTube.
// Pakai YouTube Data API (videos.list, 1 unit kuota) kalau YOUTUBE_API_KEY diisi,
// kalau tidak pakai oEmbed (tanpa key, hanya judul). Selalu dengan timeout,
// dan kalau gagal tetap jalan (mengembalikan null), sesuai prinsip tahan gangguan.
const config = require('../../config');

const thumbnailUrl = (youtubeId) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** Ubah durasi ISO-8601 (PT4M13S) menjadi detik. */
function isoDurationToSeconds(iso) {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

async function fetchJson(url, timeoutMs = 4000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** @returns {Promise<{title: string|null, durationSec: number|null, embeddable: boolean|null}>} */
async function fetchVideoMeta(youtubeId) {
  try {
    if (config.youtubeApiKey) {
      const url =
        'https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status' +
        `&id=${encodeURIComponent(youtubeId)}&key=${encodeURIComponent(config.youtubeApiKey)}`;
      const data = await fetchJson(url);
      const item = data.items && data.items[0];
      if (!item) return { title: null, durationSec: null, embeddable: false };
      return {
        title: item.snippet.title,
        durationSec: isoDurationToSeconds(item.contentDetails.duration),
        embeddable: item.status.embeddable,
      };
    }
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      'https://www.youtube.com/watch?v=' + youtubeId
    )}`;
    const data = await fetchJson(url);
    return { title: data.title || null, durationSec: null, embeddable: null };
  } catch (err) {
    console.warn(`[youtube] metadata ${youtubeId} gagal diambil: ${err.message}`);
    return { title: null, durationSec: null, embeddable: null };
  }
}

// ---------- Video terkait (untuk kelompok scan benda / LensAjar) ----------
// Cari video MATERI BELAJAR di YouTube untuk sebuah benda/topik: kata kunci + "materi pelajaran",
// kategori Education, bahasa Indonesia, durasi 1-20 menit, judul lagu/hiburan dibuang.
// Hasil ini BELUM dikurasi (ditandai curated:false). Kuota: 101 unit per kata kunci baru
// (jatah 10.000/hari), jadi di-cache 24 jam; kalau YouTube gagal, pakai cache lama bila ada.
const RELATED_TTL_MS = 24 * 60 * 60 * 1000;
const relatedCache = new Map(); // searchQuery -> { at, videos }
const MIN_SEC = 60;
const MAX_SEC = 20 * 60;
const ALLOWED_CATEGORIES = new Set(['27', '28']); // Education, Science & Technology
const BLOCKED = /\b(lirik|lyrics?|official (music )?video|music video|mv|karaoke|cover|dangdut|koplo|remix|live (music|session|concert)|konser|prank|vlog|reaction|tiktok|shorts|trailer|fyp|ft\.|feat\.)\b/i;

const decode = (s) =>
  String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

function buildRelatedQuery(q, topic) {
  return `${String(topic || q).trim().replace(/\s+/g, ' ')} materi pelajaran`.toLowerCase();
}

async function searchYoutube(searchQuery) {
  const key = encodeURIComponent(config.youtubeApiKey);
  const base = 'https://www.googleapis.com/youtube/v3';
  const s = await fetchJson(
    `${base}/search?part=snippet&type=video&maxResults=20&relevanceLanguage=id&regionCode=ID` +
      `&videoEmbeddable=true&safeSearch=strict&videoCategoryId=27&q=${encodeURIComponent(searchQuery)}&key=${key}`,
    8000
  );
  const ids = (s.items || []).map((i) => i.id && i.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const d = await fetchJson(`${base}/videos?part=snippet,contentDetails,status&id=${ids.join(',')}&key=${key}`, 8000);
  return (d.items || [])
    .map((it) => ({
      youtubeId: it.id,
      title: decode(it.snippet && it.snippet.title).slice(0, 150),
      channel: decode(it.snippet && it.snippet.channelTitle).slice(0, 60),
      durationSec: isoDurationToSeconds(it.contentDetails && it.contentDetails.duration) || 0,
      embeddable: !!(it.status && it.status.embeddable),
      snippet: it.snippet || {},
    }))
    .filter((it) => {
      const lang = it.snippet.defaultAudioLanguage || it.snippet.defaultLanguage;
      return (
        it.embeddable &&
        it.durationSec >= MIN_SEC &&
        it.durationSec <= MAX_SEC &&
        !(lang && !String(lang).toLowerCase().startsWith('id')) &&
        ALLOWED_CATEGORIES.has(String(it.snippet.categoryId || '27')) &&
        !BLOCKED.test(it.title)
      );
    })
    .slice(0, 8)
    .map(({ youtubeId, title, channel, durationSec }) => ({
      youtubeId,
      title,
      channel,
      durationSec,
      thumbnailUrl: thumbnailUrl(youtubeId),
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      curated: false,
    }));
}

/** @returns {Promise<{videos: Array, status: 'ok'|'cache'|'off'|'unavailable', searchQuery: string}>} */
async function relatedVideos(q, topic) {
  const searchQuery = buildRelatedQuery(q, topic);
  if (!config.youtubeApiKey) return { videos: [], status: 'off', searchQuery };
  const hit = relatedCache.get(searchQuery);
  if (hit && Date.now() - hit.at < RELATED_TTL_MS) return { videos: hit.videos, status: 'cache', searchQuery };
  try {
    const videos = await searchYoutube(searchQuery);
    if (relatedCache.size > 500) relatedCache.delete(relatedCache.keys().next().value);
    relatedCache.set(searchQuery, { at: Date.now(), videos });
    return { videos, status: 'ok', searchQuery };
  } catch (err) {
    console.warn(`[youtube] video terkait "${searchQuery}" gagal: ${err.message}`);
    if (hit) return { videos: hit.videos, status: 'cache', searchQuery };
    return { videos: [], status: 'unavailable', searchQuery };
  }
}

module.exports = { fetchVideoMeta, thumbnailUrl, relatedVideos, buildRelatedQuery, BLOCKED };
