// Alamat API dibaca dari .env (EXPO_PUBLIC_*), supaya pindah dari alamat pengembangan
// ke URL publik cukup mengganti satu baris, tanpa mengubah kode.
const DEFAULT_API_URL = 'https://kelompokFarizRiko.stei.site/api';

const clean = (u) => (u || '').trim().replace(/\/+$/, '');

/** Microservice NobarIlmu di STB. */
export const API_BASE_URL = clean(process.env.EXPO_PUBLIC_API_URL) || DEFAULT_API_URL;

/**
 * Layanan integrasi (Tugas 3, di luar STB): AI kelompok Andin, scan kelompok Dita, Wikipedia.
 * Kosong = fitur integrasi menampilkan pesan "belum diatur", fitur lain tetap jalan.
 */
export const INTEGRATION_BASE_URL = clean(process.env.EXPO_PUBLIC_INTEGRATION_URL);

export const REQUEST_TIMEOUT_MS = 10000;
/** AI butuh waktu lebih lama untuk membuat soal. */
export const AI_TIMEOUT_MS = 30000;

/** wss://host/ws/rooms/KODE dari alamat API yang sedang dipakai (http -> ws, https -> wss). */
export function roomSocketUrl(code, token, base = API_BASE_URL) {
  const origin = base.replace(/^http/, 'ws').replace(/\/api$/, '');
  return `${origin}/ws/rooms/${encodeURIComponent(code)}?token=${encodeURIComponent(token)}`;
}
