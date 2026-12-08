// Kartu video gaya YouTube: sampul 16:9, label durasi di pojok, garis progres merah bila sudah ditonton
// sebagian, tanda centang bila selesai, lalu judul 2 baris dan keterangan kecil.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import AppText from './AppText';
import Thumbnail from './Thumbnail';
import { colors, radius } from '../theme';
import { formatTime } from '../utils/format';

export default function VideoThumb({ video, subtitle, onPress, width = 240 }) {
  const p = video.progress;
  const done = p && p.completed;
  const percent = p && !done ? p.percent : 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${video.title}, ${formatTime(video.durationSec)}${done ? ', sudah ditonton' : ''}`}
      onPress={onPress}
      style={({ pressed }) => [{ width, gap: 6 }, pressed && { opacity: 0.8 }]}
    >
      <View>
        <Thumbnail uri={video.thumbnailUrl} style={[styles.thumb, { width, height: Math.round((width * 9) / 16) }]} />
        <View style={styles.duration}>
          <AppText weight="bold" style={{ color: colors.white, fontSize: 11 }}>
            {formatTime(video.durationSec)}
          </AppText>
        </View>
        {done ? (
          <View style={styles.done}>
            <Feather name="check" size={12} color={colors.white} />
            <AppText weight="bold" style={{ color: colors.white, fontSize: 11 }}>
              Selesai
            </AppText>
          </View>
        ) : null}
        {percent > 0 ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${percent}%` }]} />
          </View>
        ) : null}
      </View>
      <AppText weight="semibold" numberOfLines={2} style={{ fontSize: 14, lineHeight: 19 }}>
        {video.title}
      </AppText>
      {subtitle ? (
        <AppText numberOfLines={1} style={{ fontSize: 12, color: colors.muted }}>
          {subtitle}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: radius.md },
  duration: { position: 'absolute', right: 6, bottom: 8, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.8)' },
  done: { position: 'absolute', left: 6, top: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(22,101,52,0.9)' },
  track: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: 'rgba(255,255,255,0.45)', borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: '#E11D2E' },
});
