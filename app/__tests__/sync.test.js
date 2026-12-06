import { clockOffset, expectedPosition, needsSeek, notesCrossed } from '../src/utils/sync';

describe('sinkron pemutaran nobar', () => {
  test('posisi saat dijeda tidak bergerak', () => {
    expect(expectedPosition({ playback: 'paused', positionSec: 40, serverTime: 1000 }, 99999)).toBe(40);
  });
  test('posisi saat diputar maju sesuai waktu yang berlalu', () => {
    expect(expectedPosition({ playback: 'playing', positionSec: 40, serverTime: 10000 }, 15000)).toBe(45);
  });
  test('memperhitungkan selisih jam HP dan server', () => {
    // jam HP 2 detik lebih lambat dari server -> offset +2000 ms
    expect(expectedPosition({ playback: 'playing', positionSec: 0, serverTime: 10000 }, 8000, 2000)).toBe(0);
  });
  test('tidak melewati durasi video atau di bawah 0', () => {
    expect(expectedPosition({ playback: 'playing', positionSec: 470, serverTime: 0 }, 60000, 0, 481)).toBe(481);
    expect(expectedPosition({ playback: 'paused', positionSec: -5, serverTime: 0 })).toBe(0);
  });
  test('clockOffset dari ping/pong', () => {
    expect(clockOffset(1000, 5100, 1200)).toBe(4000);
  });
  test('hanya seek bila selisih > 1,5 detik', () => {
    expect(needsSeek(10, 11)).toBe(false);
    expect(needsSeek(10, 12)).toBe(true);
  });
});

describe('Catatan Detik muncul tepat saat detiknya diputar', () => {
  const notes = [{ second: 15 }, { second: 16 }, { second: 95 }];
  test('catatan di antara detik sebelumnya dan sekarang', () => {
    expect(notesCrossed(notes, 14.2, 15.3)).toEqual([{ second: 15 }]);
    expect(notesCrossed(notes, 15.3, 16.1)).toEqual([{ second: 16 }]);
  });
  test('lompat jauh / mundur tidak memunculkan banyak catatan', () => {
    expect(notesCrossed(notes, 0, 100)).toEqual([]);
    expect(notesCrossed(notes, 100, 10)).toEqual([]);
  });
});
