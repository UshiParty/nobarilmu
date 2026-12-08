// Tonton video YouTube yang BELUM dikurasi (dari "Video terkait"). Tidak ada progres / Catatan Detik
// karena video belum menjadi bagian kelas mini; pengguna bisa mengusulkannya ke kurator.
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import Button from '../components/Button';
import { proposeVideo } from '../components/RelatedVideos';
import ScreenHeader from '../components/ScreenHeader';
import VideoPlayer from '../components/VideoPlayer';
import { colors, radius } from '../theme';
import { formatTime } from '../utils/format';

export default function WatchYoutubeScreen({ navigation, route }) {
  const { video, topic } = route.params;
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Video terkait" onBack={() => navigation.goBack()} />
      <VideoPlayer youtubeId={video.youtubeId} play={false} />
      <ScrollView contentContainerStyle={styles.body}>
        <AppText weight="extrabold" style={{ fontSize: 18 }}>
          {video.title}
        </AppText>
        <AppText style={{ fontSize: 13, color: colors.muted }}>
          {video.channel} · {formatTime(video.durationSec)} · topik “{topic}”
        </AppText>
        <View style={styles.warn}>
          <AppText style={{ fontSize: 13, color: colors.warnText, lineHeight: 19 }}>
            Video ini hasil pencarian YouTube dan belum dikurasi tim NobarIlmu. Kalau isinya bagus dan sesuai, usulkan ke kurator supaya masuk kelas mini.
          </AppText>
        </View>
        <Button title="Usulkan ke kurator" onPress={() => proposeVideo(navigation, video, topic)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { padding: 16, gap: 12 },
  warn: { padding: 12, borderRadius: radius.md, backgroundColor: colors.warnBg },
});
