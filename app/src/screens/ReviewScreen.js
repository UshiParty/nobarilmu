// Khusus kurator: tinjau video sumbangan. Server menolak pengguna biasa (403) dan
// melarang kurator meninjau sumbangannya sendiri.
// Usulan "topik baru" (mis. dari scan "bunga") belum punya kelas: kurator memilih kelas yang ada
// atau membuat kelas mini baru di sini sebelum menyetujui.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Chip from '../components/Chip';
import ScreenHeader from '../components/ScreenHeader';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import Thumbnail from '../components/Thumbnail';
import { Api } from '../services/ApiService';
import { colors, radius } from '../theme';
import { formatTime, parseTime } from '../utils/format';
import { validateNewClass } from '../utils/validation';

export default function ReviewScreen({ navigation }) {
  const [state, setState] = useState({ status: 'loading', items: [], error: null });
  const [classes, setClasses] = useState([]);
  const [interests, setInterests] = useState([]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: 'loading' }));
    try {
      const [pending, cls, ints] = await Promise.all([Api.pendingVideos(), Api.allClasses(), Api.interests()]);
      setClasses(cls.data);
      setInterests(ints.data);
      setState({ status: 'ready', items: pending.data, error: null });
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
          <ReviewCard
            key={v.id}
            video={v}
            classes={classes}
            interests={interests}
            onClassCreated={(c) => setClasses((list) => [...list, c])}
            onDone={() => setState((s) => ({ ...s, items: s.items.filter((x) => x.id !== v.id) }))}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const capitalize = (t) => String(t || '').replace(/\b\w/g, (c) => c.toUpperCase());

function ReviewCard({ video, classes, interests, onClassCreated, onDone }) {
  const needsDuration = !video.durationSec;
  const needsClass = !video.classId;
  const [duration, setDuration] = useState(needsDuration ? '' : formatTime(video.durationSec));
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [targetId, setTargetId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: video.proposedTopic ? `Mengenal ${capitalize(video.proposedTopic)}` : '',
    category: null,
    tags: video.proposedTopic || '',
    description: '',
  });
  const [formErrors, setFormErrors] = useState({});

  const createClass = async () => {
    const payload = {
      title: form.title.trim(),
      category: form.category,
      description: form.description.trim(),
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
    };
    const errs = validateNewClass(payload);
    setFormErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy('create');
    try {
      const { data } = await Api.createClass({ ...payload, wikiTitle: video.proposedTopic ? capitalize(video.proposedTopic) : undefined });
      onClassCreated(data);
      setTargetId(data.id);
      setCreating(false);
    } catch (err) {
      setFormErrors({ [err.details && err.details.field ? err.details.field : 'title']: err.message });
    } finally {
      setBusy(null);
    }
  };

  const decide = async (decision) => {
    const sec = parseTime(duration);
    if (decision === 'disetujui' && (!sec || sec < 1)) return setError('Isi durasi video (mm:ss) sebelum menyetujui.');
    if (decision === 'disetujui' && needsClass && !targetId) return setError('Pilih kelas tujuan, atau buat kelas baru dulu.');
    setError(null);
    setBusy(decision);
    try {
      await Api.reviewVideo(video.id, { decision, note: note.trim() || undefined, durationSec: sec || undefined, classId: needsClass ? targetId || undefined : undefined });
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
        {needsClass ? `Usulan topik baru: “${video.proposedTopic}”` : `Untuk kelas ${video.classTitle}`} · dari {video.submittedBy}
      </AppText>
      <AppText style={{ fontSize: 14, lineHeight: 20 }}>“{video.reason}”</AppText>
      <Button
        title="Tonton di YouTube"
        variant="text"
        onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${video.youtubeId}`).catch(() => Alert.alert('Gagal membuka YouTube'))}
        style={{ minHeight: 40, alignSelf: 'flex-start', paddingHorizontal: 0 }}
      />

      {needsClass ? (
        <View style={styles.target}>
          <AppText weight="bold" style={{ fontSize: 14 }}>
            Masukkan ke kelas
          </AppText>
          <View style={styles.wrap}>
            {classes.map((c) => (
              <Chip key={c.id} label={c.title} selected={targetId === c.id} onPress={() => setTargetId(c.id)} />
            ))}
            <Chip label="+ Kelas baru" selected={creating} onPress={() => setCreating((x) => !x)} />
          </View>
          {creating ? (
            <View style={{ gap: 10 }}>
              <TextField label="Judul kelas" value={form.title} onChangeText={(t) => setForm((f) => ({ ...f, title: t }))} autoCapitalize="words" maxLength={80} error={formErrors.title} />
              <AppText weight="semibold" style={{ fontSize: 14 }}>
                Kategori
              </AppText>
              <View style={styles.wrap}>
                {interests.map((i) => (
                  <Chip key={i} label={i} selected={form.category === i} onPress={() => setForm((f) => ({ ...f, category: i }))} />
                ))}
              </View>
              {formErrors.category ? <AppText style={styles.err}>{formErrors.category}</AppText> : null}
              <TextField label="Tag (pisahkan dengan koma)" value={form.tags} onChangeText={(t) => setForm((f) => ({ ...f, tags: t }))} error={formErrors.tags} />
              <TextField
                label="Bahas apa? (deskripsi singkat)"
                value={form.description}
                onChangeText={(t) => setForm((f) => ({ ...f, description: t }))}
                autoCapitalize="sentences"
                multiline
                maxLength={300}
                error={formErrors.description}
              />
              <Button title="Buat kelas" variant="outline" onPress={createClass} loading={busy === 'create'} />
            </View>
          ) : null}
        </View>
      ) : null}

      <TextField label="Durasi video (mm:ss)" value={duration} onChangeText={setDuration} keyboardType="numbers-and-punctuation" />
      <TextField label="Catatan untuk penyumbang (opsional)" value={note} onChangeText={setNote} autoCapitalize="sentences" maxLength={300} />
      {error ? <AppText style={styles.err}>{error}</AppText> : null}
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
  target: { gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  err: { color: colors.error, fontSize: 13, fontFamily: undefined },
});
