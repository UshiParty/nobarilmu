// Khusus kurator: tinjau video sumbangan. Server menolak pengguna biasa (403) dan
// melarang kurator meninjau sumbangannya sendiri.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ScreenHeader from '../components/ScreenHeader';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import Thumbnail from '../components/Thumbnail';
import { Api } from '../services/ApiService';
import { colors, radius } from '../theme';
import { formatTime, parseTime } from '../utils/format';

export default function ReviewScreen({ navigation }) {
  const [state, setState] = useState({ status: 'loading', items: [], error: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const { data } = await Api.pendingVideos();
      setState({ status: 'ready', items: data, error: null });
    } catch (err) {
      setState({ status: 'error', items: [], error: err.message });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Antrean tinjauan" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {state.status === 'loading' ? <StateView kind="loading" /> : null}
        {state.status === 'error' ? <StateView kind="error" message={state.error} onRetry={load} /> : null}
        {state.status === 'ready' && state.items.length === 0 ? <StateView kind="empty" icon="check-circle" message="Tidak ada sumbangan yang menunggu." /> : null}
        {state.items.map((v) => (
          <ReviewCard key={v.id} video={v} onDone={() => setState((s) => ({ ...s, items: s.items.filter((x) => x.id !== v.id) }))} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function ReviewCard({ video, onDone }) {
  const needsDuration = !video.durationSec;
  const [duration, setDuration] = useState(needsDuration ? '' : formatTime(video.durationSec));
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const decide = async (decision) => {
    const sec = parseTime(duration);
    if (decision === 'disetujui' && (!sec || sec < 1)) return setError('Isi durasi video (mm:ss) sebelum menyetujui.');
    setError(null);
    setBusy(decision);
    try {
      await Api.reviewVideo(video.id, { decision, note: note.trim() || undefined, durationSec: sec || undefined });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.card}>
      <Thumbnail uri={video.thumbnailUrl} style={styles.thumb} />
      <AppText weight="bold">{video.title}</AppText>
      <AppText style={{ fontSize: 13, color: colors.muted }}>
        Untuk kelas {video.classTitle} · dari {video.submittedBy}
      </AppText>
      <AppText style={{ fontSize: 14, lineHeight: 20 }}>“{video.reason}”</AppText>
      <Button title="Tonton di YouTube" variant="text" onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${video.youtubeId}`).catch(() => Alert.alert('Gagal membuka YouTube'))} style={{ minHeight: 40, alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      <TextField label="Durasi video (mm:ss)" value={duration} onChangeText={setDuration} keyboardType="numbers-and-punctuation" />
      <TextField label="Catatan untuk penyumbang (opsional)" value={note} onChangeText={setNote} autoCapitalize="sentences" maxLength={300} />
      {error ? (
        <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
          {error}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Tolak" variant="outline" onPress={() => decide('ditolak')} loading={busy === 'ditolak'} disabled={!!busy} style={{ flex: 1 }} />
        <Button title="Setujui" onPress={() => decide('disetujui')} loading={busy === 'disetujui'} disabled={!!busy} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  card: { gap: 10, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  thumb: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md },
});
