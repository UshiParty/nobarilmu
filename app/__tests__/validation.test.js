import {
  normalizeRoomCode,
  validateAsk,
  validateSummary,
  validateConfirm,
  validateEmail,
  validateName,
  validateNote,
  validateObjectName,
  validateNewClass,
  validatePassword,
  validateQuiz,
  validateReason,
  validateRoomCode,
  validateYoutubeUrl,
  youtubeIdFromUrl,
} from '../src/utils/validation';

describe('form login & daftar', () => {
  test('email', () => {
    expect(validateEmail('')).toBe('Email wajib diisi.');
    expect(validateEmail('riko@')).toBe('Format email tidak valid.');
    expect(validateEmail(' riko@nobarilmu.test ')).toBeNull();
  });
  test('kata sandi 8–72 karakter', () => {
    expect(validatePassword('')).toBe('Kata sandi wajib diisi.');
    expect(validatePassword('1234567')).toBe('Kata sandi minimal 8 karakter.');
    expect(validatePassword('x'.repeat(73))).toBe('Kata sandi maksimal 72 karakter.');
    expect(validatePassword('12345678')).toBeNull();
  });
  test('nama & ulangi sandi', () => {
    expect(validateName('R')).toBe('Nama minimal 2 karakter.');
    expect(validateName('Riko')).toBeNull();
    expect(validateConfirm('abcdefgh', 'abcdefgx')).toBe('Kata sandi tidak sama.');
    expect(validateConfirm('abcdefgh', 'abcdefgh')).toBeNull();
  });
});

describe('sumbang video', () => {
  test.each([
    ['https://youtu.be/T7IlVves8D8', 'T7IlVves8D8'],
    ['https://www.youtube.com/watch?v=T7IlVves8D8&t=30s', 'T7IlVves8D8'],
    ['https://m.youtube.com/watch?feature=share&v=_p6hCA23nVw', '_p6hCA23nVw'],
    ['youtube.com/shorts/d6Z7Fxm4DvI', 'd6Z7Fxm4DvI'],
    ['https://vimeo.com/123', null],
    ['https://youtu.be/pendek', null],
  ])('youtubeIdFromUrl(%s) = %s', (url, id) => {
    expect(youtubeIdFromUrl(url)).toBe(id);
  });
  test('pesan error link & alasan', () => {
    expect(validateYoutubeUrl('')).toBe('Link YouTube wajib diisi.');
    expect(validateYoutubeUrl('bukan link')).toMatch(/tidak valid/);
    expect(validateReason('terlalu pendek')).toMatch(/minimal 20/);
    expect(validateReason('Penjelasannya runtut dan jelas sekali')).toBeNull();
  });
});

test('Catatan Detik 3–200 karakter', () => {
  expect(validateNote('ab')).toBe('Catatan minimal 3 karakter.');
  expect(validateNote('x'.repeat(201))).toBe('Catatan maksimal 200 karakter.');
  expect(validateNote('Bagus')).toBeNull();
});

test('nama benda untuk scan LensAjar 2–60 huruf', () => {
  expect(validateObjectName(' ')).toMatch(/minimal 2/);
  expect(validateObjectName('x'.repeat(61))).toMatch(/maksimal 60/);
  expect(validateObjectName('roda')).toBeNull();
});

test('kode ruang dinormalkan ke 6 huruf besar', () => {
  expect(normalizeRoomCode(' k7q-x2m ')).toBe('K7QX2M');
  expect(validateRoomCode('K7Q')).toBe('Kode ruang terdiri dari 6 huruf/angka.');
  expect(validateRoomCode('k7qx2m')).toBeNull();
});

describe('Kuis Live', () => {
  const ok = { question: 'Apa fungsi malam?', options: ['Perintang warna', 'Pewarna'], correctIndex: 0, atSecond: 30 };
  test('soal valid', () => {
    expect(validateQuiz(ok, 481)).toEqual({});
  });
  test('aturan sama dengan server', () => {
    expect(validateQuiz({ ...ok, options: ['Satu'] }, 481).options).toBe('Pilihan jawaban harus 2–4.');
    expect(validateQuiz({ ...ok, options: ['Sama', 'sama'] }, 481).options).toBe('Pilihan jawaban tidak boleh sama.');
    expect(validateQuiz({ ...ok, options: ['A', ''] }, 481).options).toBe('Semua pilihan jawaban wajib diisi.');
    expect(validateQuiz({ ...ok, correctIndex: null }, 481).correctIndex).toBe('Pilih kunci jawaban.');
    expect(validateQuiz({ ...ok, atSecond: 500 }, 481).atSecond).toMatch(/0 dan 481/);
    expect(validateQuiz({ ...ok, atSecond: null }, 481).atSecond).toBeDefined();
  });
  test('soal dari LensAjar (format sudah dipetakan) lolos validasi', () => {
    const fromLensAjar = { question: 'Rumus luas lingkaran…', options: ['pi x d', '2 pi r', 'pi x r^2', 'r x r'], correctIndex: 2, atSecond: 0 };
    expect(validateQuiz(fromLensAjar, 481)).toEqual({});
  });
});

test('form kelas baru kurator (aturan sama dengan server)', () => {
  const ok = { title: 'Mengenal Bunga', category: 'Sains', description: 'Bagian-bagian bunga.', tags: ['bunga'] };
  expect(validateNewClass(ok)).toEqual({});
  expect(validateNewClass({ ...ok, title: 'Bu' }).title).toMatch(/minimal 3/);
  expect(validateNewClass({ ...ok, category: null }).category).toBeDefined();
  expect(validateNewClass({ ...ok, tags: [] }).tags).toMatch(/1–6/);
  expect(validateNewClass({ ...ok, description: 'pendek' }).description).toMatch(/minimal 10/);
});

test('Tanya PahamIn: topik 2–80, pertanyaan 5–1000, ringkasan 30–2000', () => {
  expect(validateAsk({ topic: 'batik', question: 'Kenapa pakai malam?' })).toEqual({});
  expect(validateAsk({ topic: ' b ', question: 'Apa' })).toEqual({ topic: expect.any(String), question: expect.any(String) });
  expect(validateAsk({ topic: 'x'.repeat(81), question: 'y'.repeat(1001) })).toEqual({ topic: expect.any(String), question: expect.any(String) });
  expect(validateSummary('terlalu pendek')).toMatch(/minimal 30/);
  expect(validateSummary('Malam menutup kain supaya pewarna tidak masuk.')).toBeNull();
  expect(validateSummary('z'.repeat(2001))).toMatch(/maksimal/);
});
