// "Tanya PahamIn" (kelompok Nadine): pengguna bertanya bebas tentang topik kelas / hasil scan.
// Alur sesuai PahamIn: AI memberi PENJELASAN dulu -> pengguna menulis RINGKASAN pemahaman dengan
// kata-katanya sendiri (checkpoint, maks. 3x) -> JAWABAN LENGKAP baru terbuka kalau lolos.
// Semua lewat layanan integrasi (API key PahamIn tidak pernah ada di HP).
import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ScreenHeader from '../components/ScreenHeader';
import SourceBadge from '../components/SourceBadge';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import { Integration } from '../services/ApiService';
import { colors, radius } from '../theme';
import { validateAsk, validateSummary } from '../utils/validation';

const WAIT = 'AI PahamIn sedang menyusun penjelasan… (bisa sampai 1 menit)';

export default function AskPahamInScreen({ navigation, route }) {
  const params = route.params || {};
  const [topic, setTopic] = useState(params.topic || '');
  const [question, setQuestion] = useState('');
  const [errors, setErrors] = useState({});
  const [session, setSession] = useState(null); // sesi yang sedang dibuka
  const [busy, setBusy] = useState(null); // null | 'start' | 'open'
  const [startError, setStartError] = useState(null); // { message, checkHistory }
  const [history, setHistory] = useState(null); // null = memuat | { sessions, status, message }

  const loadHistory = useCallback(() => {
    setHistory(null);
    Integration.askHistory()
      .then(({ data }) => setHistory(data))
      .catch((err) => setHistory({ status: 'unavailable', message: err.message, sessions: [] }));
  }, []);
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const start = async () => {
    const e = validateAsk({ topic, question });
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy('start');
    setStartError(null);
    try {
      const { data } = await Integration.askStart(topic.trim(), question.trim());
      setSession(data);
      setQuestion('');
    } catch (err) {
      // Timeout: sesinya mungkin sudah terbuat di PahamIn (jangan langsung tanya ulang, pakai kuota).
      const checkHistory = err.code === 'TIMEOUT' || err.code === 'UPSTREAM_TIMEOUT';
      setStartError({
        message: checkHistory ? 'PahamIn belum menjawab. Sesimu mungkin sudah terbuat: cek Riwayat di bawah sebelum bertanya lagi.' : err.message,
        checkHistory,
      });
      if (checkHistory) loadHistory();
    } finally {
      setBusy(null);
    }
  };

  const open = async (id) => {
    setBusy('open');
    setStartError(null);
    try {
      const { data } = await Integration.askDetail(id);
      setSession(data);
    } catch (err) {
      setStartError({ message: err.message });
    } finally {
      setBusy(null);
    }
  };

  const back = () => {
    if (session) {
      setSession(null);
      loadHistory();
    } else navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScreenHeader title="Tanya PahamIn" onBack={back} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {session ? (
            <SessionView session={session} onChange={setSession} onNew={back} />
          ) : (
            <>
              <View style={styles.intro}>
                <Feather name="message-circle" size={20} color={colors.primary} />
                <AppText style={{ flex: 1, fontSize: 14, lineHeight: 21, color: '#3A3F4B' }}>
                  Tanyakan apa saja. AI PahamIn menjelaskan dulu, lalu kamu tulis ringkasan dengan kata-katamu sendiri. Jawaban
                  lengkap terbuka kalau ringkasanmu lolos.
                </AppText>
              </View>
              {params.context ? (
                <AppText style={{ fontSize: 13, color: colors.muted }}>Dari: {params.context}</AppText>
              ) : null}
              <TextField label="Topik" value={topic} onChangeText={setTopic} error={errors.topic} placeholder="mis. batik" maxLength={80} />
              <TextField
                label="Pertanyaanmu"
                value={question}
                onChangeText={setQuestion}
                error={errors.question}
                placeholder="mis. Kenapa membatik pakai malam?"
                multiline
                maxLength={1000}
                autoCapitalize="sentences"
                autoCorrect
              />
              {startError ? (
                <View style={styles.errorBox} accessibilityLiveRegion="polite">
                  <AppText style={{ fontSize: 13, color: colors.dangerText }}>{startError.message}</AppText>
                </View>
              ) : null}
              {busy === 'start' ? <StateView kind="loading" message={WAIT} compact /> : null}
              <Button title="Tanya PahamIn" onPress={start} loading={busy === 'start'} disabled={!!busy} />
              <AppText style={{ fontSize: 12, color: colors.muted }}>
                Jatah 5 pertanyaan per hari. Jangan tulis data pribadi: pertanyaanmu diproses AI PahamIn.
              </AppText>

              <History history={history} onOpen={open} onRetry={loadHistory} busy={busy === 'open'} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SessionView({ session, onChange, onNew }) {
  const [summary, setSummary] = useState('');
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null); // hasil checkpoint terakhir (feedback)

  const unlocked = session.status === 'unlocked';
  const exhausted = !unlocked && (session.attemptsLeft <= 0 || (result && result.lockedFinal));

  const send = async () => {
    const e = validateSummary(summary);
    setError(e);
    if (e) return;
    setSending(true);
    try {
      const { data } = await Integration.askCheckpoint(session.id, summary.trim());
      setResult(data);
      onChange({ ...session, status: data.status, attemptsLeft: data.attemptsLeft, finalResult: data.finalResult });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      <SourceBadge source={session.source} mode={session.mode} status="ok" />
      <View style={{ gap: 4 }}>
        <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark, letterSpacing: 0.5 }}>
          {String(session.topic || '').toUpperCase()}
        </AppText>
        <AppText weight="extrabold" style={{ fontSize: 20 }}>
          {session.question}
        </AppText>
        {session.quota ? (
          <AppText style={{ fontSize: 12, color: colors.muted }}>
            Sisa jatah hari ini: {session.quota.userRemaining}/{session.quota.userLimit}
          </AppText>
        ) : null}
      </View>

      <View style={styles.card}>
        <AppText weight="extrabold" style={{ fontSize: 15 }}>
          1. Penjelasan
        </AppText>
        <AppText style={styles.long}>{session.explanation || 'Penjelasan tidak tersedia.'}</AppText>
      </View>

      <View style={styles.card}>
        <AppText weight="extrabold" style={{ fontSize: 15 }}>
          2. Ringkasan pemahamanmu
        </AppText>
        {unlocked ? (
          <AppText style={{ fontSize: 14, color: colors.successText }}>Lolos! Ringkasanmu menunjukkan kamu sudah paham.</AppText>
        ) : exhausted ? (
          <AppText style={{ fontSize: 14, color: colors.dangerText }}>
            Kesempatan menulis ringkasan (3x) sudah habis, jadi jawaban lengkap sesi ini tetap terkunci. Coba baca lagi
            penjelasannya, lalu mulai pertanyaan baru.
          </AppText>
        ) : (
          <>
            <AppText style={{ fontSize: 13, color: colors.muted }}>
              Tulis intinya dengan kata-katamu sendiri (jangan menyalin penjelasan). Sisa kesempatan: {session.attemptsLeft}
            </AppText>
            <TextField
              label="Ringkasan"
              value={summary}
              onChangeText={setSummary}
              error={error}
              placeholder="Menurutku intinya…"
              multiline
              maxLength={2000}
              autoCapitalize="sentences"
              autoCorrect
            />
            <AppText style={{ fontSize: 12, color: colors.muted, alignSelf: 'flex-end' }}>{summary.trim().length}/30 huruf minimal</AppText>
            {sending ? <StateView kind="loading" message="PahamIn sedang memeriksa ringkasanmu…" compact /> : null}
            <Button title="Kirim ringkasan" onPress={send} loading={sending} />
          </>
        )}
        {result && result.feedback ? (
          <View style={[styles.feedback, result.passed ? { backgroundColor: colors.successBg } : { backgroundColor: colors.warnBg }]}>
            <AppText weight="bold" style={{ fontSize: 13, color: result.passed ? colors.successText : colors.warnText }}>
              {result.passed ? 'Masukan PahamIn' : 'Belum lolos'}
            </AppText>
            <AppText style={{ fontSize: 14, lineHeight: 21, color: result.passed ? colors.successText : colors.warnText }}>{result.feedback}</AppText>
          </View>
        ) : null}
      </View>

      <View style={[styles.card, !unlocked && { opacity: 0.6 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name={unlocked ? 'unlock' : 'lock'} size={16} color={unlocked ? colors.successText : colors.muted} />
          <AppText weight="extrabold" style={{ fontSize: 15 }}>
            3. Jawaban lengkap
          </AppText>
        </View>
        {unlocked && session.finalResult ? (
          <AppText selectable style={styles.long}>
            {session.finalResult}
          </AppText>
        ) : (
          <AppText style={{ fontSize: 13, color: colors.muted }}>Terbuka setelah ringkasanmu lolos.</AppText>
        )}
      </View>

      <Button title="Tanya hal lain" variant="outline" onPress={onNew} />
    </View>
  );
}

function History({ history, onOpen, onRetry, busy }) {
  return (
    <View style={{ gap: 8, marginTop: 12 }}>
      <AppText weight="extrabold" style={{ fontSize: 16 }}>
        Riwayat pertanyaanmu
      </AppText>
      {!history ? <StateView kind="loading" message="Memuat riwayat…" compact /> : null}
      {history && history.status === 'unavailable' ? (
        <View style={{ gap: 6 }}>
          <AppText style={{ fontSize: 13, color: colors.muted }}>{history.message}</AppText>
          <Button title="Coba lagi" variant="text" onPress={onRetry} />
        </View>
      ) : null}
      {history && history.status !== 'unavailable' && history.sessions.length === 0 ? (
        <AppText style={{ fontSize: 13, color: colors.muted }}>Belum ada. Pertanyaan pertamamu akan muncul di sini.</AppText>
      ) : null}
      {busy ? <StateView kind="loading" message="Membuka sesi…" compact /> : null}
      {history
        ? history.sessions.map((s) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`Buka sesi ${s.topic}, ${s.status === 'unlocked' ? 'terbuka' : 'terkunci'}`}
              onPress={() => onOpen(s.id)}
              disabled={busy}
              style={styles.historyRow}
            >
              <Feather name={s.status === 'unlocked' ? 'unlock' : 'lock'} size={16} color={s.status === 'unlocked' ? colors.successText : colors.muted} />
              <View style={{ flex: 1 }}>
                <AppText weight="semibold" numberOfLines={1}>
                  {s.topic}
                </AppText>
                <AppText style={{ fontSize: 12, color: colors.muted }}>
                  {s.status === 'unlocked' ? 'Terbuka' : s.attemptsLeft > 0 ? `Terkunci · ${s.attemptsLeft} kesempatan lagi` : 'Kesempatan habis'}
                  {s.createdAt ? ` · ${new Date(s.createdAt).toLocaleDateString('id-ID')}` : ''}
                </AppText>
              </View>
              <Feather name="chevron-right" size={18} color={colors.muted} />
            </Pressable>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  body: { padding: 20, gap: 14, paddingBottom: 40 },
  intro: { flexDirection: 'row', gap: 10, backgroundColor: colors.primaryTint, borderRadius: radius.md, padding: 14 },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: radius.sm, padding: 12 },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: 16, gap: 10 },
  long: { fontSize: 14, lineHeight: 22, color: '#3A3F4B' },
  feedback: { borderRadius: radius.sm, padding: 12, gap: 4 },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
});
