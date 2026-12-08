// Tab Sumbang: usulkan video YouTube untuk kelas mini. Video baru tampil setelah disetujui kurator.
import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Chip from '../components/Chip';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import Thumbnail from '../components/Thumbnail';
import { useAuth } from '../context/AuthContext';
import { Api } from '../services/ApiService';
import { colors, radius } from '../theme';
import { validateReason, validateYoutubeUrl, youtubeIdFromUrl } from '../utils/validation';

export const SUBMISSION_STATUS = {
  menunggu: { label: 'Menunggu', bg: colors.warnBg, fg: colors.warnText },
  disetujui: { label: 'Disetujui', bg: colors.successBg, fg: colors.successText },
  ditolak: { label: 'Ditolak', bg: colors.dangerBg, fg: colors.dangerText },
};

export default function SubmitScreen({ navigation, route }) {
  const { user } = useAuth();
  const [url, setUrl] = useState('');
  const [classId, setClassId] = useState(null); // null + topic = usulan topik baru
  const [newTopic, setNewTopic] = useState(false);
  const [topic, setTopic] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState(null);
  const [classes, setClasses] = useState({ status: 'loading', items: [], error: null });
  const [mine, setMine] = useState({ status: 'loading', items: [], error: null });

  const load = useCallback(async () => {
    const [c, m] = await Promise.allSettled([Api.allClasses(), Api.mySubmissions()]);
    setClasses(c.status === 'fulfilled' ? { status: 'ready', items: c.value.data, error: null } : { status: 'error', items: [], error: c.reason.message });
    setMine(m.status === 'fulfilled' ? { status: 'ready', items: m.value.data, error: null } : { status: 'error', items: [], error: m.reason.message });
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Datang dari "Video terkait (belum dikurasi)": link & topik usulan sudah terisi.
  const prefill = route.params && route.params.prefillAt;
  useEffect(() => {
    if (!prefill) return;
    setUrl(route.params.youtubeUrl || '');
    if (route.params.proposedTopic) {
      setNewTopic(true);
      setClassId(null);
      setTopic(route.params.proposedTopic);
    }
    setErrors({});
    setSuccess(null);
    // hanya saat parameter prefill baru datang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const ytId = youtubeIdFromUrl(url);

  const submit = async () => {
    const next = {
      youtubeUrl: validateYoutubeUrl(url),
      classId: newTopic ? (topic.trim().length < 2 ? 'Tulis topik usulan, minimal 2 huruf.' : null) : classId ? null : 'Pilih kelas mini tujuan, atau pilih Topik baru.',
      reason: validateReason(reason),
    };
    setErrors(next);
    setSuccess(null);
    if (next.youtubeUrl || next.classId || next.reason) return;
    setSending(true);
    try {
      const res = await Api.submitVideo({
        youtubeUrl: url.trim(),
        ...(newTopic ? { proposedTopic: topic.trim() } : { classId }),
        reason: reason.trim(),
      });
      setSuccess(res.message || 'Terima kasih! Video akan ditinjau kurator.');
      setUrl('');
      setReason('');
      setClassId(null);
      setNewTopic(false);
      setTopic('');
      load();
    } catch (err) {
      const field = err.details && err.details.field;
      if (field === 'proposedTopic') setErrors({ classId: err.message });
      else if (field && ['youtubeUrl', 'classId', 'reason'].includes(field)) setErrors({ [field]: err.message });
      else setErrors({ form: err.message });
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 4 }}>
            <AppText weight="extrabold" style={{ fontSize: 24 }}>
              Sumbang Video
            </AppText>
            <AppText style={{ color: colors.muted, lineHeight: 21 }}>Usulkan video YouTube yang bagus untuk kelas mini. Video tampil setelah disetujui kurator.</AppText>
          </View>

          {user.role === 'kurator' ? (
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Review')} style={styles.kurator}>
              <Feather name="check-square" size={20} color={colors.primary} />
              <AppText weight="bold" style={{ flex: 1, color: colors.primary }}>
                Buka antrean tinjauan kurator
              </AppText>
              <Feather name="chevron-right" size={18} color={colors.primary} />
            </Pressable>
          ) : null}

          {success ? (
            <View style={styles.success} accessibilityLiveRegion="polite">
              <Feather name="check-circle" size={18} color={colors.successText} />
              <AppText weight="semibold" style={{ color: colors.successText, flex: 1 }}>
                {success}
              </AppText>
            </View>
          ) : null}

          <TextField
            label="Link YouTube"
            placeholder="https://youtu.be/…"
            value={url}
            onChangeText={(t) => {
              setUrl(t);
              if (errors.youtubeUrl) setErrors((e) => ({ ...e, youtubeUrl: null }));
            }}
            onBlur={() => url && setErrors((e) => ({ ...e, youtubeUrl: validateYoutubeUrl(url) }))}
            keyboardType="url"
            error={errors.youtubeUrl}
          />
          {ytId ? <Thumbnail uri={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`} style={styles.preview} /> : null}

          <View style={{ gap: 8 }}>
            <AppText weight="semibold" style={{ fontSize: 14 }}>
              Kelas mini tujuan
            </AppText>
            {classes.status === 'loading' ? <StateView kind="loading" compact /> : null}
            {classes.status === 'error' ? <StateView kind="error" message={classes.error} onRetry={load} compact /> : null}
            <View style={styles.wrap}>
              {classes.items.map((c) => (
                <Chip
                  key={c.id}
                  label={c.title}
                  selected={!newTopic && classId === c.id}
                  onPress={() => {
                    setClassId(c.id);
                    setNewTopic(false);
                    setErrors((e) => ({ ...e, classId: null }));
                  }}
                />
              ))}
              <Chip
                label="+ Topik baru"
                selected={newTopic}
                onPress={() => {
                  setNewTopic(true);
                  setClassId(null);
                  setErrors((e) => ({ ...e, classId: null }));
                }}
              />
            </View>
            {newTopic ? (
              <TextField
                label="Topik usulan (belum ada kelasnya)"
                placeholder="Mis. bunga"
                value={topic}
                onChangeText={(t) => {
                  setTopic(t);
                  setErrors((e) => ({ ...e, classId: null }));
                }}
                maxLength={60}
              />
            ) : null}
            {errors.classId ? (
              <AppText weight="medium" style={{ color: colors.error, fontSize: 13 }}>
                {errors.classId}
              </AppText>
            ) : null}
          </View>

          <TextField
            label="Kenapa video ini bagus?"
            placeholder="Minimal 20 karakter"
            value={reason}
            onChangeText={(t) => {
              setReason(t);
              if (errors.reason) setErrors((e) => ({ ...e, reason: null }));
            }}
            autoCapitalize="sentences"
            multiline
            maxLength={500}
            error={errors.reason}
          />

          {errors.form ? (
            <AppText weight="medium" style={{ color: colors.error }} accessibilityLiveRegion="polite">
              {errors.form}
            </AppText>
          ) : null}
          <Button title="Kirim usulan" onPress={submit} loading={sending} />

          <View style={{ gap: 8 }}>
            <AppText weight="extrabold" style={{ fontSize: 16 }}>
              Video yang aku sumbang
            </AppText>
            {mine.status === 'error' ? <StateView kind="error" message={mine.error} onRetry={load} compact /> : null}
            {mine.status === 'ready' && mine.items.length === 0 ? <AppText style={{ color: colors.muted }}>Belum ada video yang kamu sumbang.</AppText> : null}
            {mine.items.map((s) => {
              const st = SUBMISSION_STATUS[s.status] || SUBMISSION_STATUS.menunggu;
              return (
                <View key={s.id} style={styles.sub}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText weight="semibold" numberOfLines={1} style={{ fontSize: 14 }}>
                      {s.title}
                    </AppText>
                    <AppText style={{ fontSize: 12, color: colors.muted }} numberOfLines={2}>
                      {s.classTitle || (s.proposedTopic ? `Topik baru: ${s.proposedTopic}` : '')}
                      {s.reviewNote ? ` · Catatan kurator: ${s.reviewNote}` : ''}
                    </AppText>
                  </View>
                  <View style={[styles.pill, { backgroundColor: st.bg }]}>
                    <AppText weight="bold" style={{ fontSize: 12, color: st.fg }}>
                      {st.label}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: 20, paddingTop: 12, gap: 18, paddingBottom: 40 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  preview: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md },
  success: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.successBg },
  kurator: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: colors.primaryTint },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  pill: { height: 26, paddingHorizontal: 10, borderRadius: radius.pill, justifyContent: 'center' },
});
