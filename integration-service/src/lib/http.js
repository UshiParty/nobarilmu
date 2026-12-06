// Pemanggilan HTTP ke layanan lain: selalu dengan batas waktu, dan error dibedakan
// antara "tidak terjangkau" (UpstreamError) dan "dibalas dengan error" (status dari hulu).
const config = require('../config');

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Layanan hulu (kelompok lain / Wikipedia / core) gagal atau tidak terjangkau. */
class UpstreamError extends Error {
  constructor(service, message, status = 0, body = null) {
    super(message);
    this.service = service;
    this.status = status; // 0 = timeout / tidak terjangkau
    this.body = body;
  }
}

async function fetchJson(service, url, { method = 'GET', headers = {}, body, timeoutMs = config.timeoutMs } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Accept: 'application/json',
        'User-Agent': config.userAgent,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' ? `tidak merespons dalam ${timeoutMs} ms` : 'tidak bisa dihubungi';
    throw new UpstreamError(service, `${service} ${why}`);
  }
  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new UpstreamError(service, `${service} membalas bukan JSON`, res.status);
    }
  }
  if (!res.ok) throw new UpstreamError(service, `${service} membalas HTTP ${res.status}`, res.status, data);
  return data;
}

module.exports = { HttpError, UpstreamError, fetchJson };
