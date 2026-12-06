// Pemutar YouTube resmi (embed) dalam rasio 16:9. Video TIDAK lewat STB: HP memutar langsung dari YouTube.
// Kalau video tidak bisa diputar (embed dimatikan / dihapus), tampil pesan + tombol buka di YouTube.
import React, { forwardRef, useState } from 'react';
import { Linking, StyleSheet, useWindowDimensions, View } from 'react-native';
import YoutubePlayer from 'react-native-youtube-iframe';
import { Feather } from '@expo/vector-icons';
import AppText from './AppText';
import Button from './Button';
import { colors } from '../theme';

const ERRORS = {
  embed_not_allowed: 'Pemilik video tidak mengizinkan video ini diputar di aplikasi lain.',
  video_not_found: 'Video tidak ditemukan atau sudah dihapus dari YouTube.',
  HTML5_error: 'Pemutar gagal memuat video.',
  invalid_parameter: 'ID video tidak valid.',
};

/**
 * controls=false dipakai di ruang nobar: hanya pemegang remote yang mengendalikan lewat tombol aplikasi,
 * dan lapisan transparan mencegah peserta menekan pemutar langsung.
 */
const VideoPlayer = forwardRef(function VideoPlayer(
  { youtubeId, play, startSec = 0, controls = true, onChangeState, onReady },
  ref
) {
  const { width } = useWindowDimensions();
  const height = Math.round((width * 9) / 16);
  const [error, setError] = useState(null);

  if (error) {
    return (
      <View style={[styles.error, { height }]}>
        <Feather name="alert-triangle" size={28} color={colors.white} />
        <AppText style={{ color: colors.white, textAlign: 'center' }}>{ERRORS[error] || 'Video tidak bisa diputar.'}</AppText>
        <Button
          title="Buka di YouTube"
          variant="outline"
          style={{ minHeight: 40 }}
          onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${youtubeId}&t=${Math.floor(startSec)}s`)}
        />
      </View>
    );
  }

  return (
    <View style={{ height, backgroundColor: '#000' }}>
      <YoutubePlayer
        ref={ref}
        height={height}
        width={width}
        videoId={youtubeId}
        play={play}
        onChangeState={onChangeState}
        onReady={onReady}
        onError={(e) => setError(e)}
        initialPlayerParams={{ start: Math.floor(startSec), controls, rel: false, preventFullScreen: !controls }}
        webViewProps={{ allowsInlineMediaPlayback: true, mediaPlaybackRequiresUserAction: false }}
      />
      {!controls ? <View style={StyleSheet.absoluteFill} accessibilityLabel="Video dikendalikan pemegang remote" /> : null}
    </View>
  );
});

export default VideoPlayer;

const styles = StyleSheet.create({
  error: { backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
});
