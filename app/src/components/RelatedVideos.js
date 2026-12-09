// "Video YouTube terkait (belum dikurasi)": muncul bila sebuah topik belum punya kelas mini.
// Pengguna bisa menonton langsung, lalu mengusulkannya ke kurator (alur Sumbang). Video tidak
// pernah otomatis masuk kelas: kurator tetap yang memutuskan (aturan subdomain Kurasi Kelas Mini).
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import AppText from './AppText';
import SourceBadge from './SourceBadge';
import StateView from './StateView';
import Thumbnail from './Thumbnail';
import { Integration } from '../services/ApiService';
import { colors, radius } from '../theme';
import { formatTime } from '../utils/format';

export default function RelatedVideos({ query, topic, navigation }) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  useEffect(() => {
    if (!Integration.isConfigured() || !query || query.trim().length < 2) {
      setState({ status: 'off', data: null, error: null });
      return undefined;
    }
    let cancelled = false;
    setState({ status: 'loading', data: null, error: null });
    Integration.youtubeRelated(query.trim(), topic)
      .then(({ data }) => !cancelled && setState({ status: 'ready', data, error: null }))
      .catch((err) => !cancelled && setState({ status: 'error', data: null, error: err.message }));
    return () => {
      cancelled = true;
    };
  }, [query, topic]);

  if (state.status === 'off') return null;
  const d = state.data;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 4 }}>
        <AppText weight="extrabold" style={{ fontSize: 16 }}>
          Video materi belajar “{query}”
        </AppText>
        {topic ? <AppText style={{ fontSize: 12, color: colors.muted }}>Dicari dari topik: {topic}</AppText> : null}
        <View style={styles.warn}>
          <AppText weight="semibold" style={{ fontSize: 12, color: colors.warnText }}>
            Belum dikurasi. Kalau videonya bagus, usulkan ke kurator supaya jadi kelas mini.
          </AppText>
        </View>
      </View>
      {state.status === 'loading' ? <StateView kind="loading" message="Mencari di YouTube…" compact /> : null}
      {state.status === 'error' ? <StateView kind="error" message={state.error} compact /> : null}
      {d ? <SourceBadge source={d.source} mode={d.mode} status={d.status} /> : null}
      {d && d.status === 'unavailable' ? <AppText style={{ color: colors.muted, fontSize: 13 }}>{d.message}</AppText> : null}
      {d && d.status === 'empty' ? <AppText style={{ color: colors.muted, fontSize: 13 }}>Tidak ada video materi belajar yang cocok (kategori Pendidikan, berbahasa Indonesia, 1–20 menit).</AppText> : null}
      {d
        ? d.videos.map((v) => (
            <View key={v.youtubeId} style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Tonton ${v.title}`} onPress={() => navigation.navigate('WatchYoutube', { video: v, topic: query })}>
                <Thumbnail uri={v.thumbnailUrl} style={styles.thumb} />
                <View style={styles.duration}>
                  <AppText weight="bold" style={{ color: colors.white, fontSize: 10 }}>
                    {formatTime(v.durationSec)}
                  </AppText>
                </View>
              </Pressable>
              <View style={{ flex: 1, gap: 4 }}>
                <AppText weight="semibold" numberOfLines={2} style={{ fontSize: 14 }}>
                  {v.title}
                </AppText>
                <AppText numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>
                  {v.channel}
                </AppText>
                <View style={{ flexDirection: 'row', gap: 16 }}>
                  <Pressable accessibilityRole="button" onPress={() => navigation.navigate('WatchYoutube', { video: v, topic: query })} hitSlop={6}>
                    <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
                      Tonton
                    </AppText>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => proposeVideo(navigation, v, query)} hitSlop={6}>
                    <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
                      Usulkan ke kurator
                    </AppText>
                  </Pressable>
                </View>
              </View>
            </View>
          ))
        : null}
    </View>
  );
}

/** Buka tab Sumbang dengan link & topik usulan sudah terisi. */
export function proposeVideo(navigation, video, topic) {
  navigation.navigate('Tabs', { screen: 'Sumbang', params: { youtubeUrl: video.url, proposedTopic: topic, prefillAt: Date.now() } });
}

const styles = StyleSheet.create({
  warn: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: colors.warnBg },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  thumb: { width: 140, height: 79, borderRadius: radius.sm },
  duration: { position: 'absolute', right: 4, bottom: 4, paddingHorizontal: 4, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.8)' },
});
