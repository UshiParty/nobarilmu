import { Api } from '../services/ApiService';

/** Buat ruang nobar untuk kelas mini: mulai dari video yang belum selesai ditonton. */
export async function createRoomForClass(classId, visibility = 'publik') {
  const { data: cls } = await Api.classDetail(classId);
  if (!cls.nextVideoId) throw new Error('Kelas ini belum punya video.');
  const { data: room } = await Api.createRoom({ videoId: cls.nextVideoId, classId: cls.id, visibility });
  return room;
}
