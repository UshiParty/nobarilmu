// MOCK layanan AI kelompok Andin, mengikuti DRAF kontrak contracts/ai-andin.draft.yaml.
// Dipakai selama API asli belum tersedia (AI_BASE_URL kosong).
// Ini BUKAN AI: soal dibuat dengan aturan sederhana (kalimat rumpang dari ringkasan),
// hanya supaya alur aplikasi (buat soal -> host menjelaskan -> soal dipakai) bisa diuji end-to-end.
const crypto = require('node:crypto');

const STOP = new Set(
  'yang dengan untuk dalam pada adalah dari atau karena sebagai tersebut sehingga bahwa ketika setelah sebelum mereka kemudian menjadi bagian sangat lebih'.split(' ')
);

function sentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.split(' ').length >= 5);
}

function keywords(sentence) {
  return [...new Set(sentence.match(/[A-Za-zÀ-ÿ]{5,}/g) || [])].filter((w) => !STOP.has(w.toLowerCase()));
}

/** Pilih acak tapi stabil (sama input -> sama output), supaya mudah diuji. */
function seededShuffle(arr, seed) {
  const out = [...arr];
  let h = crypto.createHash('sha256').update(seed).digest();
  for (let i = out.length - 1; i > 0; i--) {
    const j = h[i % h.length] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
    if (i % 16 === 0) h = crypto.createHash('sha256').update(h).digest();
  }
  return out;
}

const generations = new Map();

function generate({ context, count }) {
  const sents = sentences(context);
  const pool = [...new Set(sents.flatMap(keywords))];
  const items = [];
  for (const s of sents) {
    if (items.length >= count) break;
    const kw = keywords(s).sort((a, b) => b.length - a.length)[0];
    if (!kw) continue;
    const distractors = seededShuffle(pool.filter((w) => w.toLowerCase() !== kw.toLowerCase()), s).slice(0, 3);
    if (distractors.length < 1) continue;
    const options = seededShuffle([kw, ...distractors], kw);
    items.push({
      question: `Lengkapi kalimat: "${s.replace(kw, '____')}"`.slice(0, 200),
      options: options.map((o) => o.slice(0, 100)),
      answerIndex: options.indexOf(kw),
      rationale: `Kalimat aslinya: "${s}"`.slice(0, 300),
    });
  }
  const id = 'mock-' + crypto.randomBytes(6).toString('hex');
  generations.set(id, items);
  return { id, items };
}

/** Aturan mock untuk "jelaskan dulu sebelum pakai": minimal 30 karakter dan 6 kata. */
function explain(id, { explanation }) {
  if (!generations.has(id)) return null;
  const text = String(explanation || '').trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  if (text.length < 30 || words < 6) {
    return {
      accepted: false,
      feedback: 'Penjelasan terlalu singkat. Tulis dengan kata-katamu sendiri kenapa soal dan kuncinya sudah benar (minimal 6 kata).',
    };
  }
  return { accepted: true, feedback: 'Penjelasan diterima. Soal boleh dipakai.' };
}

module.exports = { generate, explain };
