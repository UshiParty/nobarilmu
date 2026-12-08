// MOCK PahamIn (kelompok Nadine), bentuk respons SAMA dengan kontrak v1.0 mereka
// (https://sakitkepala.stei.site/api, dicek 8 Des 2026). Untuk pengujian / saat PAHAMIN_BASE_URL kosong.
const DATA = {
  batik: [
    { question: 'Apa fungsi utama dari malam atau lilin dalam proses membatik?', answer: 'Malam berfungsi sebagai zat perintang warna agar bagian yang tertutup tidak terkena pewarna saat pencelupan.' },
    { question: 'Apa alat utama yang digunakan dalam teknik pembuatan batik tulis tradisional?', answer: 'Canting, yaitu alat untuk menorehkan cairan malam panas pada kain.' },
  ],
  'komponen perangkat keras komputer': [
    { question: 'Apa fungsi CPU pada komputer?', answer: 'CPU memproses instruksi dan menjalankan perhitungan program.' },
  ],
};

const norm = (t) => String(t || '').trim().replace(/\s+/g, ' ').toLowerCase();

function handle(path) {
  const url = new URL(path, 'http://mock');
  const limit = Number(url.searchParams.get('limit')) || 20;
  if (url.pathname === '/topics') {
    return { contract_version: '1.0', topics: Object.entries(DATA).map(([topic, items]) => ({ topic, count: items.length })).slice(0, limit) };
  }
  const topic = norm(url.searchParams.get('topic'));
  const items = (DATA[topic] || []).slice(0, limit);
  if (url.pathname === '/qa') return { contract_version: '1.0', topic, count: items.length, items };
  if (url.pathname === '/questions') return { contract_version: '1.0', topic, count: items.length, questions: items.map((i) => i.question) };
  const { UpstreamError } = require('../lib/http');
  throw new UpstreamError('PahamIn (kelompok Nadine)', 'endpoint tidak dikenal', 404);
}

module.exports = { DATA, handle };
