// Uji ApiService dengan fetch tiruan: header token, pemetaan error, timeout, server mati,
// token kedaluwarsa, dan layanan integrasi yang belum diatur.
import { roomSocketUrl } from '../src/config';

const json = (status, body) => Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) });

let Api;
let Integration;
let ApiError;
let setAuthToken;
let setUnauthorizedHandler;

function loadService(env = {}) {
  jest.resetModules();
  process.env.EXPO_PUBLIC_API_URL = 'https://contoh.test/api';
  process.env.EXPO_PUBLIC_INTEGRATION_URL = env.integration ?? 'https://contoh-int.test/api';
  ({ Api, Integration, ApiError, setAuthToken, setUnauthorizedHandler } = require('../src/services/ApiService'));
}

beforeEach(() => {
  loadService();
  global.fetch = jest.fn();
});

test('mengirim token Bearer dan body JSON', async () => {
  setAuthToken('tok123');
  fetch.mockReturnValue(json(200, { data: { videoId: 1, lastSecond: 40 } }));
  await Api.saveProgress(1, 40.7);
  const [url, opts] = fetch.mock.calls[0];
  expect(url).toBe('https://contoh.test/api/progress/1');
  expect(opts.method).toBe('PUT');
  expect(opts.headers.Authorization).toBe('Bearer tok123');
  expect(JSON.parse(opts.body)).toEqual({ lastSecond: 40 });
});

test('error server dipetakan ke ApiError dengan pesan & field', async () => {
  fetch.mockReturnValue(json(400, { error: { code: 'VALIDATION_ERROR', message: 'Detik catatan harus di antara 0 dan 481', details: { field: 'second' } } }));
  const err = await Api.addNote(1, 999, 'catatan').catch((e) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err.status).toBe(400);
  expect(err.code).toBe('VALIDATION_ERROR');
  expect(err.details.field).toBe('second');
});

test('server mati -> pesan jelas, tidak crash', async () => {
  fetch.mockRejectedValue(new TypeError('Network request failed'));
  const err = await Api.publicRooms().catch((e) => e);
  expect(err.isNetwork).toBe(true);
  expect(err.message).toMatch(/tidak bisa dihubungi/);
});

test('timeout -> ApiError TIMEOUT', async () => {
  jest.useFakeTimers();
  fetch.mockImplementation((_url, { signal }) => new Promise((_res, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
  const p = Api.publicRooms().catch((e) => e);
  jest.advanceTimersByTime(10001);
  const err = await p;
  expect(err.code).toBe('TIMEOUT');
  jest.useRealTimers();
});

test('401 saat login -> handler keluar dipanggil', async () => {
  const handler = jest.fn();
  setUnauthorizedHandler(handler);
  setAuthToken('kedaluwarsa');
  fetch.mockReturnValue(json(401, { error: { code: 'UNAUTHORIZED', message: 'Token tidak valid' } }));
  await Api.me().catch(() => {});
  expect(handler).toHaveBeenCalledTimes(1);
});

test('429 tanpa body -> pesan bahasa Indonesia', async () => {
  fetch.mockReturnValue(Promise.resolve({ status: 429, ok: false, json: () => Promise.reject(new Error('bukan json')) }));
  const err = await Api.publicRooms().catch((e) => e);
  expect(err.message).toMatch(/Terlalu banyak permintaan/);
});

test('Integration: scan benda (LensAjar) memakai alamat layanan integrasi', async () => {
  fetch.mockReturnValue(json(200, { data: { topics: [], classes: [] } }));
  await Integration.scan({ object: 'roda' });
  const [url, opts] = fetch.mock.calls[0];
  expect(url).toBe('https://contoh-int.test/api/scan');
  expect(JSON.parse(opts.body)).toEqual({ object: 'roda' });
});

test('Integration: video YouTube terkait', async () => {
  fetch.mockReturnValue(json(200, { data: { videos: [] } }));
  await Integration.youtubeRelated('bunga mawar');
  expect(fetch.mock.calls[0][0]).toBe('https://contoh-int.test/api/youtube/related?q=bunga%20mawar');
  await Integration.youtubeRelated('bunga', 'Bagian-bagian bunga');
  expect(fetch.mock.calls[1][0]).toBe('https://contoh-int.test/api/youtube/related?q=bunga&topic=Bagian-bagian%20bunga');
});

test('Api: usulan topik baru dikirim tanpa classId', async () => {
  fetch.mockReturnValue(json(201, { data: {} }));
  await Api.submitVideo({ youtubeUrl: 'https://youtu.be/abcdefghijk', proposedTopic: 'bunga', reason: 'alasan panjang sekali di sini' });
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ youtubeUrl: 'https://youtu.be/abcdefghijk', proposedTopic: 'bunga', reason: 'alasan panjang sekali di sini' });
});

test('Integration: bahan diskusi PahamIn per kelas', async () => {
  fetch.mockReturnValue(json(200, { data: { questions: [] } }));
  await Integration.discussion(1);
  expect(fetch.mock.calls[0][0]).toBe('https://contoh-int.test/api/classes/1/discussion');
});

test('Integration: LensAjar lambat -> batas waktu panjang, bukan 10 detik', async () => {
  jest.useFakeTimers();
  let aborted = false;
  fetch.mockImplementation((_url, { signal }) => new Promise((_res, rej) => signal.addEventListener('abort', () => { aborted = true; rej(Object.assign(new Error('x'), { name: 'AbortError' })); })));
  const p = Integration.lensajarTopic('lingkaran').catch((e) => e);
  jest.advanceTimersByTime(15000);
  expect(aborted).toBe(false);
  jest.advanceTimersByTime(31000);
  expect((await p).code).toBe('TIMEOUT');
  jest.useRealTimers();
});

test('Integration belum diatur -> NOT_CONFIGURED tanpa memanggil jaringan', async () => {
  loadService({ integration: '' });
  global.fetch = jest.fn();
  expect(Integration.isConfigured()).toBe(false);
  const err = await Integration.classContext(1).catch((e) => e);
  expect(err.code).toBe('NOT_CONFIGURED');
  expect(fetch).not.toHaveBeenCalled();
});

test('alamat WebSocket mengikuti alamat API', () => {
  expect(roomSocketUrl('K7QX2M', 'a b', 'https://kelompokFarizRiko.stei.site/api')).toBe('wss://kelompokFarizRiko.stei.site/ws/rooms/K7QX2M?token=a%20b');
  expect(roomSocketUrl('K7QX2M', 't', 'http://100.64.112.57:8080/api')).toBe('ws://100.64.112.57:8080/ws/rooms/K7QX2M?token=t');
});

test('Integration: Tanya PahamIn (sesi, checkpoint, riwayat)', async () => {
  fetch.mockReturnValue(json(201, { data: { id: 'abc123', status: 'locked' } }));
  await Integration.askStart('batik', 'Kenapa pakai malam?');
  expect(fetch.mock.calls[0][0]).toBe('https://contoh-int.test/api/pahamin/sessions');
  expect(fetch.mock.calls[0][1].method).toBe('POST');
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ topic: 'batik', question: 'Kenapa pakai malam?' });
  await Integration.askCheckpoint('abc123', 'ringkasan');
  expect(fetch.mock.calls[1][0]).toBe('https://contoh-int.test/api/pahamin/sessions/abc123/checkpoint');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ summary: 'ringkasan' });
  await Integration.askHistory();
  expect(fetch.mock.calls[2][0]).toBe('https://contoh-int.test/api/pahamin/sessions');
  await Integration.askDetail('abc123');
  expect(fetch.mock.calls[3][0]).toBe('https://contoh-int.test/api/pahamin/sessions/abc123');
});
