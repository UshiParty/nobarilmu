// Tab Nobar: gabung ruang dengan kode, buat ruang dari kelas mini, dan daftar ruang publik yang aktif.
import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import AppText from '../components/AppText';
import Button from '../components/Button';
import Chip from '../components/Chip';
import StateView from '../components/StateView';
import TextField from '../components/TextField';
import Thumbnail from '../components/Thumbnail';
import { Api } from '../services/ApiService';
import { colors, radius } from '../theme';
import { normalizeRoomCode, validateRoomCode } from '../utils/validation';
import { createRoomForClass } from '../utils/rooms';

export default function NobarScreen({ navigation }) {
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(null);
  const [joining, setJoining] = useState(false);
  const [rooms, setRooms] = useState({ status: 'loading', items: [], error: null });
  const [classes, setClasses] = useState({ status: 'loading', items: [], error: null });
  const [picked, setPicked] = useState(null);
  const [visibility, setVisibility] = useState('publik');
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [r, c] = await Promise.allSettled([Api.publicRooms(), Api.allClasses()]);
    setRooms(r.status === 'fulfilled' ? { status: 'ready', items: r.value.data, error: null } : { status: 'error', items: [], error: r.reason.message });
    setClasses(c.status === 'fulfilled' ? { status: 'ready', items: c.value.data.filter((x) => x.videoCount > 0), error: null } : { status: 'error', items: [], error: c.reason.message });
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const join = async () => {
    const err = validateRoomCode(code);
    setCodeError(err);
    if (err) return;
    setJoining(true);
    try {
      const { data } = await Api.joinRoom(normalizeRoomCode(code));
      setCode('');
      navigation.navigate('Room', { code: data.code });
    } catch (e) {
      setCodeError(e.status === 404 ? 'Ruang dengan kode ini tidak ditemukan atau sudah ditutup.' : e.message);
    } finally {
      setJoining(false);
    }
  };

  const create = async () => {
    if (!picked) return Alert.alert('Pilih kelas', 'Pilih kelas mini yang mau ditonton bersama.');
    setCreating(true);
    try {
      const room = await createRoomForClass(picked.id, visibility);
      setPicked(null);
      navigation.navigate('Room', { code: room.code });
    } catch (e) {
      Alert.alert('Gagal membuat ruang', e.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.primary}
              onRefresh={async () => {
                setRefreshing(true);
                await load();
                setRefreshing(false);
              }}
            />
          }
        >
          <AppText weight="extrabold" style={{ fontSize: 24 }}>
            Nobar
          </AppText>

          <View style={styles.card}>
            <AppText weight="extrabold" style={styles.h2}>
              Gabung dengan kode
            </AppText>
            <TextField
              label="Kode ruang"
              placeholder="Mis. K7QX2M"
              value={code}
              onChangeText={(t) => {
                setCode(normalizeRoomCode(t));
                if (codeError) setCodeError(null);
              }}
              autoCapitalize="characters"
              maxLength={6}
              returnKeyType="go"
              onSubmitEditing={join}
              error={codeError}
            />
            <Button title="Gabung" onPress={join} loading={joining} />
          </View>

          <View style={styles.card}>
            <AppText weight="extrabold" style={styles.h2}>
              Buat ruang nobar
            </AppText>
            <AppText style={{ color: colors.muted, fontSize: 14 }}>Kamu jadi host dan memegang remote. Bagikan kodenya ke teman.</AppText>
            {classes.status === 'loading' ? <StateView kind="loading" compact /> : null}
            {classes.status === 'error' ? <StateView kind="error" message={classes.error} onRetry={load} compact /> : null}
            <View style={styles.wrap}>
              {classes.items.map((c) => (
                <Chip key={c.id} label={c.title} selected={picked && picked.id === c.id} onPress={() => setPicked(c)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <AppText weight="semibold" style={{ fontSize: 14 }}>
                Ruang
              </AppText>
              <Chip label="Publik" selected={visibility === 'publik'} onPress={() => setVisibility('publik')} />
              <Chip label="Privat" selected={visibility === 'privat'} onPress={() => setVisibility('privat')} />
            </View>
            <Button title="Buat ruang" onPress={create} loading={creating} disabled={!picked} />
          </View>

          <View style={{ gap: 10 }}>
            <AppText weight="extrabold" style={styles.h2}>
              Ruang publik yang aktif
            </AppText>
            {rooms.status === 'loading' ? <StateView kind="loading" compact /> : null}
            {rooms.status === 'error' ? <StateView kind="error" message={rooms.error} onRetry={load} compact /> : null}
            {rooms.status === 'ready' && rooms.items.length === 0 ? <StateView kind="empty" icon="tv" message="Belum ada ruang publik yang aktif." compact /> : null}
            {rooms.items.map((r) => (
              <Pressable key={r.code} accessibilityRole="button" accessibilityLabel={`Gabung ruang ${r.video.title}`} onPress={() => navigation.navigate('Room', { code: r.code })} style={styles.room}>
                <Thumbnail uri={r.video.thumbnailUrl} style={styles.roomThumb} />
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText weight="bold" numberOfLines={1}>
                    {r.video.title}
                  </AppText>
                  <AppText style={{ fontSize: 13, color: colors.muted }} numberOfLines={1}>
                    {r.onlineCount} online · host {r.host.name} · {r.code}
                  </AppText>
                </View>
                <AppText weight="bold" style={{ color: colors.primary }}>
                  Gabung
                </AppText>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { padding: 20, paddingTop: 12, gap: 20 },
  h2: { fontSize: 17 },
  card: { gap: 12, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg },
  roomThumb: { width: 52, height: 52, borderRadius: 12 },
});
