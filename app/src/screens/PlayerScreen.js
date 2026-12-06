// Tonton video kelas mini + Catatan Detik.
// - melanjutkan dari posisi terakhir; progres disimpan berkala (selesai bila >= 90%, aturan di server)
// - catatan komunitas muncul tepat saat detiknya diputar; ketuk catatan untuk lompat ke detik itu
// - tulis catatan di detik yang sedang diputar, suka, hapus catatan sendiri, kurator bisa menyembunyikan
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ScreenHeader from '../components/ScreenHeader';
import StateView from '../components/StateView';
import VideoPlayer from '../components/VideoPlayer';
import { useAuth } from '../context/AuthContext';
import { Api } from '../services/ApiService';
import { colors, fonts, radius } from '../theme';
import { formatDuration, formatTime } from '../utils/format';
import { notesCrossed } from '../utils/sync';
import { validateNote } from '../utils/validation';

const SAVE_EVERY_SEC = 10;

export default function PlayerScreen({ navigation, route }) {
  const { classId } = route.params;
  const { user } = useAuth();
  const [cls, setCls] = useState({ status: 'loading', data: null, error: null });
  const [videoId, setVideoId] = useState(route.params.videoId || null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [ended, setEnded] = useState(false);
  const [notes, setNotes] = useState({ status: 'loading', items: [], error: null });
  const [sort, setSort] = useState('time');
  const [popup, setPopup] = useState(null);
  const [draft, setDraft] = useState({ text: '', second: null, error: null, saving: false });

  const playerRef = useRef(null);
  const lastTick = useRef(0);
  const lastSaved = useRef(-1);
  const popupTimer = useRef(null);
  const nowRef = useRef(0);

  const loadClass = useCallback(async () => {
    setCls({ status: 'loading', data: null, error: null });
    try {
      const { data } = await Api.classDetail(classId);
      setCls({ status: 'ready', data, error: null });
      setVideoId((cur) => cur || data.nextVideoId);
    } catch (err) {
      setCls({ status: 'error', data: null, error: err.message });
    }
  }, [classId]);
  useEffect(() => {
    loadClass();
  }, [loadClass]);

  const video = cls.data && cls.data.videos.find((v) => v.id === videoId);
  const index = cls.data ? cls.data.videos.findIndex((v) => v.id === videoId) : -1;
  const nextVideo = cls.data && index >= 0 ? cls.data.videos[index + 1] : null;
  const startSec = video && video.progress && !video.progress.completed ? video.progress.lastSecond : 0;

  const loadNotes = useCallback(async () => {
    if (!videoId) return;
    try {
      const { data } = await Api.notes(videoId, sort);
      setNotes({ status: 'ready', items: data, error: null });
    } catch (err) {
      setNotes({ status: 'error', items: [], error: err.message });
    }
  }, [videoId, sort]);
  useEffect(() => {
    setNotes({ status: 'loading', items: [], error: null });
    loadNotes();
  }, [loadNotes]);

  // Ganti video: mulai dari posisi tersimpan.
  useEffect(() => {
    setEnded(false);
    setPlaying(false);
    lastSaved.current = -1;
    lastTick.current = startSec;
    nowRef.current = startSec;
    setNow(startSec);
    // startSec hanya dibaca saat video berganti
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const saveProgress = useCallback(
    (second) => {
      if (!videoId || second <= 0 || Math.abs(second - lastSaved.current) < 1) return;
      lastSaved.current = second;
      Api.saveProgress(videoId, second).catch(() => {
        // gagal simpan tidak boleh mengganggu tontonan; dicoba lagi di detik berikutnya
        lastSaved.current = -1;
      });
    },
    [videoId]
  );

  // Baca posisi pemutar tiap detik selama diputar.
  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(async () => {
      const cur = await playerRef.current?.getCurrentTime?.().catch(() => null);
      if (typeof cur !== 'number') return;
      const crossed = notesCrossed(notes.items, lastTick.current, cur);
      if (crossed.length) showPopup(crossed[crossed.length - 1]);
      lastTick.current = cur;
      nowRef.current = cur;
      setNow(cur);
      if (Math.abs(cur - lastSaved.current) >= SAVE_EVERY_SEC) saveProgress(cur);
    }, 1000);
    return () => clearInterval(t);
  }, [playing, notes.items, saveProgress]);

  // Simpan saat meninggalkan layar.
  useFocusEffect(
    useCallback(
      () => () => {
        saveProgress(nowRef.current);
      },
      [saveProgress]
    )
  );

  const showPopup = (note) => {
    setPopup(note);
    clearTimeout(popupTimer.current);
    popupTimer.current = setTimeout(() => setPopup(null), 5000);
  };
  useEffect(() => () => clearTimeout(popupTimer.current), []);

  const onChangeState = (state) => {
    if (state === 'playing') setPlaying(true);
    if (state === 'paused') {
      setPlaying(false);
      saveProgress(nowRef.current);
    }
    if (state === 'ended') {
      setPlaying(false);
      setEnded(true);
      if (video) saveProgress(video.durationSec);
    }
  };

  const seekTo = (sec) => {
    playerRef.current?.seekTo(sec, true);
    lastTick.current = sec;
    nowRef.current = sec;
    setNow(sec);
    setPlaying(true);
  };

  const goTo = (v) => {
    saveProgress(nowRef.current);
    setVideoId(v.id);
  };

  // ---- Catatan Detik ----
  const startDraft = () => setDraft((d) => (d.second === null ? { ...d, second: Math.floor(nowRef.current) } : d));

  const submitNote = async () => {
    const error = validateNote(draft.text);
    if (error) return setDraft((d) => ({ ...d, error }));
    const second = draft.second ?? Math.floor(nowRef.current);
    setDraft((d) => ({ ...d, saving: true, error: null }));
    try {
      const { data } = await Api.addNote(videoId, second, draft.text.trim());
      setNotes((n) => ({ ...n, items: [...n.items, data].sort((a, b) => (sort === 'top' ? b.likes - a.likes : a.second - b.second)) }));
      setDraft({ text: '', second: null, error: null, saving: false });
    } catch (err) {
      setDraft((d) => ({ ...d, saving: false, error: err.message }));
    }
  };

  const toggleLike = async (note) => {
    const flip = (n) => (n.id === note.id ? { ...n, likedByMe: !n.likedByMe, likes: n.likes + (n.likedByMe ? -1 : 1) } : n);
    setNotes((s) => ({ ...s, items: s.items.map(flip) })); // optimis
    try {
      const { data } = await Api.likeNote(note.id);
      setNotes((s) => ({ ...s, items: s.items.map((n) => (n.id === note.id ? { ...n, likedByMe: data.liked, likes: data.likes } : n)) }));
    } catch (err) {
      setNotes((s) => ({ ...s, items: s.items.map(flip) })); // batalkan
      Alert.alert('Gagal', err.message);
    }
  };

  const removeNote = (note) =>
    Alert.alert('Hapus catatan?', note.text, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.deleteNote(note.id);
            setNotes((s) => ({ ...s, items: s.items.filter((n) => n.id !== note.id) }));
          } catch (err) {
            Alert.alert('Gagal', err.message);
          }
        },
      },
    ]);

  const hideNote = (note) =>
    Alert.alert('Sembunyikan catatan?', 'Catatan tidak akan tampil untuk pengguna lain.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Sembunyikan',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.moderateNote(note.id, true);
            setNotes((s) => ({ ...s, items: s.items.filter((n) => n.id !== note.id) }));
          } catch (err) {
            Alert.alert('Gagal', err.message);
          }
        },
      },
    ]);

  if (cls.status !== 'ready') {
    return (
      <SafeAreaView style={styles.screen}>
        <ScreenHeader title="Tonton" onBack={() => navigation.goBack()} />
        <StateView kind={cls.status} message={cls.error} onRetry={loadClass} />
      </SafeAreaView>
    );
  }
  if (!video) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScreenHeader title={cls.data.title} onBack={() => navigation.goBack()} />
        <StateView kind="empty" icon="film" message="Belum ada video di kelas ini." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title={cls.data.title} onBack={() => navigation.goBack()} />
      <VideoPlayer key={video.id} ref={playerRef} youtubeId={video.youtubeId} play={playing} startSec={startSec} onChangeState={onChangeState} />

      {popup ? (
        <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" onPress={() => setPopup(null)} style={styles.popup}>
          <AppText weight="bold" style={{ color: colors.primaryDark, fontSize: 12 }}>
            Catatan Detik · {formatTime(popup.second)} · {popup.author.name}
          </AppText>
          <AppText style={{ fontSize: 14 }}>{popup.text}</AppText>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 4 }}>
            <AppText weight="extrabold" style={{ fontSize: 18 }}>
              {index + 1}. {video.title}
            </AppText>
            <AppText style={{ fontSize: 13, color: colors.muted }}>
              {formatTime(now)} / {formatTime(video.durationSec)}
              {video.progress && video.progress.completed ? ' · sudah selesai ditonton' : ''}
            </AppText>
          </View>

          {ended && nextVideo ? <Button title={`Lanjut: ${nextVideo.title}`} onPress={() => goTo(nextVideo)} /> : null}
          {ended && !nextVideo ? (
            <View style={styles.done}>
              <Feather name="award" size={20} color={colors.successText} />
              <AppText weight="semibold" style={{ color: colors.successText, flex: 1 }}>
                Kamu sudah sampai di video terakhir kelas ini.
              </AppText>
            </View>
          ) : null}

          {/* Tulis Catatan Detik */}
          <View style={{ gap: 8 }}>
            <AppText weight="extrabold" style={{ fontSize: 16 }}>
              Catatan Detik
            </AppText>
            <View style={[styles.composer, !!draft.error && { borderColor: colors.error }]}>
              <View style={styles.timeTag}>
                <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark }}>
                  {formatTime(draft.second ?? now)}
                </AppText>
              </View>
              <TextInput
                accessibilityLabel="Tulis catatan di detik ini"
                placeholder="Tulis catatan di detik ini…"
                placeholderTextColor="#8A90A0"
                value={draft.text}
                onFocus={startDraft}
                onChangeText={(text) => setDraft((d) => ({ ...d, text, error: null }))}
                maxLength={200}
                multiline
                style={styles.composerInput}
              />
            </View>
            {draft.error ? (
              <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }} accessibilityLiveRegion="polite">
                {draft.error}
              </AppText>
            ) : null}
            {draft.text || draft.second !== null ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Batal" variant="outline" onPress={() => setDraft({ text: '', second: null, error: null, saving: false })} style={{ flex: 1, minHeight: 44 }} />
                <Button title="Kirim" onPress={submitNote} loading={draft.saving} style={{ flex: 1, minHeight: 44 }} />
              </View>
            ) : null}
          </View>

          {/* Daftar catatan */}
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {[
                ['time', 'Urut detik'],
                ['top', 'Paling disukai'],
              ].map(([key, label]) => (
                <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: sort === key }} onPress={() => setSort(key)} hitSlop={6}>
                  <AppText weight={sort === key ? 'bold' : 'medium'} style={{ color: sort === key ? colors.primary : colors.muted, fontSize: 14 }}>
                    {label}
                  </AppText>
                </Pressable>
              ))}
            </View>
            {notes.status === 'loading' ? <StateView kind="loading" compact /> : null}
            {notes.status === 'error' ? <StateView kind="error" message={notes.error} onRetry={loadNotes} compact /> : null}
            {notes.status === 'ready' && notes.items.length === 0 ? (
              <StateView kind="empty" icon="message-square" message="Belum ada catatan. Jadi yang pertama menulis!" compact />
            ) : null}
            {notes.items.map((n) => (
              <View key={n.id} style={styles.note}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Lompat ke ${formatTime(n.second)}`} onPress={() => seekTo(n.second)} style={styles.timeTag}>
                  <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark }}>
                    {formatTime(n.second)}
                  </AppText>
                </Pressable>
                <View style={{ flex: 1, gap: 4 }}>
                  <AppText style={{ fontSize: 14, lineHeight: 20 }}>{n.text}</AppText>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <AppText style={{ fontSize: 12, color: colors.muted, flexShrink: 1 }} numberOfLines={1}>
                      {n.author.name}
                    </AppText>
                    <Pressable accessibilityRole="button" accessibilityLabel={n.likedByMe ? 'Batal suka' : 'Suka'} onPress={() => toggleLike(n)} hitSlop={8} style={styles.action}>
                      <Feather name="thumbs-up" size={14} color={n.likedByMe ? colors.primary : colors.muted} />
                      <AppText weight="semibold" style={{ fontSize: 12, color: n.likedByMe ? colors.primary : colors.muted }}>
                        {n.likes}
                      </AppText>
                    </Pressable>
                    {n.author.id === user.id || user.role === 'kurator' ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Hapus catatan" onPress={() => removeNote(n)} hitSlop={8}>
                        <Feather name="trash-2" size={14} color={colors.muted} />
                      </Pressable>
                    ) : null}
                    {user.role === 'kurator' && n.author.id !== user.id ? (
                      <Pressable accessibilityRole="button" accessibilityLabel="Sembunyikan catatan" onPress={() => hideNote(n)} hitSlop={8}>
                        <Feather name="eye-off" size={14} color={colors.muted} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            ))}
          </View>

          {/* Isi kelas */}
          <View style={{ gap: 4 }}>
            <AppText weight="extrabold" style={{ fontSize: 16, marginBottom: 4 }}>
              Isi kelas
            </AppText>
            {cls.data.videos.map((v, i) => (
              <Pressable
                key={v.id}
                accessibilityRole="button"
                accessibilityState={{ selected: v.id === video.id }}
                onPress={() => goTo(v)}
                style={[styles.row, v.id === video.id && { backgroundColor: colors.primaryTint }]}
              >
                <Feather name={v.id === video.id ? 'play' : v.progress && v.progress.completed ? 'check' : 'circle'} size={16} color={v.id === video.id ? colors.primary : colors.muted} />
                <AppText weight={v.id === video.id ? 'bold' : 'medium'} style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>
                  {i + 1}. {v.title}
                </AppText>
                <AppText style={{ fontSize: 12, color: colors.muted }}>{formatDuration(v.durationSec)}</AppText>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { padding: 16, gap: 18, paddingBottom: 40 },
  popup: { marginHorizontal: 12, marginTop: 8, padding: 12, borderRadius: radius.md, backgroundColor: colors.primaryTint, borderLeftWidth: 4, borderLeftColor: colors.primary, gap: 2 },
  done: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.successBg },
  composer: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, padding: 10 },
  composerInput: { flex: 1, minHeight: 40, maxHeight: 100, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, paddingTop: 6 },
  timeTag: { minWidth: 52, height: 28, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: 10 },
});
