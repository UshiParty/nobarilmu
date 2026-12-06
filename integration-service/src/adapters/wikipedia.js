// Subdomain generic "Ringkasan Topik": ringkasan singkat dari Wikipedia bahasa Indonesia.
const config = require('../config');
const { fetchJson } = require('../lib/http');
const { TtlCache, cached } = require('../lib/cache');

const cache = new TtlCache(24 * 60 * 60 * 1000);

/** @returns {Promise<{value: {title, extract, url}, status: 'ok'|'cache'}>} */
function summary(title) {
  return cached(cache, title, async () => {
    const raw = await fetchJson('Wikipedia', `${config.wikipediaBaseUrl}/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
    return {
      title: raw.title,
      extract: String(raw.extract || '').slice(0, 800),
      url: raw.content_urls && raw.content_urls.mobile ? raw.content_urls.mobile.page : null,
    };
  });
}

module.exports = { summary };
