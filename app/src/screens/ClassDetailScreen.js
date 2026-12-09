import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import SourceBadge from '../components/SourceBadge';
import StateView from '../components/StateView';
import Thumbnail from '../components/Thumbnail';
import { Api, Integration } from '../services/ApiService';
import { colors, radius } from '../theme';
import { formatDuration } from '../utils/format';
import { createRoomForClass } from '../utils/rooms';

export default function ClassDetailScreen({ navigation, route }) {
  const { id } = route.params;
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  // Ringkasan Wikipedia + "Coba di sekitarmu" (LensAjar, kelompok Dita) + "Uji pahammu" (PahamIn,
  // kelompok Nadine), lewat layanan integrasi. Opsional.
  const [context, setContext] = useState(null);
  const [nearby, setNearby] = useState(null); // 'loading' | data | { error }
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    // Data lama tetap tampil saat memuat ulang (kembali dari layar Tonton) supaya tidak berkedip.
    setState((s) => (s.data ? s : { status: 'loading', data: null, error: null }));
    try {
      const { data } = await Api.classDetail(id);
      setState({ status: 'ready', data, error: null });
    } catch (err) {
      setState({ status: 'error', data: null, error: err.status === 404 ? 'Kelas mini ini tidak ditemukan.' : err.message });
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!Integration.isConfigured()) return undefined;
    let cancelled = false;
    Integration.classContext(id)
      .then(({ data }) => !cancelled && setContext(data))
      .catch((err) => !cancelled && setContext({ error: err.message }));
    // LensAjar bisa lambat: dimuat terpisah supaya bagian lain tidak ikut menunggu.
    setNearby('loading');
    Integration.classNearby(id)
      .then(({ data }) => !cancelled && setNearby(data))
      .catch((err) => !cancelled && setNearby({ error: err.message }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const watch = (videoId) => navigation.navigate('Player', { classId: id, videoId });

  const startNobar = () =>
    Alert.alert('Nobar kelas ini', 'Siapa yang boleh bergabung?', [
      { text: 'Batal', style: 'cancel' },
      { text: 'Privat (pakai kode)', onPress: () => create('privat') },
      { text: 'Publik', onPress: () => create('publik') },
    ]);

  const create = async (visibility) => {
    setCreating(true);
    try {
      const room = await createRoomForClass(id, visibility);
      navigation.navigate('Room', { code: room.code });
    } catch (err) {
      Alert.alert('Gagal membuat ruang', err.message);
    } finally {
      setCreating(false);
    }
  };

  const c = state.data;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View>
          <Thumbnail uri={c && c.thumbnailUrl} style={styles.cover} />
          <SafeAreaView edges={['top']} style={styles.overlay} pointerEvents="box-none">
            <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={() => navigation.goBack()} style={styles.roundBtn}>
              <Feather name="arrow-left" size={22} color={colors.white} />
            </Pressable>
          </SafeAreaView>
        </View>

        {state.status === 'loading' ? <StateView kind="loading" /> : null}
        {state.status === 'error' ? <StateView kind="error" message={state.error} onRetry={load} /> : null}

        {c ? (
          <View style={styles.body}>
            <View style={{ gap: 6 }}>
              <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark, letterSpacing: 0.5 }}>
                {c.category.toUpperCase()} · KELAS MINI
              </AppText>
              <AppText weight="extrabold" style={{ fontSize: 24, letterSpacing: -0.2 }}>
                {c.title}
              </AppText>
              <AppText style={{ fontSize: 14, color: colors.muted }}>
                {c.videoCount} video · {formatDuration(c.totalDurationSec)} · dikurasi Tim NobarIlmu
              </AppText>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Tonton sekarang" onPress={() => watch(c.nextVideoId)} disabled={!c.nextVideoId} style={{ flex: 1 }} />
              <Button title="Nobar kelas ini" variant="outline" onPress={startNobar} loading={creating} disabled={!c.nextVideoId} style={{ flex: 1 }} />
            </View>

            {c.description ? <AppText style={{ fontSize: 14, lineHeight: 22, color: '#3A3F4B' }}>{c.description}</AppText> : null}

            <ContextCards
              context={context}
              nearby={nearby}
              onAsk={(faqTopic) => navigation.navigate('AskPahamIn', { topic: faqTopic || c.title.toLowerCase(), context: `kelas ${c.title}` })}
            />

            <View style={{ gap: 4 }}>
              <AppText weight="extrabold" style={{ fontSize: 16, marginBottom: 4 }}>
                Isi kelas
              </AppText>
              {c.videos.length === 0 ? <AppText style={{ color: colors.muted }}>Belum ada video di kelas ini.</AppText> : null}
              {c.videos.map((v, i) => (
                <VideoRow key={v.id} index={i + 1} video={v} onPress={() => watch(v.id)} />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Bagian dari layanan lain. Kalau layanan integrasi mati, cukup tampilkan pesan singkat. */
function ContextCards({ context, nearby: nearbyState, onAsk }) {
  if (!context && !nearbyState) return null;
  const { topic, faq } = context && !context.error ? context : {};
  const nearby = nearbyState && nearbyState !== 'loading' && !nearbyState.error ? nearbyState : null;
  return (
    <>
      {context && context.error ? (
        <AppText style={{ fontSize: 13, color: colors.muted }}>Info tambahan belum bisa dimuat: {context.error}</AppText>
      ) : null}
      {!context ? <StateView kind="loading" message="Memuat info topik…" compact /> : null}
      {topic ? (
        <View style={styles.box}>
          <AppText weight="extrabold" style={{ fontSize: 16 }}>
            Tentang topik{topic.title ? `: ${topic.title}` : ''}
          </AppText>
          <SourceBadge source={topic.source} mode={topic.mode} status={topic.status} />
          {topic.status === 'unavailable' ? (
            <AppText style={{ fontSize: 13, color: colors.muted }}>{topic.message}</AppText>
          ) : (
            <>
              <AppText style={{ fontSize: 14, lineHeight: 21, color: '#3A3F4B' }}>{topic.extract}</AppText>
              {topic.url ? (
                <Pressable accessibilityRole="link" onPress={() => Linking.openURL(topic.url)} hitSlop={6}>
                  <AppText weight="bold" style={{ color: colors.primary, fontSize: 14 }}>
                    Baca di Wikipedia
                  </AppText>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      ) : null}
      {nearbyState === 'loading' ? (
        <View style={styles.box}>
          <AppText weight="extrabold" style={{ fontSize: 16 }}>
            Coba di sekitarmu
          </AppText>
          <StateView kind="loading" message="LensAjar sedang menyiapkan aktivitas… (bisa sampai 20 detik)" compact />
        </View>
      ) : null}
      {nearbyState && nearbyState.error ? (
        <View style={styles.box}>
          <AppText weight="extrabold" style={{ fontSize: 16 }}>
            Coba di sekitarmu
          </AppText>
          <AppText style={{ fontSize: 13, color: colors.muted }}>{nearbyState.error}</AppText>
        </View>
      ) : null}
      {nearby ? (
        <View style={styles.box}>
          <AppText weight="extrabold" style={{ fontSize: 16 }}>
            Coba di sekitarmu
          </AppText>
          <SourceBadge source={nearby.source} mode={nearby.mode} status={nearby.status} />
          {nearby.status === 'unavailable' ? <AppText style={{ fontSize: 13, color: colors.muted }}>{nearby.message}</AppText> : null}
          {nearby.status !== 'unavailable' && !nearby.topic ? (
            <AppText style={{ fontSize: 13, color: colors.muted }}>LensAjar belum punya aktivitas untuk topik kelas ini.</AppText>
          ) : null}
          {nearby.topic ? (
            <>
              <AppText weight="bold" style={{ fontSize: 14 }}>
                {nearby.topic.title}
              </AppText>
              <AppText style={{ fontSize: 12, color: colors.primaryDark }}>
                {[nearby.topic.subject, nearby.topic.level].filter(Boolean).join(' · ')}
                {nearby.topic.aiGenerated ? ' · dibuat AI LensAjar' : ''}
              </AppText>
              {nearby.activity ? (
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Feather name="search" size={16} color={colors.primary} style={{ marginTop: 3 }} />
                  <AppText style={{ flex: 1, fontSize: 14, lineHeight: 21 }}>{nearby.activity}</AppText>
                </View>
              ) : null}
              {nearby.keyPoints.map((k) => (
                <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
                  <AppText style={{ color: colors.primary }}>•</AppText>
                  <AppText style={{ flex: 1, fontSize: 13, color: '#3A3F4B' }}>{k}</AppText>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
      {faq ? <FaqCard faq={faq} onAsk={() => onAsk(faq.topic)} /> : null}
    </>
  );
}

/** Tanya-jawab konsep dari PahamIn: jawaban baru muncul setelah diketuk (pikirkan dulu, baru lihat). */
function FaqCard({ faq, onAsk }) {
  const [open, setOpen] = useState({});
  return (
    <View style={styles.box}>
      <AppText weight="extrabold" style={{ fontSize: 16 }}>
        Uji pahammu{faq.topic ? `: ${faq.topic}` : ''}
      </AppText>
      <SourceBadge source={faq.source} mode={faq.mode} status={faq.status} />
      {faq.status === 'unavailable' ? (
        <AppText style={{ fontSize: 13, color: colors.muted }}>{faq.message}</AppText>
      ) : faq.status === 'empty' ? (
        <AppText style={{ fontSize: 13, color: colors.muted }}>
          Belum ada tanya-jawab di PahamIn untuk topik ini. Jadilah yang pertama: tanyakan sesuatu lewat Tanya PahamIn, nanti tanya-jawabnya muncul di sini.
        </AppText>
      ) : (
        <AppText style={{ fontSize: 13, color: colors.muted }}>Jawab dulu dalam hati, lalu ketuk untuk melihat jawabannya.</AppText>
      )}
      {faq.items.map((q, i) => (
        <Pressable
          key={q.question}
          accessibilityRole="button"
          accessibilityState={{ expanded: !!open[i] }}
          onPress={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
          style={styles.faq}
        >
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <AppText weight="bold" style={{ flex: 1, fontSize: 14 }}>
              {q.question}
            </AppText>
            <Feather name={open[i] ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
          </View>
          {open[i] ? <AppText style={{ fontSize: 14, lineHeight: 21, color: '#3A3F4B' }}>{q.answer}</AppText> : null}
        </Pressable>
      ))}
      {faq.status !== 'unavailable' ? (
        <Button title="Tanya PahamIn" variant="outline" onPress={onAsk} />
      ) : null}
    </View>
  );
}

function VideoRow({ index, video, onPress }) {
  const p = video.progress;
  const done = p && p.completed;
  const started = p && !done && p.percent > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${index}. ${video.title}${done ? ', selesai' : ''}`}
      onPress={onPress}
      style={styles.videoRow}
    >
      <View style={[styles.badge, done ? { backgroundColor: colors.successBg } : { backgroundColor: started ? colors.primaryTint : colors.surface }]}>
        {done ? (
          <Feather name="check" size={16} color={colors.successText} />
        ) : (
          <AppText weight="extrabold" style={{ fontSize: 14, color: started ? colors.primary : colors.muted }}>
            {index}
          </AppText>
        )}
      </View>
      <View style={{ flex: 1, gap: 6 }}>
        <AppText weight="semibold" numberOfLines={2}>
          {index}. {video.title}
        </AppText>
        {started ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${p.percent}%` }]} />
          </View>
        ) : (
          <AppText style={{ fontSize: 13, color: colors.muted }}>
            {formatDuration(video.durationSec)}
            {done ? ' · selesai' : ''}
          </AppText>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  cover: { height: 220, width: '100%' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 12 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  body: { padding: 20, gap: 18 },
  box: { gap: 8, padding: 14, borderRadius: radius.md, backgroundColor: colors.surface },
  faq: { gap: 6, padding: 12, borderRadius: radius.sm, backgroundColor: colors.white },
  videoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 4 },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 4, backgroundColor: colors.primary },
});
