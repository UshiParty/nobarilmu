// Beranda gaya Netflix: banner kelas rekomendasi teratas, "Lanjutkan nonton", lalu satu baris per
// kelas mini (judul + "bahas apa" + deretan video bergaya YouTube yang bisa digeser).
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ClassCard from '../components/ClassCard';
import RelatedVideos from '../components/RelatedVideos';
import StateView from '../components/StateView';
import Thumbnail from '../components/Thumbnail';
import VideoThumb from '../components/VideoThumb';
import { useAuth } from '../context/AuthContext';
import { Api } from '../services/ApiService';
import { colors, fonts, radius } from '../theme';
import { firstName, formatDuration, greeting, initial } from '../utils/format';
import { createRoomForClass } from '../utils/rooms';
import useDebounced from '../utils/useDebounced';

export default function HomeScreen({ navigation }) {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim(), 400);
  const [home, setHome] = useState({ status: 'loading', classes: [], rooms: [], resume: [], error: null });
  const [details, setDetails] = useState({}); // classId -> detail kelas (video + progres)
  const [search, setSearch] = useState({ status: 'idle', items: [], error: null });
  const [refreshing, setRefreshing] = useState(false);
  const [searchTry, setSearchTry] = useState(0);
  const [creating, setCreating] = useState(false);

  const loadHome = useCallback(async () => {
    try {
      // Rekomendasi wajib berhasil; ruang nobar & riwayat boleh gagal tanpa merusak Beranda.
      const [rec, rooms, history] = await Promise.all([
        Api.recommendedClasses(),
        Api.publicRooms().catch(() => null),
        Api.myHistory(10).catch(() => null),
      ]);
      const classes = rec.data.filter((c) => c.videoCount > 0);
      setHome({
        status: 'ready',
        classes,
        rooms: rooms ? rooms.data : [],
        resume: history ? history.data.filter((h) => !h.completed && h.lastSecond > 0) : [],
        error: null,
      });
      // Isi tiap baris (video + progres) dimuat bersamaan; baris yang gagal cukup disembunyikan.
      const results = await Promise.allSettled(classes.map((c) => Api.classDetail(c.id)));
      const next = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') next[classes[i].id] = r.value.data;
      });
      setDetails(next);
    } catch (err) {
      setHome((h) => ({ ...h, status: 'error', error: err.message }));
    }
  }, []);

  // Muat ulang tiap Beranda dibuka lagi, supaya progres & rekomendasi ikut tontonan terbaru.
  useFocusEffect(
    useCallback(() => {
      loadHome();
    }, [loadHome])
  );

  useEffect(() => {
    if (!debounced) {
      setSearch({ status: 'idle', items: [], error: null });
      return undefined;
    }
    let cancelled = false;
    setSearch({ status: 'loading', items: [], error: null });
    Api.searchClasses(debounced)
      .then(({ data }) => !cancelled && setSearch({ status: 'ready', items: data, error: null }))
      .catch((err) => !cancelled && setSearch({ status: 'error', items: [], error: err.message }));
    return () => {
      cancelled = true;
    };
  }, [debounced, searchTry]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadHome();
    setRefreshing(false);
  };

  const openClass = (c) => navigation.navigate('ClassDetail', { id: c.id });
  const watch = (classId, videoId) => navigation.navigate('Player', { classId, videoId });
  const nobar = async (classId) => {
    setCreating(true);
    try {
      const room = await createRoomForClass(classId, 'publik');
      navigation.navigate('Room', { code: room.code });
    } catch (err) {
      Alert.alert('Gagal membuat ruang', err.message);
    } finally {
      setCreating(false);
    }
  };

  const searching = query.trim().length > 0;
  const hero = home.classes[0];
  const heroDetail = hero && details[hero.id];
  const heroVideo = heroDetail && heroDetail.videos.find((v) => v.id === heroDetail.nextVideoId);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={styles.pad}>
          <View style={styles.header}>
            <View>
              <AppText style={{ fontSize: 14, color: colors.muted }}>{greeting()},</AppText>
              <AppText weight="extrabold" style={{ fontSize: 22, letterSpacing: -0.2 }}>
                {firstName(user.name)}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Scan benda" onPress={() => navigation.navigate('Scan')} style={styles.iconBtn}>
                <Feather name="camera" size={20} color={colors.primaryDark} />
              </Pressable>
              <View style={styles.avatar} accessibilityLabel={`Akun ${user.name}`}>
                <AppText weight="extrabold" style={{ color: colors.primaryDark, fontSize: 18 }}>
                  {initial(user.name)}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.searchBox}>
            <Feather name="search" size={20} color={colors.muted} />
            <TextInput
              accessibilityLabel="Cari kelas mini"
              placeholder="Cari kelas mini, mis. batik"
              placeholderTextColor="#8A90A0"
              value={query}
              onChangeText={setQuery}
              returnKeyType="search"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {query ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Hapus pencarian" onPress={() => setQuery('')} hitSlop={10}>
                <Feather name="x" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {searching ? (
          <View style={[styles.pad, { gap: 12 }]}>
            <AppText weight="extrabold" style={styles.h2}>
              Hasil pencarian
            </AppText>
            {search.status === 'loading' || search.status === 'idle' ? <StateView kind="loading" message="Mencari…" compact /> : null}
            {search.status === 'error' ? <StateView kind="error" message={search.error} onRetry={() => setSearchTry((n) => n + 1)} compact /> : null}
            {search.status === 'ready' && search.items.length === 0 ? (
              <>
                <StateView kind="empty" icon="search" message={`Tidak ada kelas mini untuk “${debounced}”.`} compact />
                <RelatedVideos query={debounced} navigation={navigation} />
              </>
            ) : null}
            {search.status === 'ready' ? search.items.map((c) => <ClassCard key={c.id} item={c} layout="row" onPress={() => openClass(c)} />) : null}
          </View>
        ) : (
          <>
            {home.status === 'loading' ? <StateView kind="loading" message="Menyiapkan kelas untukmu…" /> : null}
            {home.status === 'error' ? <StateView kind="error" message={home.error} onRetry={loadHome} /> : null}
            {home.status === 'ready' && home.classes.length === 0 ? <StateView kind="empty" icon="book-open" message="Belum ada kelas mini yang tersedia." /> : null}

            {home.status === 'ready' && hero ? (
              <View style={styles.pad}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Kelas ${hero.title}`} onPress={() => openClass(hero)} style={styles.hero}>
                  <Thumbnail uri={(heroVideo && heroVideo.thumbnailUrl) || hero.thumbnailUrl} style={StyleSheet.absoluteFill} />
                  <View style={styles.heroShade} />
                  <View style={styles.heroBody}>
                    <AppText weight="bold" style={styles.heroLabel}>
                      {hero.reason ? hero.reason.toUpperCase() : `${hero.category.toUpperCase()} · KELAS MINI`}
                    </AppText>
                    <AppText weight="extrabold" style={{ color: colors.white, fontSize: 24, letterSpacing: -0.3 }}>
                      {hero.title}
                    </AppText>
                    {heroDetail && heroDetail.description ? (
                      <AppText numberOfLines={2} style={{ color: '#F3F4F6', fontSize: 13, lineHeight: 18 }}>
                        {heroDetail.description}
                      </AppText>
                    ) : null}
                    <AppText style={{ color: '#E5E7EB', fontSize: 12 }}>
                      {hero.category} · {hero.videoCount} video · {formatDuration(hero.totalDurationSec)}
                    </AppText>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
                      <Button title="▶  Tonton" onPress={() => watch(hero.id, heroDetail ? heroDetail.nextVideoId : undefined)} style={styles.heroBtn} />
                      <Button title="Nobar" variant="outline" onPress={() => nobar(hero.id)} loading={creating} style={styles.heroBtn} />
                    </View>
                  </View>
                </Pressable>
              </View>
            ) : null}

            {home.status === 'ready' && home.resume.length ? (
              <Row title="Lanjutkan nonton" subtitle="Lanjut dari posisi terakhirmu">
                <FlatList
                  horizontal
                  data={home.resume}
                  keyExtractor={(h) => String(h.videoId)}
                  renderItem={({ item }) => (
                    <VideoThumb
                      width={220}
                      video={{ ...item, progress: { percent: item.percent, completed: item.completed } }}
                      subtitle={item.classTitle}
                      onPress={() => watch(item.classId, item.videoId)}
                    />
                  )}
                  ItemSeparatorComponent={Gap}
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rowList}
                />
              </Row>
            ) : null}

            {home.status === 'ready' ? (
              <View style={styles.pad}>
                <Pressable accessibilityRole="button" accessibilityLabel="Scan benda di sekitarmu" onPress={() => navigation.navigate('Scan')} style={styles.scanCta}>
                  <View style={styles.scanIcon}>
                    <Feather name="camera" size={22} color={colors.white} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText weight="extrabold">Scan benda di sekitarmu</AppText>
                    <AppText style={{ fontSize: 13, color: colors.muted }}>Foto roda, canting, atau selokan, temukan kelas mini yang cocok. Bersama LensAjar.</AppText>
                  </View>
                  <Feather name="chevron-right" size={20} color={colors.primary} />
                </Pressable>
              </View>
            ) : null}

            {home.status === 'ready'
              ? home.classes.map((c) => (
                  <ClassRow key={c.id} item={c} detail={details[c.id]} onOpen={() => openClass(c)} onWatch={(v) => watch(c.id, v.id)} />
                ))
              : null}

            {home.status === 'ready' ? (
              <View style={[styles.pad, { gap: 10 }]}>
                <AppText weight="extrabold" style={styles.h2}>
                  Lagi ramai di-nobar
                </AppText>
                {home.rooms.length === 0 ? (
                  <AppText style={{ color: colors.muted }}>Belum ada ruang nobar publik yang aktif.</AppText>
                ) : (
                  home.rooms.slice(0, 5).map((r) => (
                    <View key={r.code} style={styles.room}>
                      <Thumbnail uri={r.video.thumbnailUrl} style={styles.roomThumb} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText weight="bold" numberOfLines={1}>
                          {r.video.title}
                        </AppText>
                        <AppText style={{ fontSize: 13, color: colors.muted }} numberOfLines={1}>
                          {r.memberCount} orang · host {r.host.name}
                        </AppText>
                      </View>
                      <Pressable accessibilityRole="button" accessibilityLabel={`Gabung ruang ${r.video.title}`} onPress={() => navigation.navigate('Room', { code: r.code })} style={styles.joinBtn}>
                        <AppText weight="bold" style={{ color: colors.primary, fontSize: 14 }}>
                          Gabung
                        </AppText>
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const Gap = () => <View style={{ width: 12 }} />;

function Row({ title, subtitle, onPress, children }) {
  const head = (
    <View style={{ flex: 1, gap: 2 }}>
      <AppText weight="extrabold" style={styles.h2}>
        {title}
      </AppText>
      {subtitle ? (
        <AppText numberOfLines={2} style={{ fontSize: 13, color: colors.muted, lineHeight: 18 }}>
          {subtitle}
        </AppText>
      ) : null}
    </View>
  );
  return (
    <View style={{ gap: 10 }}>
      {onPress ? (
        <Pressable accessibilityRole="button" onPress={onPress} style={[styles.pad, styles.rowHead]}>
          {head}
          <Feather name="chevron-right" size={20} color={colors.muted} />
        </Pressable>
      ) : (
        <View style={styles.pad}>{head}</View>
      )}
      {children}
    </View>
  );
}

/** Satu baris Netflix: kelas mini + "bahas apa" + video-videonya. */
function ClassRow({ item, detail, onOpen, onWatch }) {
  const meta = `${item.category} · ${item.videoCount} video · ${formatDuration(item.totalDurationSec)}`;
  return (
    <Row title={item.title} subtitle={detail && detail.description ? detail.description : meta} onPress={onOpen}>
      <View style={[styles.pad, { flexDirection: 'row', gap: 8, marginTop: -4 }]}>
        <View style={styles.chip}>
          <AppText weight="bold" style={{ fontSize: 11, color: colors.primaryDark }}>
            {meta}
          </AppText>
        </View>
        {item.reason && item.reason !== 'Kelas populer' ? (
          <View style={[styles.chip, { backgroundColor: colors.surface }]}>
            <AppText weight="semibold" style={{ fontSize: 11, color: colors.muted }}>
              {item.reason}
            </AppText>
          </View>
        ) : null}
      </View>
      {detail ? (
        <FlatList
          horizontal
          data={detail.videos}
          keyExtractor={(v) => String(v.id)}
          renderItem={({ item: v, index }) => <VideoThumb video={v} subtitle={`Video ${index + 1} dari ${detail.videos.length}`} onPress={() => onWatch(v)} />}
          ItemSeparatorComponent={Gap}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rowList}
        />
      ) : (
        <View style={[styles.rowList, { flexDirection: 'row', gap: 12 }]}>
          {[0, 1].map((i) => (
            <View key={i} style={styles.skeleton} />
          ))}
        </View>
      )}
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { paddingTop: 12, paddingBottom: 32, gap: 24 },
  pad: { paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  searchBox: { height: 48, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  h2: { fontSize: 18 },
  hero: { height: 300, borderRadius: radius.lg, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: colors.coverFallback },
  heroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,17,17,0.55)' },
  heroBody: { padding: 16, gap: 4 },
  heroLabel: { color: '#FED7AA', fontSize: 11, letterSpacing: 0.6 },
  heroBtn: { flex: 1, minHeight: 44 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowList: { paddingHorizontal: 20 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.primaryTint },
  skeleton: { width: 240, height: 135, borderRadius: radius.md, backgroundColor: colors.surface },
  scanCta: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.primaryTint },
  scanIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg },
  roomThumb: { width: 52, height: 52, borderRadius: 12 },
  joinBtn: { height: 40, minWidth: 72, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
