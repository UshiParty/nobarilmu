// Ruang nobar: semua anggota menonton video yang sama secara sinkron.
// - Video diputar langsung dari YouTube di tiap HP; server hanya meneruskan perintah kecil lewat WebSocket.
// - Hanya pemegang remote yang mengendalikan (putar/jeda/geser/ganti video); remote bisa dioper.
// - Kuis Live: soal tampil otomatis saat video host sampai di detiknya (atau host menampilkan manual);
//   peserta menjawab sekali; hasil + kunci diumumkan.
// - Diskusi: pertanyaan pemantik dari PahamIn (kelompok Nadine) yang bisa dikirim ke chat.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import AppText from '../components/AppText';
import Button from '../components/Button';
import ScreenHeader from '../components/ScreenHeader';
import SourceBadge from '../components/SourceBadge';
import StateView from '../components/StateView';
import VideoPlayer from '../components/VideoPlayer';
import { useAuth } from '../context/AuthContext';
import { Api, Integration, getAuthToken } from '../services/ApiService';
import RoomSocket from '../services/RoomSocket';
import { colors, fonts, radius } from '../theme';
import { formatTime } from '../utils/format';
import { expectedPosition, needsSeek } from '../utils/sync';

const REACTIONS = ['👍', '😂', '😮', '👏', '❤️', '🤔'];
const CONN_LABEL = {
  connecting: 'Menyambung…',
  reconnecting: 'Koneksi terputus, menyambung ulang…',
  failed: 'Tidak bisa tersambung ke ruang.',
};

export default function RoomScreen({ navigation, route }) {
  const code = route.params.code;
  const { user } = useAuth();
  const [load, setLoad] = useState({ status: 'loading', error: null });
  const [room, setRoom] = useState(null);
  const [conn, setConn] = useState('connecting');
  const [play, setPlay] = useState(false);
  const [position, setPosition] = useState(0);
  const [videos, setVideos] = useState([]);
  const [classTitle, setClassTitle] = useState('');
  // Pertanyaan pemantik diskusi dari PahamIn (kelompok Nadine), lewat layanan integrasi.
  const [discussion, setDiscussion] = useState({ status: 'loading', data: null, error: null });
  const [tab, setTab] = useState('chat');
  const [chat, setChat] = useState([]);
  const [message, setMessage] = useState('');
  const [floating, setFloating] = useState([]);
  const [banner, setBanner] = useState(null);
  const [quiz, setQuiz] = useState(null); // { quiz, myChoice, answered, result }
  const [connectTry, setConnectTry] = useState(0);

  const socketRef = useRef(null);
  const playerRef = useRef(null);
  const playbackRef = useRef(null);
  const roomRef = useRef(null);
  const bannerTimer = useRef(null);
  const lastProgressSave = useRef(0);
  // Host: soal Kuis Live yang menunggu detiknya, dan yang sudah dicoba ditampilkan otomatis.
  const [pendingQuizzes, setPendingQuizzes] = useState([]);
  const autoStarted = useRef(new Set());

  roomRef.current = room;
  const isHost = !!room && room.host.id === user.id;
  const isHolder = !!room && room.remoteHolder.id === user.id;

  const showBanner = (text) => {
    setBanner(text);
    clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 4000);
  };

  /** Samakan pemutar dengan status server bila selisihnya > 1,5 detik. */
  const sync = useCallback(async () => {
    const pb = playbackRef.current;
    const r = roomRef.current;
    if (!pb || !r || !playerRef.current) return;
    const target = expectedPosition(pb, Date.now(), socketRef.current ? socketRef.current.offsetMs : 0, r.video.durationSec);
    const current = await playerRef.current.getCurrentTime().catch(() => null);
    if (current === null || needsSeek(current, target)) playerRef.current.seekTo(target, true);
    setPosition(current ?? target);
  }, []);

  const applyPlayback = useCallback(
    (pb) => {
      playbackRef.current = pb;
      setPlay(pb.playback === 'playing');
      sync();
    },
    [sync]
  );

  const applyRoom = useCallback(
    (snap, { withPlayback = false } = {}) => {
      setRoom(snap);
      roomRef.current = snap;
      if (withPlayback) applyPlayback({ playback: snap.playback, positionSec: snap.positionSec, serverTime: snap.serverTime });
      if (snap.activeQuiz) {
        setQuiz((q) => (q && q.quiz.id === snap.activeQuiz.id ? q : { quiz: snap.activeQuiz, myChoice: snap.activeQuiz.myChoice ?? null, answered: 0, result: null }));
      }
    },
    [applyPlayback]
  );

  const onMessage = useCallback(
    (msg) => {
      switch (msg.type) {
        case 'state':
          return applyRoom(msg.room, { withPlayback: true });
        case 'remote':
        case 'presence':
          return applyRoom(msg.room);
        case 'playback':
          return applyPlayback(msg);
        case 'chat':
          return setChat((c) => [...c.slice(-49), { id: `${msg.at}-${msg.by.id}`, ...msg }]);
        case 'reaction': {
          const id = `${Date.now()}-${Math.random()}`;
          setFloating((f) => [...f.slice(-5), { id, emoji: msg.emoji, name: msg.by.name }]);
          setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 2500);
          return undefined;
        }
        case 'quiz':
          return setQuiz({ quiz: msg.quiz, myChoice: null, answered: 0, result: null });
        case 'quizProgress':
          return setQuiz((q) => (q && q.quiz.id === msg.quizId ? { ...q, answered: msg.answered } : q));
        case 'quizResult':
          return setQuiz((q) => ({ quiz: msg.quiz, myChoice: q && q.quiz.id === msg.quiz.id ? q.myChoice : null, answered: msg.quiz.results.answered, result: msg.quiz }));
        case 'closed':
          Alert.alert('Ruang ditutup', 'Host sudah menutup ruang nobar ini.');
          return navigation.goBack();
        case 'error':
          return showBanner(msg.message);
        default:
          return undefined;
      }
    },
    [applyPlayback, applyRoom, navigation]
  );

  // Gabung lewat REST (memastikan kode benar & jadi anggota), lalu sambung WebSocket.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoad({ status: 'loading', error: null });
      try {
        const { data } = await Api.joinRoom(code);
        if (cancelled) return;
        applyRoom(data, { withPlayback: true });
        setLoad({ status: 'ready', error: null });
        socketRef.current = new RoomSocket(data.code, getAuthToken(), { onMessage, onStatus: setConn });
        if (data.classId) {
          Api.classDetail(data.classId)
            .then(({ data: c }) => {
              if (cancelled) return;
              setVideos(c.videos);
              setClassTitle(c.title);
            })
            .catch(() => {});
          if (Integration.isConfigured()) {
            Integration.discussion(data.classId)
              .then(({ data: d }) => !cancelled && setDiscussion({ status: 'ready', data: d, error: null }))
              .catch((err) => !cancelled && setDiscussion({ status: 'error', data: null, error: err.message }));
          } else {
            setDiscussion({ status: 'error', data: null, error: 'Layanan integrasi belum diatur (EXPO_PUBLIC_INTEGRATION_URL).' });
          }
        } else {
          setDiscussion({ status: 'ready', data: { status: 'empty', questions: [] }, error: null });
        }
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', error: err.status === 404 ? 'Ruang tidak ditemukan atau sudah ditutup.' : err.message });
      }
    })();
    return () => {
      cancelled = true;
      if (socketRef.current) socketRef.current.close();
      socketRef.current = null;
      clearTimeout(bannerTimer.current);
    };
  }, [code, connectTry, applyRoom, onMessage]);

  // Host: muat soal yang masih "siap" setiap kembali ke ruang (mis. sesudah membuat soal di layar Kuis Live).
  const isHostNow = !!room && room.host.id === user.id;
  const loadPending = useCallback(async () => {
    try {
      const { data } = await Api.quizzes(code);
      setPendingQuizzes(data.filter((q) => q.status === 'siap'));
    } catch {
      // gagal memuat tidak menghalangi nobar; host masih bisa menampilkan manual
    }
  }, [code]);
  useFocusEffect(
    useCallback(() => {
      if (isHostNow && load.status === 'ready') loadPending();
    }, [isHostNow, load.status, loadPending])
  );

  // Host: tampilkan kuis otomatis saat video sampai di detik yang ditentukan. Server lalu menjeda
  // video dan mengirim soal ke semua anggota. Hanya HP host yang memicu, jadi tidak ada dobel.
  useEffect(() => {
    if (!isHostNow || !play || !room) return undefined;
    const due = pendingQuizzes.filter((q) => q.videoId === room.video.id && !autoStarted.current.has(q.id));
    if (!due.length) return undefined;
    const t = setInterval(async () => {
      if (quiz && !quiz.result) return; // masih ada kuis yang tampil
      const cur = await playerRef.current?.getCurrentTime().catch(() => null);
      if (typeof cur !== 'number') return;
      const next = due.find((q) => q.atSecond <= cur + 0.5 && !autoStarted.current.has(q.id));
      if (!next) return;
      autoStarted.current.add(next.id);
      try {
        await Api.startQuiz(code, next.id);
        setPendingQuizzes((list) => list.filter((q) => q.id !== next.id));
      } catch (err) {
        showBanner(`Kuis otomatis gagal ditampilkan: ${err.message}`);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [isHostNow, play, room, pendingQuizzes, quiz, code]);

  // Koreksi selisih berkala + simpan progres belajar selama video diputar.
  useEffect(() => {
    if (!play) return undefined;
    const t = setInterval(() => {
      sync();
      const r = roomRef.current;
      const now = Date.now();
      if (r && now - lastProgressSave.current > 15000) {
        lastProgressSave.current = now;
        playerRef.current
          ?.getCurrentTime()
          .then((sec) => Api.saveProgress(r.video.id, sec))
          .catch(() => {});
      }
    }, 4000);
    return () => clearInterval(t);
  }, [play, sync]);

  const send = (msg) => {
    if (!socketRef.current || !socketRef.current.send(msg)) showBanner('Belum tersambung ke ruang, tunggu sebentar.');
  };

  const currentTime = async () => (await playerRef.current?.getCurrentTime().catch(() => null)) ?? position;

  const togglePlay = async () => send({ type: play ? 'pause' : 'play', positionSec: await currentTime() });
  const seekBy = (deltaSec) => send({ type: 'seekBy', deltaSec });
  const videoIndex = room ? videos.findIndex((v) => v.id === room.video.id) : -1;
  const nextVideo = videoIndex >= 0 ? videos[videoIndex + 1] : null;

  const passRemote = (member) =>
    Alert.alert('Oper remote?', `${member.name} akan mengendalikan video untuk semua.`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Oper',
        onPress: () => Api.passRemote(code, member.id).catch((err) => showBanner(err.message)),
      },
    ]);

  const closeRoom = () =>
    Alert.alert('Tutup ruang?', 'Semua anggota akan keluar dari ruang ini.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Tutup ruang',
        style: 'destructive',
        onPress: () => Api.closeRoom(code).catch((err) => showBanner(err.message)),
      },
    ]);

  const sendChat = () => {
    const text = message.trim();
    if (!text) return;
    if (text.length > 200) return showBanner('Chat maksimal 200 karakter.');
    send({ type: 'chat', text });
    setMessage('');
  };

  const answer = async (choice) => {
    if (!quiz || quiz.myChoice !== null) return;
    setQuiz((q) => ({ ...q, myChoice: choice }));
    try {
      await Api.answerQuiz(code, quiz.quiz.id, choice);
    } catch (err) {
      setQuiz((q) => ({ ...q, myChoice: err.status === 409 ? q.myChoice : null }));
      showBanner(err.message);
    }
  };

  const endQuiz = async () => {
    try {
      await Api.endQuiz(code, quiz.quiz.id);
    } catch (err) {
      showBanner(err.message);
    }
  };

  if (load.status !== 'ready' || !room) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScreenHeader title={`Ruang ${code}`} onBack={() => navigation.goBack()} />
        <StateView
          kind={load.status === 'error' ? 'error' : 'loading'}
          message={load.status === 'error' ? load.error : 'Masuk ke ruang nobar…'}
          onRetry={() => setConnectTry((n) => n + 1)}
        />
      </SafeAreaView>
    );
  }

  const startSec = expectedPosition(playbackRef.current || room, Date.now(), 0, room.video.durationSec);
  const nextQuiz = pendingQuizzes
    .filter((q) => q.videoId === room.video.id && !autoStarted.current.has(q.id))
    .sort((a, b) => a.atSecond - b.atSecond)[0];
  const online = room.members.filter((m) => m.online).length;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScreenHeader
        title={`Ruang ${room.code}`}
        onBack={() => navigation.goBack()}
        right={
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <IconBtn icon="share-2" label="Bagikan kode ruang" onPress={() => Share.share({ message: `Yuk nobar di NobarIlmu! Kode ruang: ${room.code}` })} />
            {isHost ? (
              <IconBtn
                icon="help-circle"
                label="Kuis Live"
                onPress={() => navigation.navigate('QuizBuilder', { code: room.code, videoId: room.video.id, durationSec: room.video.durationSec, positionSec: Math.floor(position), classTitle })}
              />
            ) : null}
            {isHost ? <IconBtn icon="power" label="Tutup ruang" onPress={closeRoom} color={colors.error} /> : null}
          </View>
        }
      />

      {conn !== 'open' ? (
        <View style={[styles.connBar, conn === 'failed' && { backgroundColor: colors.dangerBg }]}>
          <AppText weight="semibold" style={{ fontSize: 13, flex: 1, color: conn === 'failed' ? colors.dangerText : colors.warnText }}>
            {CONN_LABEL[conn] || 'Menyambung…'}
          </AppText>
          {conn === 'failed' ? (
            <Pressable accessibilityRole="button" onPress={() => setConnectTry((n) => n + 1)} hitSlop={8}>
              <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
                Coba lagi
              </AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View>
        <VideoPlayer key={room.video.id} ref={playerRef} youtubeId={room.video.youtubeId} play={play} startSec={startSec} controls={false} onReady={sync} />
        <View style={styles.floatWrap} pointerEvents="none">
          {floating.map((f) => (
            <AppText key={f.id} style={{ fontSize: 28 }} accessibilityLabel={`${f.name} bereaksi ${f.emoji}`}>
              {f.emoji}
            </AppText>
          ))}
        </View>
      </View>

      <View style={styles.infoBar}>
        <AppText weight="bold" numberOfLines={1} style={{ fontSize: 15 }}>
          {room.video.title}
        </AppText>
        <AppText style={{ fontSize: 12, color: colors.muted }}>
          {formatTime(position)} / {formatTime(room.video.durationSec)} · {online} online ·{' '}
          {isHolder ? 'kamu pegang remote' : `remote: ${room.remoteHolder.name}`}
          {isHost && nextQuiz ? ` · kuis otomatis di ${formatTime(nextQuiz.atSecond)}` : ''}
        </AppText>
      </View>

      {isHolder ? (
        <View style={styles.controls}>
          <IconBtn icon="rotate-ccw" label="Mundur 10 detik" onPress={() => seekBy(-10)} big />
          <Pressable accessibilityRole="button" accessibilityLabel={play ? 'Jeda' : 'Putar'} onPress={togglePlay} style={styles.playBtn}>
            <Feather name={play ? 'pause' : 'play'} size={26} color={colors.white} />
          </Pressable>
          <IconBtn icon="rotate-cw" label="Maju 10 detik" onPress={() => seekBy(10)} big />
          <IconBtn icon="skip-forward" label="Video berikutnya" onPress={() => nextVideo && send({ type: 'changeVideo', videoId: nextVideo.id })} big disabled={!nextVideo} />
        </View>
      ) : null}

      {banner ? (
        <View style={styles.banner} accessibilityLiveRegion="polite">
          <AppText weight="medium" style={{ color: colors.dangerText, fontSize: 13 }}>
            {banner}
          </AppText>
        </View>
      ) : null}

      <View style={styles.reactions}>
        {REACTIONS.map((e) => (
          <Pressable key={e} accessibilityRole="button" accessibilityLabel={`Reaksi ${e}`} onPress={() => send({ type: 'reaction', emoji: e })} style={styles.reaction}>
            <AppText style={{ fontSize: 20 }}>{e}</AppText>
          </Pressable>
        ))}
      </View>

      <View style={styles.tabs}>
        {[
          ['chat', 'Chat'],
          ['diskusi', 'Diskusi'],
          ['members', `Anggota (${room.members.length})`],
        ].map(([key, label]) => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}>
            <AppText weight="bold" style={{ color: tab === key ? colors.primary : colors.muted, fontSize: 14 }}>
              {label}
            </AppText>
          </Pressable>
        ))}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={8}>
        {tab === 'chat' ? (
          <>
            <FlatList
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 12, gap: 8 }}
              data={[...chat].reverse()}
              inverted
              keyExtractor={(m) => m.id}
              ListEmptyComponent={<AppText style={{ color: colors.muted, textAlign: 'center', transform: [{ scaleY: -1 }] }}>Belum ada chat. Sapa teman nobarmu!</AppText>}
              renderItem={({ item }) => (
                <View style={[styles.bubble, item.by.id === user.id && styles.bubbleMine]}>
                  <AppText weight="bold" style={{ fontSize: 12, color: colors.primaryDark }}>
                    {item.by.id === user.id ? 'Kamu' : item.by.name}
                  </AppText>
                  <AppText style={{ fontSize: 14 }}>{item.text}</AppText>
                </View>
              )}
            />
            <View style={styles.chatBar}>
              <TextInput
                accessibilityLabel="Tulis chat"
                placeholder="Tulis chat…"
                placeholderTextColor="#8A90A0"
                value={message}
                onChangeText={setMessage}
                maxLength={200}
                returnKeyType="send"
                onSubmitEditing={sendChat}
                style={styles.chatInput}
              />
              <Pressable accessibilityRole="button" accessibilityLabel="Kirim chat" onPress={sendChat} style={styles.sendBtn}>
                <Feather name="send" size={18} color={colors.white} />
              </Pressable>
            </View>
          </>
        ) : tab === 'diskusi' ? (
          <DiscussionTab
            state={discussion}
            onSend={(q) => {
              send({ type: 'chat', text: `💬 ${q}`.slice(0, 200) });
              setTab('chat');
            }}
          />
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16, gap: 4 }}>
            {room.members.map((m) => (
              <View key={m.id} style={styles.member}>
                <View style={[styles.dot, { backgroundColor: m.online ? '#16A34A' : colors.border }]} />
                <AppText weight="semibold" style={{ flex: 1 }} numberOfLines={1}>
                  {m.name}
                  {m.id === user.id ? ' (kamu)' : ''}
                </AppText>
                {m.id === room.host.id ? <Tag text="Host" /> : null}
                {m.id === room.remoteHolder.id ? <Tag text="Remote" /> : null}
                {(isHolder || isHost) && m.id !== room.remoteHolder.id && m.online ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Oper remote ke ${m.name}`} onPress={() => passRemote(m)} hitSlop={6}>
                    <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
                      Oper remote
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <QuizModal quiz={quiz} isHost={isHost} online={online} onAnswer={answer} onEnd={endQuiz} onClose={() => setQuiz(null)} />
    </SafeAreaView>
  );
}

/** Bahan diskusi dari PahamIn: pertanyaan pemantik yang bisa dikirim ke chat ruang. */
function DiscussionTab({ state, onSend }) {
  if (state.status === 'loading') return <StateView kind="loading" message="Mengambil bahan diskusi…" compact />;
  if (state.status === 'error') return <StateView kind="error" message={state.error} compact />;
  const d = state.data;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
      {d.source ? <SourceBadge source={d.source} mode={d.mode} status={d.status} /> : null}
      {d.status === 'unavailable' ? <AppText style={{ color: colors.muted }}>{d.message}</AppText> : null}
      {d.status === 'empty' ? <AppText style={{ color: colors.muted }}>Belum ada bahan diskusi untuk topik kelas ini.</AppText> : null}
      {d.questions.length ? (
        <AppText style={{ color: colors.muted, fontSize: 13 }}>
          Pertanyaan pemantik{d.topic ? ` tentang "${d.topic}"` : ''}. Ketuk "Kirim" untuk melemparnya ke chat ruang.
        </AppText>
      ) : null}
      {d.questions.map((q) => (
        <View key={q} style={styles.question}>
          <AppText style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{q}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={`Kirim ke chat: ${q}`} onPress={() => onSend(q)} hitSlop={6}>
            <AppText weight="bold" style={{ color: colors.primary, fontSize: 13 }}>
              Kirim
            </AppText>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

function QuizModal({ quiz, isHost, online, onAnswer, onEnd, onClose }) {
  if (!quiz) return null;
  const q = quiz.result || quiz.quiz;
  const done = !!quiz.result;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={done ? onClose : undefined}>
      <View style={styles.modalBg}>
        <View style={styles.modal}>
          <AppText weight="bold" style={{ color: colors.primaryDark, fontSize: 12, letterSpacing: 0.5 }}>
            KUIS LIVE{q.source === 'ai' ? ' · soal dari LensAjar (kelompok Dita), diperiksa host' : ''}
          </AppText>
          <AppText weight="extrabold" style={{ fontSize: 18 }}>
            {q.question}
          </AppText>
          <View style={{ gap: 8 }}>
            {q.options.map((opt, i) => {
              const correct = done && i === q.correctIndex;
              const mine = quiz.myChoice === i;
              const count = done ? q.results.counts[i] : null;
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityState={{ selected: mine, disabled: done || isHost || quiz.myChoice !== null }}
                  disabled={done || isHost || quiz.myChoice !== null}
                  onPress={() => onAnswer(i)}
                  style={[styles.option, mine && styles.optionMine, correct && styles.optionCorrect]}
                >
                  <AppText weight="semibold" style={{ flex: 1 }}>
                    {String.fromCharCode(65 + i)}. {opt}
                  </AppText>
                  {correct ? <Feather name="check-circle" size={18} color={colors.successText} /> : null}
                  {count !== null ? <AppText style={{ fontSize: 12, color: colors.muted }}>{count} org</AppText> : null}
                </Pressable>
              );
            })}
          </View>

          {!done && isHost ? (
            <>
              <AppText style={{ color: colors.muted }}>
                {quiz.answered} dari {Math.max(online - 1, 0)} peserta sudah menjawab.
              </AppText>
              <Button title="Akhiri & tampilkan jawaban" onPress={onEnd} />
            </>
          ) : null}
          {!done && !isHost ? (
            <AppText style={{ color: colors.muted }}>{quiz.myChoice === null ? 'Pilih satu jawaban.' : 'Jawabanmu terkirim. Tunggu host menampilkan jawaban.'}</AppText>
          ) : null}
          {done ? (
            <>
              <AppText weight="semibold">
                {q.results.correct} dari {q.results.answered} menjawab benar.
                {!isHost && quiz.myChoice !== null ? (quiz.myChoice === q.correctIndex ? ' Jawabanmu benar!' : ' Jawabanmu belum tepat.') : ''}
              </AppText>
              {q.explanation ? <AppText style={{ color: colors.muted, lineHeight: 20 }}>{q.explanation}</AppText> : null}
              <Button title="Lanjut nonton" onPress={onClose} />
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function IconBtn({ icon, label, onPress, color = colors.ink, big, disabled }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [{ width: big ? 52 : 40, height: big ? 52 : 40, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Feather name={icon} size={big ? 24 : 20} color={color} />
    </Pressable>
  );
}

function Tag({ text }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.primaryTint }}>
      <AppText weight="bold" style={{ fontSize: 11, color: colors.primaryDark }}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  connBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warnBg },
  floatWrap: { position: 'absolute', right: 12, bottom: 8, alignItems: 'flex-end', gap: 2 },
  infoBar: { paddingHorizontal: 16, paddingTop: 10, gap: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingVertical: 6 },
  playBtn: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  banner: { marginHorizontal: 16, marginTop: 6, padding: 10, borderRadius: radius.sm, backgroundColor: colors.dangerBg },
  reactions: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  reaction: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.line, marginTop: 8 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  bubble: { alignSelf: 'flex-start', maxWidth: '85%', padding: 10, borderRadius: radius.md, backgroundColor: colors.surface, gap: 2 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.primaryTint },
  chatBar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: colors.line },
  chatInput: { flex: 1, height: 44, borderRadius: radius.pill, backgroundColor: colors.surface, paddingHorizontal: 16, fontFamily: fonts.regular, fontSize: 15, color: colors.ink },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  question: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: colors.white, borderRadius: radius.lg, padding: 20, gap: 14 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border },
  optionMine: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  optionCorrect: { borderColor: colors.successText, backgroundColor: colors.successBg },
});
