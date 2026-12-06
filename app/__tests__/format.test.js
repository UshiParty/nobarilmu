import { firstName, formatDuration, formatTime, greeting, initial, parseTime } from '../src/utils/format';

test('formatTime', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(75)).toBe('1:15');
  expect(formatTime(1566)).toBe('26:06');
  expect(formatTime(3725)).toBe('1:02:05');
});

test('parseTime menerima mm:ss, h:mm:ss, atau detik', () => {
  expect(parseTime('1:15')).toBe(75);
  expect(parseTime('75')).toBe(75);
  expect(parseTime('1:02:05')).toBe(3725);
  expect(parseTime('1:5')).toBeNull();
  expect(parseTime('abc')).toBeNull();
});

test('formatDuration, sapaan, nama', () => {
  expect(formatDuration(1500)).toBe('25 mnt');
  expect(formatDuration(30)).toBe('<1 mnt');
  expect(greeting(new Date(2026, 0, 1, 8))).toBe('Selamat pagi');
  expect(firstName('Riko Satriya')).toBe('Riko');
  expect(initial('riko')).toBe('R');
});
