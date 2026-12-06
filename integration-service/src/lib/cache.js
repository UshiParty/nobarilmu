// Cache sederhana di memori dengan masa berlaku. Dipakai supaya kelompok lain tidak dipanggil
// terus-menerus, dan supaya data terakhir yang berhasil tetap bisa ditampilkan saat mereka mati.
class TtlCache {
  constructor(ttlMs, maxEntries = 500) {
    this.ttlMs = ttlMs;
    this.max = maxEntries;
    this.map = new Map();
  }

  /** Nilai yang masih segar, atau undefined. */
  get(key) {
    const e = this.map.get(key);
    return e && e.expires > Date.now() ? e.value : undefined;
  }

  /** Nilai terakhir walaupun sudah kedaluwarsa (cadangan saat hulu mati). */
  getStale(key) {
    const e = this.map.get(key);
    return e ? e.value : undefined;
  }

  set(key, value) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
  }
}

/**
 * Ambil dari cache; kalau tidak ada, panggil `load()`. Kalau `load()` gagal dan ada data lama,
 * kembalikan data lama dengan status 'cache'. Kalau tidak ada sama sekali, lempar error aslinya.
 * @returns {Promise<{value: any, status: 'ok'|'cache'}>}
 */
async function cached(cache, key, load) {
  const fresh = cache.get(key);
  if (fresh !== undefined) return { value: fresh, status: 'ok' };
  try {
    const value = await load();
    cache.set(key, value);
    return { value, status: 'ok' };
  } catch (err) {
    const stale = cache.getStale(key);
    if (stale !== undefined) return { value: stale, status: 'cache' };
    throw err;
  }
}

module.exports = { TtlCache, cached };
