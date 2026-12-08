// Kuis Live (khusus host ruang): siapkan soal lalu tampilkan serentak ke semua anggota.
// Dua cara membuat soal:
//  1. Tulis manual.
//  2. Dari LensAjar (kelompok Dita, lewat layanan integrasi): cari topik, ambil kuis pilihan ganda
//     dari materinya, host memeriksa & menyunting sebelum dipakai (sebagian soal dibuat AI mereka).
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Chip from '../components/Chip';
import ScreenHeader from '../components/ScreenHeader';
import SourceBadge from '../components/SourceBadge';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import { Api, Integration } from '../services/ApiService';
import { colors, fonts, radius } from '../theme';
import { formatTime, parseTime } from '../utils/format';
import { validateQuiz } from '../utils/validation';

const STATUS = { siap: 'Siap', tampil: 'Sedang tampil', selesai: 'Selesai' };
const emptyManual = (at) => ({ question: '', options: ['', ''], correctIndex: null, at: formatTime(at), explanation: '' });

export default function QuizBuilderScreen({ navigation, route }) {
  const { code, videoId, durationSec, positionSec = 0, classTitle = '' } = route.params;
  const [list, setList] = useState({ status: 'loading', items: [], error: null });
  const [mode, setMode] = useState('manual');

  const load = useCallback(async () => {
    try {
      const { data } = await Api.quizzes(code);
      setList({ status: 'ready', items: data, error: null });
    } catch (err) {
      setList({ status: 'error', items: [], error: err.message });
    }
  }, [code]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn, after) => {
    try {
      await fn();
      await load();
      if (after) after();
    } catch (err) {
      Alert.alert('Gagal', err.message);
    }
  };

  const startQuiz = (q) => act(() => Api.startQuiz(code, q.id), () => navigation.goBack());
  const endQuiz = (q) => act(() => Api.endQuiz(code, q.id), () => navigation.goBack());
  const deleteQuiz = (q) =>
    Alert.alert('Hapus soal?', q.question, [
      { text: 'Batal', style: 'cancel' },
      { text: 'Hapus', style: 'destructive', onPress: () => act(() => Api.deleteQuiz(code, q.id)) },
    ]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Kuis Live" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 10 }}>
            <AppText weight="extrabold" style={styles.h2}>
              Soal di ruang ini
            </AppText>
            {list.status === 'loading' ? <StateView kind="loading" compact /> : null}
            {list.status === 'error' ? <StateView kind="error" message={list.error} onRetry={load} compact /> : null}
            {list.status === 'ready' && list.items.length === 0 ? (
              <StateView kind="empty" icon="help-circle" message="Belum ada soal. Buat di bawah." compact />
            ) : null}
            {list.items.map((q) => (
              <View key={q.id} style={styles.card}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark }}>
                    {formatTime(q.atSecond)} · {STATUS[q.status]}
                    {q.source === 'ai' ? ' · LensAjar' : ''}
                  </AppText>
                </View>
                <AppText weight="semibold">{q.question}</AppText>
                <AppText style={{ fontSize: 13, color: colors.muted }}>
                  Kunci: {String.fromCharCode(65 + q.correctIndex)}. {q.options[q.correctIndex]}
                  {q.results ? ` · ${q.results.correct}/${q.results.answered} benar` : ''}
                </AppText>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {q.status === 'siap' ? <Button title="Tampilkan" onPress={() => startQuiz(q)} style={styles.smallBtn} /> : null}
                  {q.status === 'tampil' ? <Button title="Akhiri" onPress={() => endQuiz(q)} style={styles.smallBtn} /> : null}
                  {q.status === 'siap' ? <Button title="Hapus" variant="outline" onPress={() => deleteQuiz(q)} style={styles.smallBtn} /> : null}
                </View>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Tulis manual" selected={mode === 'manual'} onPress={() => setMode('manual')} />
            <Chip label="Soal dari LensAjar" selected={mode === 'lensajar'} onPress={() => setMode('lensajar')} />
          </View>

          {mode === 'manual' ? (
            <ManualForm code={code} videoId={videoId} durationSec={durationSec} positionSec={positionSec} onCreated={load} />
          ) : (
            <LensAjarForm code={code} videoId={videoId} durationSec={durationSec} positionSec={positionSec} defaultQuery={classTitle} onCreated={load} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Editor satu soal (dipakai form manual dan untuk menyunting soal dari AI). */
function QuestionEditor({ value, onChange, errors = {} }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const setOption = (i, text) => set({ options: value.options.map((o, j) => (j === i ? text : o)) });
  const removeOption = (i) =>
    set({
      options: value.options.filter((_, j) => j !== i),
      correctIndex: value.correctIndex === i ? null : value.correctIndex > i ? value.correctIndex - 1 : value.correctIndex,
    });
  return (
    <View style={{ gap: 12 }}>
      <TextField label="Pertanyaan" value={value.question} onChangeText={(t) => set({ question: t })} error={errors.question} autoCapitalize="sentences" multiline maxLength={200} />
      <View style={{ gap: 8 }}>
        <AppText weight="semibold" style={{ fontSize: 14 }}>
          Pilihan jawaban (ketuk lingkaran untuk kunci)
        </AppText>
        {value.options.map((opt, i) => (
          <View key={i} style={styles.optionRow}>
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: value.correctIndex === i }} accessibilityLabel={`Jadikan pilihan ${String.fromCharCode(65 + i)} kunci`} onPress={() => set({ correctIndex: i })} hitSlop={8}>
              <Feather name={value.correctIndex === i ? 'check-circle' : 'circle'} size={22} color={value.correctIndex === i ? colors.successText : colors.muted} />
            </Pressable>
            <TextInput
              accessibilityLabel={`Pilihan ${String.fromCharCode(65 + i)}`}
              placeholder={`Pilihan ${String.fromCharCode(65 + i)}`}
              placeholderTextColor="#8A90A0"
              value={opt}
              onChangeText={(t) => setOption(i, t)}
              maxLength={100}
              style={styles.optionInput}
            />
            {value.options.length > 2 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Hapus pilihan" onPress={() => removeOption(i)} hitSlop={8}>
                <Feather name="x" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        ))}
        {value.options.length < 4 ? (
          <Pressable accessibilityRole="button" onPress={() => set({ options: [...value.options, ''] })} hitSlop={6}>
            <AppText weight="bold" style={{ color: colors.primary }}>
              + Tambah pilihan
            </AppText>
          </Pressable>
        ) : null}
        {errors.options || errors.correctIndex ? (
          <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
            {errors.options || errors.correctIndex}
          </AppText>
        ) : null}
      </View>
      <TextField label="Tampil otomatis di detik (mm:ss)" value={value.at} onChangeText={(t) => set({ at: t })} error={errors.atSecond} keyboardType="numbers-and-punctuation" />
      <AppText style={{ fontSize: 12, color: colors.muted, marginTop: -6 }}>Saat video sampai di detik ini, soal muncul di semua HP dan video dijeda. Bisa juga ditampilkan manual lewat tombol Tampilkan.</AppText>
      <TextField label="Penjelasan kunci (opsional)" value={value.explanation} onChangeText={(t) => set({ explanation: t })} autoCapitalize="sentences" multiline maxLength={300} />
    </View>
  );
}

const toPayload = (v) => ({
  question: v.question.trim(),
  options: v.options.map((o) => o.trim()),
  correctIndex: v.correctIndex,
  atSecond: parseTime(v.at),
  explanation: v.explanation.trim() || undefined,
});

function ManualForm({ code, videoId, durationSec, positionSec, onCreated }) {
  const [value, setValue] = useState(emptyManual(positionSec));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const payload = toPayload(value);
    const errs = validateQuiz(payload, durationSec);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await Api.createQuiz(code, { ...payload, videoId });
      setValue(emptyManual(positionSec));
      onCreated();
    } catch (err) {
      setErrors({ [err.details && err.details.field === 'atSecond' ? 'atSecond' : 'question']: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <QuestionEditor value={value} onChange={setValue} errors={errors} />
      <Button title="Simpan soal" onPress={submit} loading={saving} />
    </View>
  );
}

/**
 * Soal dari LensAjar (kelompok Dita): cari topik lewat nama benda/topik, ambil kuis pilihan ganda
 * dari materi topik itu, host memeriksa & menyunting, lalu soal disimpan ke ruang (source = "ai").
 * Kuis LensAjar sebagian dibuat AI mereka, jadi host wajib memeriksa sebelum dipakai.
 */
function LensAjarForm({ code, videoId, durationSec, positionSec, defaultQuery, onCreated }) {
  const [query, setQuery] = useState(defaultQuery || '');
  const [search, setSearch] = useState({ status: 'idle', data: null, error: null });
  const [picked, setPicked] = useState(null); // { topic, status, items, error }
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  if (!Integration.isConfigured()) {
    return (
      <StateView
        kind="empty"
        icon="cpu"
        message="Layanan integrasi belum diatur (EXPO_PUBLIC_INTEGRATION_URL), jadi soal dari LensAjar belum bisa diambil. Tulis soal manual dulu."
      />
    );
  }

  const find = async () => {
    const q = query.trim();
    if (q.length < 2) return setSearch({ status: 'error', data: null, error: 'Ketik nama benda atau topik, minimal 2 huruf.' });
    setSearch({ status: 'loading', data: null, error: null });
    setPicked(null);
    setNotice(null);
    try {
      const { data } = await Integration.scan({ object: q });
      setSearch({ status: 'ready', data, error: null });
    } catch (err) {
      setSearch({ status: 'error', data: null, error: err.message });
    }
  };

  const pick = async (topic) => {
    setPicked({ topic, status: 'loading', items: [], error: null });
    setError(null);
    try {
      const { data } = await Integration.lensajarTopic(topic.id);
      const items = data.quiz.map((q) => ({ ...q, at: formatTime(positionSec), explanation: '', use: true }));
      setPicked({ topic, status: 'ready', items, error: null });
    } catch (err) {
      setPicked({ topic, status: 'error', items: [], error: err.message });
    }
  };

  const save = async () => {
    const chosen = picked.items.filter((it) => it.use);
    if (!chosen.length) return setError('Pilih minimal satu soal untuk dipakai.');
    if (chosen.some((it) => Object.keys(validateQuiz(toPayload(it), durationSec)).length)) {
      return setError('Masih ada soal yang belum valid, periksa lagi (pilihan, kunci, detik).');
    }
    setError(null);
    setSaving(true);
    let done = 0;
    try {
      for (const it of chosen) {
        await Api.createQuiz(code, { ...toPayload(it), videoId, source: 'ai' });
        done += 1;
      }
      setNotice(`${done} soal dari LensAjar ditambahkan.`);
      setPicked(null);
      onCreated();
    } catch (err) {
      setError(done ? `${done} soal tersimpan, sisanya gagal: ${err.message}` : err.message);
      if (done) onCreated();
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <AppText style={{ color: colors.muted, lineHeight: 20 }}>
        Ambil soal pilihan ganda dari materi LensAjar (kelompok Dita). Sebagian soal dibuat AI mereka, jadi periksa dan sunting dulu sebelum dipakai.
      </AppText>
      {notice ? (
        <View style={styles.notice}>
          <AppText weight="semibold" style={{ color: colors.successText }}>
            {notice}
          </AppText>
        </View>
      ) : null}
      <TextField label="Nama benda atau topik" placeholder="Mis. canting" value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={find} maxLength={60} />
      <Button title="Cari topik di LensAjar" variant="outline" onPress={find} loading={search.status === 'loading'} />
      {search.status === 'loading' ? <StateView kind="loading" message="LensAjar sedang mencari topik… (bisa beberapa detik)" compact /> : null}
      {search.status === 'error' ? <StateView kind="error" message={search.error} compact /> : null}

      {search.data && !picked ? (
        <View style={{ gap: 8 }}>
          <SourceBadge source={search.data.source} mode={search.data.mode} status="ok" />
          {search.data.topics.length === 0 ? <AppText style={{ color: colors.muted }}>Tidak ada topik. Coba kata lain.</AppText> : null}
          {search.data.topics.map((t) => (
            <Pressable key={t.id} accessibilityRole="button" onPress={() => pick(t)} style={styles.card}>
              <AppText weight="bold">{t.title}</AppText>
              <AppText style={{ fontSize: 12, color: colors.primaryDark }}>
                {[t.subject, t.level].filter(Boolean).join(' · ')}
                {t.aiGenerated ? ' · dibuat AI' : ''}
              </AppText>
            </Pressable>
          ))}
        </View>
      ) : null}

      {picked ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AppText weight="extrabold" style={{ flex: 1 }}>
              {picked.topic.title}
            </AppText>
            <Pressable accessibilityRole="button" onPress={() => setPicked(null)} hitSlop={8}>
              <AppText weight="bold" style={{ color: colors.primary }}>
                Ganti topik
              </AppText>
            </Pressable>
          </View>
          {picked.status === 'loading' ? <StateView kind="loading" message="Mengambil soal dari LensAjar…" compact /> : null}
          {picked.status === 'error' ? <StateView kind="error" message={picked.error} onRetry={() => pick(picked.topic)} compact /> : null}
          {picked.status === 'ready' && picked.items.length === 0 ? <AppText style={{ color: colors.muted }}>Topik ini belum punya soal kuis.</AppText> : null}
          {picked.items.map((it, i) => (
            <View key={i} style={[styles.card, !it.use && { opacity: 0.55 }]}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: it.use }}
                onPress={() => setPicked((p) => ({ ...p, items: p.items.map((x, j) => (j === i ? { ...x, use: !x.use } : x)) }))}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Feather name={it.use ? 'check-square' : 'square'} size={20} color={colors.primary} />
                <AppText weight="bold">
                  Soal {i + 1}: {it.use ? 'dipakai' : 'tidak dipakai'}
                </AppText>
              </Pressable>
              {it.use ? (
                <QuestionEditor value={it} onChange={(v) => setPicked((p) => ({ ...p, items: p.items.map((x, j) => (j === i ? { ...v, use: true } : x)) }))} />
              ) : null}
            </View>
          ))}
          {error ? (
            <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
              {error}
            </AppText>
          ) : null}
          {picked.items.length ? <Button title="Pakai soal terpilih" onPress={save} loading={saving} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { padding: 16, gap: 20, paddingBottom: 48 },
  h2: { fontSize: 16 },
  card: { gap: 8, padding: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  smallBtn: { minHeight: 40, flex: 1 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  optionInput: { flex: 1, minHeight: 44, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  notice: { padding: 12, borderRadius: radius.md, backgroundColor: colors.successBg },
});
