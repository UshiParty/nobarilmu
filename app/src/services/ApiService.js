// Satu-satunya pintu ke jaringan:
//   Api         -> microservice NobarIlmu sendiri (STB)
//   Integration -> layanan integrasi NobarIlmu yang memanggil API kelompok lain
//                  (LensAjar kelompok Dita, PahamIn kelompok Nadine) dan Wikipedia
// - menambahkan header Authorization: Bearer <token> otomatis
// - timeout, supaya aplikasi tidak menggantung kalau server mati
// - semua kegagalan dijadikan ApiError dengan pesan yang siap ditampilkan (tidak crash)
import { SLOW_TIMEOUT_MS, API_BASE_URL, INTEGRATION_BASE_URL, REQUEST_TIMEOUT_MS } from '../config';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status; // 0 = tidak sampai ke server
    this.code = code;
    this.details = details;
  }
  get isNetwork() {
    return this.status === 0;
  }
}

let authToken = null;
let onUnauthorized = null;

export const setAuthToken = (token) => {
  authToken = token;
};
export const getAuthToken = () => authToken;
/** Dipanggil kalau server membalas 401 padahal kita sedang login (token kedaluwarsa). */
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

export async function request(method, path, { body, auth = true, base = API_BASE_URL, timeoutMs = REQUEST_TIMEOUT_MS, serverName = 'Server' } = {}) {
  if (!base) {
    throw new ApiError(0, 'NOT_CONFIGURED', 'Layanan integrasi belum diatur (EXPO_PUBLIC_INTEGRATION_URL).');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new ApiError(0, 'TIMEOUT', `${serverName} terlalu lama merespons, coba lagi.`);
    }
    throw new ApiError(0, 'NETWORK', `${serverName} sedang tidak bisa dihubungi, coba lagi.`);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return null;

  let data = null;
  try {
    data = await res.json();
  } catch {
    // balasan bukan JSON
  }

  if (!res.ok) {
    const e = data && data.error;
    if (res.status === 401 && auth && authToken && onUnauthorized) onUnauthorized();
    const fallback =
      res.status === 429 ? 'Terlalu banyak permintaan, tunggu sebentar lalu coba lagi.' : `Terjadi kesalahan (${res.status}).`;
    throw new ApiError(res.status, (e && e.code) || `HTTP_${res.status}`, (e && e.message) || fallback, e && e.details);
  }
  return data;
}

const get = (path) => request('GET', path);
const post = (path, body) => request('POST', path, { body });
const enc = encodeURIComponent;

export const Api = {
  health: () => request('GET', '/health', { auth: false }),

  // Identitas & Akses
  login: (email, password) => request('POST', '/auth/login', { auth: false, body: { email, password } }),
  register: (name, email, password) => request('POST', '/auth/register', { auth: false, body: { name, email, password } }),
  me: () => get('/users/me'),
  interests: () => request('GET', '/interests', { auth: false }),
  saveInterests: (interests) => request('PUT', '/users/me/interests', { body: { interests } }),

  // Katalog
  allClasses: () => get('/classes'),
  searchClasses: (q) => get(`/classes?q=${enc(q)}`),
  recommendedClasses: () => get('/classes/recommended'),
  classDetail: (id) => get(`/classes/${enc(id)}`),
  // Tujuan: classId (kelas yang ada) atau proposedTopic (topik yang belum punya kelas)
  submitVideo: ({ youtubeUrl, classId, proposedTopic, reason }) => post('/videos', { youtubeUrl, classId, proposedTopic, reason }),
  createClass: ({ title, category, description, tags, wikiTitle }) => post('/classes', { title, category, description, tags, wikiTitle }),
  mySubmissions: () => get('/videos/submissions/mine'),
  pendingVideos: () => get('/videos/pending'),
  reviewVideo: (id, { decision, note, durationSec, classId }) => request('PATCH', `/videos/${id}/review`, { body: { decision, note, durationSec, classId } }),

  // Catatan Detik
  notes: (videoId, sort = 'time') => get(`/videos/${videoId}/notes?sort=${sort}`),
  addNote: (videoId, second, text) => post(`/videos/${videoId}/notes`, { second, text }),
  likeNote: (id) => post(`/notes/${id}/like`),
  deleteNote: (id) => request('DELETE', `/notes/${id}`),
  moderateNote: (id, hidden) => request('PATCH', `/notes/${id}/moderation`, { body: { hidden } }),

  // Belajar
  saveProgress: (videoId, lastSecond) => request('PUT', `/progress/${videoId}`, { body: { lastSecond: Math.max(0, Math.floor(lastSecond)) } }),
  myStats: () => get('/users/me/stats'),
  myHistory: (limit = 10) => get(`/users/me/history?limit=${limit}`),

  // Nobar
  publicRooms: () => get('/rooms'),
  createRoom: ({ videoId, classId, visibility }) => post('/rooms', { videoId, classId, visibility }),
  room: (code) => get(`/rooms/${enc(code)}`),
  joinRoom: (code) => post(`/rooms/${enc(code)}/join`),
  passRemote: (code, userId) => post(`/rooms/${enc(code)}/remote`, { userId }),
  closeRoom: (code) => post(`/rooms/${enc(code)}/close`),

  // Kuis Live
  quizzes: (code) => get(`/rooms/${enc(code)}/quizzes`),
  createQuiz: (code, quiz) => post(`/rooms/${enc(code)}/quizzes`, quiz),
  deleteQuiz: (code, id) => request('DELETE', `/rooms/${enc(code)}/quizzes/${id}`),
  startQuiz: (code, id) => post(`/rooms/${enc(code)}/quizzes/${id}/start`),
  answerQuiz: (code, id, choice) => post(`/rooms/${enc(code)}/quizzes/${id}/answer`, { choice }),
  endQuiz: (code, id) => post(`/rooms/${enc(code)}/quizzes/${id}/end`),
};

const ASK_TIMEOUT_MS = 75000;

const integration = (method, path, opts = {}) =>
  request(method, path, { ...opts, base: INTEGRATION_BASE_URL, serverName: 'Layanan integrasi' });

/** Layanan integrasi: setiap bagian membawa { source, mode: live|mock, status: ok|cache|unavailable }. */
export const Integration = {
  isConfigured: () => !!INTEGRATION_BASE_URL,
  health: () => integration('GET', '/health', { auth: false }),
  // Ringkasan Wikipedia + tanya-jawab konsep "Uji pahammu" (PahamIn)
  classContext: (idOrSlug) => integration('GET', `/classes/${enc(idOrSlug)}/context`),
  // "Coba di sekitarmu" (LensAjar) terpisah karena bisa lambat (server membatasi 20 detik)
  classNearby: (idOrSlug) => integration('GET', `/classes/${enc(idOrSlug)}/nearby`, { timeoutMs: 30000 }),
  // Scan benda (LensAjar): { object: 'roda' } atau { image: '<base64>', mimeType: 'image/jpeg' }
  // -> topik belajar + kelas mini NobarIlmu yang cocok
  scan: (input) => integration('POST', '/scan', { body: input, timeoutMs: SLOW_TIMEOUT_MS }),
  // Video YouTube terkait (BELUM dikurasi) untuk topik yang belum punya kelas mini
  // topic (opsional) = topik belajar yang lebih spesifik, mis. judul topik LensAjar
  youtubeRelated: (q, topic) => integration('GET', `/youtube/related?q=${enc(q)}${topic ? `&topic=${enc(topic)}` : ''}`),
  // Pertanyaan pemantik diskusi untuk Ruang Nobar (PahamIn, kelompok Nadine)
  discussion: (classId) => integration('GET', `/classes/${enc(classId)}/discussion`, { timeoutMs: SLOW_TIMEOUT_MS }),
  // Materi satu topik LensAjar: ringkasan, poin penting, aktivitas, soal kuis
  lensajarTopic: (id) => integration('GET', `/lensajar/topics/${enc(id)}`, { timeoutMs: SLOW_TIMEOUT_MS }),
  // "Tanya PahamIn" (kelompok Nadine): tanya bebas -> penjelasan AI -> ringkasan (checkpoint) ->
  // jawaban lengkap terbuka. Memanggil AI mereka (server menunggu sampai 60 detik), jadi timeout 75 detik.
  askStart: (topic, question) => integration('POST', '/pahamin/sessions', { body: { topic, question }, timeoutMs: ASK_TIMEOUT_MS }),
  askCheckpoint: (id, summary) => integration('POST', `/pahamin/sessions/${enc(id)}/checkpoint`, { body: { summary }, timeoutMs: ASK_TIMEOUT_MS }),
  askDetail: (id) => integration('GET', `/pahamin/sessions/${enc(id)}`, { timeoutMs: SLOW_TIMEOUT_MS }),
  askHistory: () => integration('GET', '/pahamin/sessions', { timeoutMs: SLOW_TIMEOUT_MS }),
};
