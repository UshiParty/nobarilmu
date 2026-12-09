// Scan benda di sekitar (integrasi LensAjar, kelompok Dita).
// Foto benda atau ketik namanya -> LensAjar mengenali benda & memberi topik belajar
// -> NobarIlmu menampilkan kelas mini yang cocok untuk ditonton atau di-nobar-kan.
import React, { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ClassCard from '../components/ClassCard';
import RelatedVideos from '../components/RelatedVideos';
import ScreenHeader from '../components/ScreenHeader';
import SourceBadge from '../components/SourceBadge';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import { Integration } from '../services/ApiService';
import { colors, radius } from '../theme';
import { validateObjectName } from '../utils/validation';

const EXAMPLES = ['roda', 'canting', 'selokan', 'minyak goreng'];

/** Perkecil foto ke lebar 768 px (saran LensAjar) supaya kecil dan cepat dikirim. */
async function prepareImage(uri) {
  const ctx = ImageManipulator.manipulate(uri).resize({ width: 768 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
  return { base64: out.base64, uri: out.uri };
}

export default function ScanScreen({ navigation }) {
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [state, setState] = useState({ status: 'idle', data: null, error: null });
  const [open, setOpen] = useState(null); // { id, status, data, error } materi topik yang dibuka

  if (!Integration.isConfigured()) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScreenHeader title="Scan benda" onBack={() => navigation.goBack()} />
        <StateView kind="empty" icon="camera-off" message="Layanan integrasi belum diatur (EXPO_PUBLIC_INTEGRATION_URL), jadi scan benda dari LensAjar belum bisa dipakai." />
      </SafeAreaView>
    );
  }

  const run = async (input) => {
    setState({ status: 'loading', data: null, error: null });
    setOpen(null);
    try {
      const { data } = await Integration.scan(input);
      setState({ status: 'ready', data, error: null });
    } catch (err) {
      setState({ status: 'error', data: null, error: err.message });
    }
  };

  const scanName = (value = name) => {
    const err = validateObjectName(value);
    setNameError(err);
    if (err) return;
    setPhoto(null);
    run({ object: value.trim() });
  };

  const scanPhoto = async (source) => {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return Alert.alert('Izin dibutuhkan', source === 'camera' ? 'Izinkan akses kamera untuk memfoto benda.' : 'Izinkan akses galeri untuk memilih foto.', [
        { text: 'Batal', style: 'cancel' },
        { text: 'Buka Pengaturan', onPress: () => Linking.openSettings() },
      ]);
    }
    const opts = { mediaTypes: ['images'], quality: 1 };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets || !res.assets[0]) return;
    try {
      const img = await prepareImage(res.assets[0].uri);
      setPhoto(img.uri);
      run({ image: img.base64, mimeType: 'image/jpeg' });
    } catch {
      setState({ status: 'error', data: null, error: 'Foto gagal diproses, coba lagi.' });
    }
  };

  const toggleTopic = async (t) => {
    if (open && open.id === t.id) return setOpen(null);
    setOpen({ id: t.id, status: 'loading', data: null, error: null });
    try {
      const { data } = await Integration.lensajarTopic(t.id);
      setOpen((o) => (o && o.id === t.id ? { id: t.id, status: 'ready', data, error: null } : o));
    } catch (err) {
      setOpen((o) => (o && o.id === t.id ? { id: t.id, status: 'error', data: null, error: err.message } : o));
    }
  };

  const d = state.data;
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Scan benda" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <AppText style={{ color: colors.muted, lineHeight: 21 }}>
            Foto benda di sekitarmu atau ketik namanya. LensAjar (kelompok Dita) mengenali bendanya dan memberi topik belajar, lalu NobarIlmu mencarikan kelas mini yang cocok.
          </AppText>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Foto benda" onPress={() => scanPhoto('camera')} style={{ flex: 1 }} disabled={state.status === 'loading'} />
            <Button title="Dari galeri" variant="outline" onPress={() => scanPhoto('library')} style={{ flex: 1 }} disabled={state.status === 'loading'} />
          </View>

          <View style={{ gap: 8 }}>
            <TextField
              label="Atau ketik nama benda"
              placeholder="Mis. roda"
              value={name}
              onChangeText={(t) => {
                setName(t);
                if (nameError) setNameError(null);
              }}
              autoCapitalize="none"
              returnKeyType="search"
              onSubmitEditing={() => scanName()}
              maxLength={60}
              error={nameError}
            />
            <View style={styles.wrap}>
              {EXAMPLES.map((e) => (
                <Pressable
                  key={e}
                  accessibilityRole="button"
                  onPress={() => {
                    setName(e);
                    scanName(e);
                  }}
                  style={styles.example}
                >
                  <AppText weight="semibold" style={{ fontSize: 13, color: colors.primaryDark }}>
                    {e}
                  </AppText>
                </Pressable>
              ))}
            </View>
            <Button title="Kenali benda" variant="outline" onPress={() => scanName()} loading={state.status === 'loading' && !photo} disabled={state.status === 'loading'} />
          </View>

          {photo ? <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel="Foto yang di-scan" /> : null}

          {state.status === 'loading' ? <StateView kind="loading" message="LensAjar sedang mengenali benda… (bisa sampai beberapa detik)" compact /> : null}
          {state.status === 'error' ? <StateView kind="error" message={state.error} compact /> : null}

          {d ? (
            <View style={{ gap: 16 }}>
              <View style={styles.detected}>
                <AppText style={{ fontSize: 36 }}>{d.detected.emoji || '🔎'}</AppText>
                <View style={{ flex: 1, gap: 4 }}>
                  <AppText weight="extrabold" style={{ fontSize: 20 }}>
                    {d.detected.name || d.object}
                  </AppText>
                  <SourceBadge source={d.source} mode={d.mode} status="ok" />
                  {d.aiGuess ? (
                    <AppText style={{ fontSize: 12, color: colors.warnText }}>Tebakan AI LensAjar: benda ini belum ada di data inti mereka, periksa lagi kecocokannya.</AppText>
                  ) : null}
                </View>
              </View>

              <View style={{ gap: 10 }}>
                <AppText weight="extrabold" style={styles.h2}>
                  Kelas mini NobarIlmu yang cocok
                </AppText>
                {d.classes.length === 0 ? (
                  <AppText style={{ color: colors.muted }}>Belum ada kelas mini untuk benda ini. Coba video terkait dari YouTube dan topik belajar dari LensAjar di bawah.</AppText>
                ) : (
                  d.classes.map((c) => (
                    <View key={c.id} style={{ gap: 4 }}>
                      <ClassCard item={c} layout="row" onPress={() => navigation.navigate('ClassDetail', { id: c.id })} />
                      <AppText style={{ fontSize: 12, color: colors.muted }}>Cocok karena: {c.matchedTags.join(', ')}</AppText>
                    </View>
                  ))
                )}
              </View>

              <Button
                title={`Tanya PahamIn tentang ${d.detected.name || d.object}`}
                variant="outline"
                onPress={() => navigation.navigate('AskPahamIn', { topic: (d.detected.name || d.object).toLowerCase(), context: `hasil scan "${d.detected.name || d.object}"` })}
              />

              {d.classes.length === 0 ? <RelatedVideos query={d.detected.name || d.object} topic={d.topics[0] ? d.topics[0].title : undefined} navigation={navigation} /> : null}

              <View style={{ gap: 8 }}>
                <AppText weight="extrabold" style={styles.h2}>
                  Topik belajar dari LensAjar
                </AppText>
                {d.topics.length === 0 ? <AppText style={{ color: colors.muted }}>LensAjar belum punya topik untuk benda ini.</AppText> : null}
                {d.topics.map((t) => (
                  <View key={t.id} style={styles.topic}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: !!open && open.id === t.id }} onPress={() => toggleTopic(t)} style={{ gap: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <AppText weight="bold" style={{ flex: 1 }}>
                          {t.title}
                        </AppText>
                        <Feather name={open && open.id === t.id ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
                      </View>
                      <AppText style={{ fontSize: 12, color: colors.primaryDark }}>
                        {[t.subject, t.level, t.minutes ? `${t.minutes} mnt` : null].filter(Boolean).join(' · ')}
                        {t.aiGenerated ? ' · dibuat AI' : ''}
                      </AppText>
                      {t.reason ? <AppText style={{ fontSize: 13, color: colors.muted }}>{t.reason}</AppText> : null}
                    </Pressable>
                    {open && open.id === t.id ? <TopicDetail state={open} /> : null}
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TopicDetail({ state }) {
  if (state.status === 'loading') return <StateView kind="loading" message="Memuat materi…" compact />;
  if (state.status === 'error') return <StateView kind="error" message={state.error} compact />;
  const c = state.data;
  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      {c.summary ? <AppText style={{ fontSize: 14, lineHeight: 21 }}>{c.summary}</AppText> : null}
      {c.keyPoints.map((k) => (
        <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
          <AppText style={{ color: colors.primary }}>•</AppText>
          <AppText style={{ flex: 1, fontSize: 14 }}>{k}</AppText>
        </View>
      ))}
      {c.activity ? (
        <View style={styles.activity}>
          <AppText weight="bold" style={{ fontSize: 13, color: colors.primaryDark }}>
            Coba di sekitarmu
          </AppText>
          <AppText style={{ fontSize: 14 }}>{c.activity}</AppText>
        </View>
      ) : null}
      {c.resources.map((r) => (
        <Pressable key={r.url} accessibilityRole="link" onPress={() => Linking.openURL(r.url)} hitSlop={6}>
          <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
            {r.title || 'Baca selengkapnya'}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { padding: 16, gap: 18, paddingBottom: 48 },
  h2: { fontSize: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  example: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.surface },
  detected: { flexDirection: 'row', gap: 14, alignItems: 'center', padding: 14, borderRadius: radius.lg, backgroundColor: colors.surface },
  topic: { padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  activity: { padding: 12, borderRadius: radius.md, backgroundColor: colors.primaryTint, gap: 4 },
});
