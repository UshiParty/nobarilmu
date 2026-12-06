// Anti-Corruption Layer untuk layanan scan benda kelompok Dita (Pemetaan Benda-Konsep).
// Mereka: pengguna scan benda (mis. roda) -> muncul materi terkait (mis. lingkaran).
// Kita ambil: (1) daftar benda untuk sebuah konsep -> kartu "Cari di sekitarmu" di Detail Kelas,
//             (2) benda yang sedang sering di-scan -> kartu di Beranda.
// Mereka ambil dari kita: GET /classes?tag=<konsep> di core NobarIlmu (pakai X-API-Key).
//
// Kontrak yang dipakai masih DRAF (contracts/scan-dita.draft.yaml) sampai disepakati dengan kelompok Dita.
const config = require('../config');
const { fetchJson, UpstreamError } = require('../lib/http');
const { TtlCache, cached } = require('../lib/cache');
const mock = require('../mocks/scan');

const SERVICE = 'Layanan scan kelompok Dita';
const mode = () => (config.scanBaseUrl ? 'live' : 'mock');
const headers = () => (config.scanApiKey ? { 'X-API-Key': config.scanApiKey } : {});

const objectsCache = new TtlCache(10 * 60 * 1000);
const trendingCache = new TtlCache(5 * 60 * 1000);

function cleanObjects(raw) {
  if (!raw || !Array.isArray(raw.objects)) return [];
  return raw.objects
    .filter((o) => o && typeof o.name === 'string' && o.name.trim())
    .slice(0, 6)
    .map((o) => ({ name: o.name.trim().slice(0, 60), hint: typeof o.hint === 'string' ? o.hint.trim().slice(0, 160) : '' }));
}

/**
 * Benda di sekitar untuk sebuah konsep. Konsep yang tidak dikenal mereka -> [].
 * @returns {Promise<{objects: Array, status: 'ok'|'cache'}>}
 */
async function objectsForConcept(concept) {
  const key = String(concept).toLowerCase();
  const { value, status } = await cached(objectsCache, key, async () => {
    if (mode() === 'mock') return cleanObjects(mock.objectsFor(key));
    try {
      return cleanObjects(await fetchJson(SERVICE, `${config.scanBaseUrl}/concepts/${encodeURIComponent(key)}/objects`, { headers: headers() }));
    } catch (err) {
      if (err instanceof UpstreamError && err.status === 404) return [];
      throw err;
    }
  });
  return { objects: value, status };
}

/** @returns {Promise<{items: Array<{name, concept, scans}>, status: 'ok'|'cache'}>} */
async function trending(limit = 5) {
  const { value, status } = await cached(trendingCache, `t${limit}`, async () => {
    const raw = mode() === 'mock' ? mock.trending(limit) : await fetchJson(SERVICE, `${config.scanBaseUrl}/objects/trending?limit=${limit}`, { headers: headers() });
    return (Array.isArray(raw && raw.data) ? raw.data : [])
      .filter((t) => t && typeof t.name === 'string' && typeof t.concept === 'string')
      .slice(0, limit)
      .map((t) => ({ name: t.name.slice(0, 60), concept: t.concept.toLowerCase(), scans: Number(t.scans) || 0 }));
  });
  return { items: value, status };
}

module.exports = { SERVICE, mode, objectsForConcept, trending };
