const fs = require('node:fs');
const path = require('node:path');

// Baca .env sederhana (tanpa dependensi) bila ada; variabel yang sudah di-set tidak ditimpa.
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const config = require('./config');
const app = require('./app');
const lensajar = require('./adapters/lensajar');
const pahamin = require('./adapters/pahamin');
const youtube = require('./adapters/youtube');

const server = app.listen(config.port, () => {
  console.log(`[integrasi] jalan di port ${config.port}`);
  console.log(`[integrasi] core: ${config.coreApiUrl}`);
  console.log(`[integrasi] LensAjar (kelompok Dita): ${lensajar.mode()}${lensajar.mode() === 'live' ? ` (${config.lensajarBaseUrl})` : ''}`);
  console.log(`[integrasi] PahamIn (kelompok Nadine): ${pahamin.mode()}${pahamin.mode() === 'live' ? ` (${config.pahaminBaseUrl})` : ''}`);
  console.log(`[integrasi] YouTube (video terkait): ${youtube.enabled() ? 'aktif' : 'mati (isi YOUTUBE_API_KEY)'}`);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
