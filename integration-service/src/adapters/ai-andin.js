// Anti-Corruption Layer untuk layanan AI kelompok Andin (Pembangkitan Soal).
// Mereka: platform AI yang mewajibkan pengguna MENJELASKAN dulu sebelum hasil AI boleh dipakai.
// Kita: hasil itu adalah soal pilihan ganda untuk Kuis Live; host menjelaskan/memeriksa soal dulu.
//
// Kontrak yang dipakai masih DRAF (contracts/ai-andin.draft.yaml) sampai disepakati dengan kelompok Andin.
// Kalau bentuk API mereka berbeda, cukup ubah fungsi toItems()/request di file ini;
// route dan aplikasi tidak perlu diubah karena memakai model kita sendiri.
const config = require('../config');
const { fetchJson } = require('../lib/http');
const mock = require('../mocks/ai');

const mode = () => (config.aiBaseUrl ? 'live' : 'mock');
const headers = () => (config.aiApiKey ? { 'X-API-Key': config.aiApiKey } : {});

/** Terjemahkan bentuk soal mereka ke model Kuis Live kita, buang yang tidak valid. */
function toItems(raw) {
  if (!raw || !Array.isArray(raw.items)) return [];
  return raw.items
    .filter(
      (it) =>
        it &&
        typeof it.question === 'string' &&
        Array.isArray(it.options) &&
        it.options.length >= 2 &&
        it.options.length <= 4 &&
        Number.isInteger(it.answerIndex) &&
        it.answerIndex >= 0 &&
        it.answerIndex < it.options.length
    )
    .map((it) => ({
      question: it.question.trim().slice(0, 200),
      options: it.options.map((o) => String(o).trim().slice(0, 100)),
      correctIndex: it.answerIndex,
      explanation: typeof it.rationale === 'string' ? it.rationale.trim().slice(0, 300) : null,
    }));
}

/** @returns {Promise<{remoteId: string, items: Array, mode: 'live'|'mock'}>} */
async function generateQuestions(context, count) {
  const body = { type: 'mcq', context, count, language: 'id' };
  const raw =
    mode() === 'live'
      ? await fetchJson('Layanan AI kelompok Andin', `${config.aiBaseUrl}/generations`, {
          method: 'POST',
          body,
          headers: headers(),
          timeoutMs: config.aiTimeoutMs,
        })
      : mock.generate(body);
  return { remoteId: String(raw.id), items: toItems(raw), mode: mode() };
}

/** Kirim penjelasan host; AI kelompok Andin memutuskan apakah hasil boleh dipakai. */
async function submitExplanation(remoteId, explanation) {
  const raw =
    mode() === 'live'
      ? await fetchJson(
          'Layanan AI kelompok Andin',
          `${config.aiBaseUrl}/generations/${encodeURIComponent(remoteId)}/explanations`,
          { method: 'POST', body: { explanation }, headers: headers(), timeoutMs: config.aiTimeoutMs }
        )
      : mock.explain(remoteId, { explanation });
  if (!raw) return { accepted: false, feedback: 'Sesi soal AI sudah tidak dikenal, buat ulang soalnya.' };
  return { accepted: raw.accepted === true, feedback: String(raw.feedback || '') };
}

module.exports = { mode, generateQuestions, submitExplanation, toItems };
