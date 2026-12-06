// Kuis Live (khusus host ruang): siapkan soal lalu tampilkan serentak ke semua anggota.
// Dua cara membuat soal:
//  1. Tulis manual.
//  2. Dari AI kelompok Andin (lewat layanan integrasi): host memberi ringkasan bagian video,
//     AI membuat soal, host memeriksa/menyunting, lalu WAJIB menjelaskan dulu (aturan layanan
//     kelompok Andin) sebelum soal boleh dipakai. AI tidak menonton video dan bisa keliru.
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
import { validateExplanation, validateQuiz } from '../utils/validation';

const STATUS = { siap: 'Siap', tampil: 'Sedang tampil', selesai: 'Selesai' };
const emptyManual = (at) => ({ question: '', options: ['', ''], correctIndex: null, at: formatTime(at), explanation: '' });

export default function QuizBuilderScreen({ navigation, route }) {
  const { code, videoId, durationSec, positionSec = 0 } = route.params;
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
                    {q.source === 'ai' ? ' · AI' : ''}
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
            <Chip label="Buat dengan AI" selected={mode === 'ai'} onPress={() => setMode('ai')} />
          </View>

          {mode === 'manual' ? (
            <ManualForm code={code} videoId={videoId} durationSec={durationSec} positionSec={positionSec} onCreated={load} />
          ) : (
            <AiForm code={code} durationSec={durationSec} positionSec={positionSec} onCreated={load} />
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
      <TextField label="Tampilkan di detik (mm:ss)" value={value.at} onChangeText={(t) => set({ at: t })} error={errors.atSecond} keyboardType="numbers-and-punctuation" />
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

function AiForm({ code, durationSec, positionSec, onCreated }) {
  const [summary, setSummary] = useState('');
  const [count, setCount] = useState(3);
  const [gen, setGen] = useState(null); // { generationId, mode, source, items: [{...editor value, use}] }
  const [explanation, setExplanation] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  if (!Integration.isConfigured()) {
    return (
      <StateView
        kind="empty"
        icon="cpu"
        message="Layanan integrasi belum diatur (EXPO_PUBLIC_INTEGRATION_URL), jadi soal dari AI kelompok Andin belum bisa dibuat. Tulis soal manual dulu."
      />
    );
  }

  const generate = async () => {
    const s = summary.trim();
    if (s.length < 50) return setErrors({ summary: `Ringkasan minimal 50 karakter (sekarang ${s.length}).` });
    setErrors({});
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await Integration.generateQuiz({ roomCode: code, summary: s, count });
      setGen({
        ...data,
        items: data.items.map((it) => ({ question: it.question, options: it.options, correctIndex: it.correctIndex, at: formatTime(positionSec), explanation: it.explanation || '', use: true })),
      });
    } catch (err) {
      setErrors({ summary: err.message });
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    const chosen = gen.items.filter((it) => it.use);
    const next = {};
    if (!chosen.length) next.items = 'Pilih minimal satu soal untuk dipakai.';
    chosen.forEach((it) => {
      const e = validateQuiz(toPayload(it), durationSec);
      if (Object.keys(e).length) next.items = 'Masih ada soal yang belum valid, periksa lagi.';
    });
    const ex = validateExplanation(explanation);
    if (ex) next.explanation = ex;
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const { data } = await Integration.publishQuiz(gen.generationId, { explanation: explanation.trim(), items: chosen.map(toPayload) });
      setNotice(`${data.feedback} ${data.quizzes.length} soal ditambahkan.`);
      setGen(null);
      setSummary('');
      setExplanation('');
      onCreated();
    } catch (err) {
      if (err.code === 'EXPLANATION_REJECTED') setErrors({ explanation: err.message });
      else setErrors({ items: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (!gen) {
    return (
      <View style={{ gap: 12 }}>
        <AppText style={{ color: colors.muted, lineHeight: 20 }}>
          Tulis ringkasan atau transkrip bagian video. AI kelompok Andin tidak menonton videonya, jadi soalnya bisa keliru: kamu wajib memeriksa dan menjelaskannya dulu sebelum dipakai.
        </AppText>
        {notice ? (
          <View style={styles.notice}>
            <AppText weight="semibold" style={{ color: colors.successText }}>
              {notice}
            </AppText>
          </View>
        ) : null}
        <TextField label="Ringkasan bagian video" value={summary} onChangeText={setSummary} error={errors.summary} multiline autoCapitalize="sentences" maxLength={2000} style={{ minHeight: 120 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AppText weight="semibold" style={{ fontSize: 14 }}>
            Jumlah soal
          </AppText>
          {[1, 2, 3, 4, 5].map((n) => (
            <Chip key={n} label={String(n)} selected={count === n} onPress={() => setCount(n)} />
          ))}
        </View>
        <Button title="Buat soal dengan AI" onPress={generate} loading={busy} />
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <SourceBadge source={gen.source} mode={gen.mode} status="ok" />
      {gen.items.map((it, i) => (
        <View key={i} style={[styles.card, !it.use && { opacity: 0.55 }]}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: it.use }} onPress={() => setGen((g) => ({ ...g, items: g.items.map((x, j) => (j === i ? { ...x, use: !x.use } : x)) }))} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Feather name={it.use ? 'check-square' : 'square'} size={20} color={colors.primary} />
            <AppText weight="bold">Soal {i + 1}: {it.use ? 'dipakai' : 'tidak dipakai'}</AppText>
          </Pressable>
          {it.use ? <QuestionEditor value={it} onChange={(v) => setGen((g) => ({ ...g, items: g.items.map((x, j) => (j === i ? { ...v, use: true } : x)) }))} /> : null}
        </View>
      ))}
      {errors.items ? (
        <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
          {errors.items}
        </AppText>
      ) : null}
      <View style={{ gap: 8 }}>
        <AppText weight="semibold" style={{ fontSize: 14 }}>
          Jelaskan dulu sebelum dipakai
        </AppText>
        <AppText style={{ fontSize: 13, color: colors.muted }}>Dengan kata-katamu sendiri: kenapa soal dan kuncinya sudah benar menurut videonya?</AppText>
        <TextInput
          accessibilityLabel="Penjelasan soal"
          value={explanation}
          onChangeText={setExplanation}
          multiline
          maxLength={1000}
          placeholder="Contoh: Soal 1 benar karena di menit 2 dijelaskan bahwa malam dipakai untuk menahan warna…"
          placeholderTextColor="#8A90A0"
          style={[styles.textarea, !!errors.explanation && { borderColor: colors.error }]}
        />
        {errors.explanation ? (
          <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
            {errors.explanation}
          </AppText>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Buang" variant="outline" onPress={() => setGen(null)} style={{ flex: 1 }} />
        <Button title="Pakai soal" onPress={publish} loading={busy} style={{ flex: 1 }} />
      </View>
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
  textarea: { minHeight: 100, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, padding: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, textAlignVertical: 'top' },
  notice: { padding: 12, borderRadius: radius.md, backgroundColor: colors.successBg },
});
