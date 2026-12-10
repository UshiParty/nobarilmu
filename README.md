# README

# NobarIlmu Core Service

Microservice inti **NobarIlmu**, layanan belajar dari video pendek pilihan yang bisa ditonton bersama.
Tugas Besar II3160 Teknologi Sistem Terintegrasi × II3140 Pengembangan Aplikasi Web & Mobile, kelas **K02**.

|  |  |
| --- | --- |
| **Base URL** | `https://kelompokFarizRiko.stei.site/api` |
| **Dokumentasi interaktif (Swagger)** | `https://kelompokFarizRiko.stei.site/api/docs` |
| **Kontrak OpenAPI** | `https://kelompokFarizRiko.stei.site/api/openapi.yaml` |
| **Realtime nobar** | `wss://kelompokFarizRiko.stei.site/ws/rooms/{KODE}?token={JWT}` |
| **Layanan integrasi (Tugas 3)** | `https://easter-hybrid-barriers-minister.trycloudflare.com/api` (berjalan di laptop lewat Cloudflare quick tunnel, aktif selama layanan dijalankan; folder `integration-service/`, lihat `integration-service/README.txt`) |
| **Repositori** | `https://github.com/UshiParty/nobarilmu` (folder `backend/`) |
| **Anggota** | 18224028 Muhammad Fariz Difa'urrahman<br>18224108 Riko Satriya Giovanni |

### Catatan tentang URL layanan integrasi

Sesuai aturan tugas, STB hanya menjalankan microservice inti, sehingga layanan integrasi (Tugas 3) berjalan di laptop anggota kelompok. Laptop tidak punya alamat publik, jadi layanan dibuka ke internet dengan **Cloudflare quick tunnel** (`cloudflared tunnel --url http://localhost:4000`), yang memberi alamat `https://<acak>.trycloudflare.com`.

- Alamat quick tunnel **acak dan berganti setiap tunnel dijalankan ulang** (misalnya setelah laptop dimatikan, terminal `cloudflared` ditutup, atau koneksi terputus lama).
- Layanan hanya bisa diakses **selama laptop menyala** dan dua proses berjalan: `npm start` di `integration-service/` dan `cloudflared`.
- Alamat yang berlaku saat ini ditulis di tabel di atas dan di `integration-service/README.txt`, dan sama dengan `EXPO_PUBLIC_INTEGRATION_URL` di `app/eas.json`.
- Karena alamat itu tertanam di APK saat build, **jika alamatnya berganti**, URL di README dan `app/eas.json` harus diperbarui, lalu APK di-build ulang (`eas build -p android --profile preview`).
- Microservice inti di STB (`https://kelompokFarizRiko.stei.site/api`) **tidak terpengaruh**: alamatnya tetap dan selalu aktif.

Cek apakah layanan integrasi sedang aktif: `curl https://<alamat-tunnel>/api/health`. Jika aktif, balasannya `"status":"ok"`.

---

## 1. Arsitektur

```
 Aplikasi mobile (React Native)        Kelompok lain (server ke server)
   Authorization: Bearer <JWT>                X-API-Key: <key>
              │                                     │
              └──────────────┬──────────────────────┘
                             ▼  HTTPS / WSS
              Cloudflare Tunnel  (kelompokFarizRiko.stei.site)   ← tanpa membuka port di STB
                             │
  ┌──────────────────────────┼───────────────── STB kelompok (Docker) ─────┐
  │                          ▼                                              │
  │   tunnel (cloudflared) ──► gateway (Nginx 1.28)                         │
  │                             • /api/*  → REST, rate limit 10 req/s/IP    │
  │                             • /ws/*   → WebSocket nobar                 │
  │                             ▼                                           │
  │                     core-service (Node.js 22 + Express)                 │
  │                       ├─ Identitas & Akses  (JWT, peran, API key)       │
  │                       ├─ Katalog            (kelas mini, sumbangan)     │
  │                       ├─ Catatan Detik      (catatan, like, moderasi)   │
  │                       ├─ Belajar            (progres, riwayat, rekom.)  │
  │                       └─ Nobar              (ruang, remote, WebSocket)  │
  │                             ▼                                           │
  │                     SQLite (volume nobarilmu-data, tidak ada port DB)   │
  └─────────────────────────────────────────────────────────────────────────┘

  Video TIDAK lewat STB: setiap HP memutar video langsung dari pemutar YouTube resmi.
  STB hanya menyimpan data dan meneruskan perintah sinkron (play/pause/detik) berukuran kecil.

  Layanan integrasi (laptop / server lain, BUKAN STB)  ── integration-service/
     ├─ LensAjar (kelompok Dita)          → Scan benda, soal Kuis Live, "Coba di sekitarmu"
     ├─ PahamIn (kelompok Nadine)         → "Diskusi" di Ruang Nobar, "Uji pahammu" di Detail Kelas
     └─ Wikipedia                         → ringkasan topik kelas mini
```

| Kontainer | Image | Batas memori | Batas CPU | Port |
| --- | --- | --- | --- | --- |
| `core-service` | build `./core-service` (node:22-alpine) | 256 MB | 0.5 | internal 3000 |
| `gateway` | `nginx:1.28-alpine` | 64 MB | 0.25 | `127.0.0.1:8080` (tes lokal saja) |
| `tunnel` | `cloudflare/cloudflared` | 64 MB | 0.25 | – |

Semua kontainer memakai `restart: unless-stopped`, jadi hidup lagi sendiri setelah listrik padam.

### Bounded context → folder kode

Struktur kode mengikuti rancangan DDD di makalah Tugas 1.

| Bounded context | Jenis subdomain | Folder | Aturan domain yang dijaga |
| --- | --- | --- | --- |
| Katalog | Core (Kurasi Kelas Mini), Supporting (Sumbangan Video) | `src/contexts/katalog` | Video sumbangan baru tampil setelah disetujui kurator; kurator tidak boleh meninjau sumbangannya sendiri |
| Catatan Detik | Core | `src/contexts/catatan` | Detik catatan harus di dalam durasi video; teks 3–200 karakter; hanya kurator yang memoderasi |
| Nobar | Core (Ruang Nobar, Kuis Live) | `src/contexts/nobar` | Hanya pemegang remote yang boleh mengendalikan video; remote hanya bisa dioper ke anggota; hanya host yang menutup ruang dan mengatur kuis; satu kuis tampil pada satu waktu; tiap anggota menjawab sekali; kunci baru dikirim setelah kuis selesai |
| Eksternal (ACL) | Supporting | `integration-service/src/adapters` (di luar STB) | Data kelompok lain (LensAjar, PahamIn) diterjemahkan ke model NobarIlmu; kalau mereka mati, aplikasi tetap jalan |
| Belajar | Supporting (Progres, Rekomendasi Minat) | `src/contexts/belajar`, `katalog` | Video selesai bila ditonton ≥ 90% durasi |
| Identitas & Akses | Generic | `src/contexts/identitas`, `src/shared/auth.js` | Sandi disimpan sebagai hash bcrypt; peran `user` / `kurator`; 1 API key per kelompok |

Catatan Detik, Nobar, dan Belajar hanya menyimpan `videoId` dari Katalog (pola customer–supplier, Katalog sebagai hulu).

---

## 2. Cara mendapat akses

| Siapa | Cara | Header |
| --- | --- | --- |
| Pengguna aplikasi | Daftar (`POST /auth/register`) atau login (`POST /auth/login`) → dapat `token` | `Authorization: Bearer <token>` |
| Kelompok lain | Minta API key ke kontak di bawah (sebutkan nama kelompok). Key hanya dikirim sekali. | `X-API-Key: <key>` |

**Akun uji** (sandi dibagikan lewat kontak di bawah, tidak ditulis di repo):

| Email | Peran |
| --- | --- |
| `riko@nobarilmu.test` | user |
| `fariz@nobarilmu.test` | user (belum memilih minat) |
| `kurator@nobarilmu.test` | kurator |

**Kontak**

| Kelompok (API Registry) | Layanan | Perwakilan |
| --- | --- | --- |
| `k02-kelompokFarizRiko` (kami) | NobarIlmu | 18224108 Riko Satriya Giovanni, 18224028 Muhammad Fariz Difa'urrahman |
| `k02-imut` | LensAjar | 18224026 M. B. Adyanti Narandita, 18224054 Kayla Fiyaza Nawal Zaghbi |
| `k02-SakitKepala` | PahamIn / Uji Paham Belajar | 18224012 Nadine Arindy Octavia, 18224080 Anisa Aulia Alhaqi |

Permintaan API key dan akun uji disampaikan ke perwakilan kelompok kami. Bug pada API dilaporkan lewat GitHub Issue di repositori ini.

---

## 3. Daftar endpoint

Semua path di bawah diawali `https://kelompokFarizRiko.stei.site/api`.
Keterangan auth: **–** publik · **JWT** login · **Key** JWT atau API key · **Kurator** JWT dengan peran kurator.

### Sistem

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| GET | `/health` | – | Cek layanan hidup |
| GET | `/docs` | – | Swagger UI |
| GET | `/openapi.yaml` | – | Kontrak OpenAPI 3.0 |

### Identitas & Akses

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| GET | `/interests` | – | Daftar minat yang bisa dipilih |
| POST | `/auth/register` | – | Daftar akun (nama, email, sandi ≥ 8) |
| POST | `/auth/login` | – | Login, mendapat token JWT (berlaku 7 hari) |
| GET | `/users/me` | JWT | Profil pengguna (`needsOnboarding` = belum pilih minat) |
| PUT | `/users/me/interests` | JWT | Simpan minat (minimal 1) |
| POST | `/api-keys` | Kurator | Buat API key untuk kelompok lain |
| GET | `/api-keys` | Kurator | Daftar API key |
| DELETE | `/api-keys/{id}` | Kurator | Cabut API key |

### Katalog

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| GET | `/classes?q=&category=&tag=` | Key | Daftar / cari kelas mini (`tag` = tag persis, dipakai kelompok scan benda) |
| POST | `/classes` | Kurator | Buat kelas mini baru (judul, kategori, tag, deskripsi) |
| GET | `/classes/recommended` | JWT | Rekomendasi dari minat + riwayat |
| GET | `/classes/{id atau slug}` | Key | Detail kelas + daftar video (+ progres bila login) |
| GET | `/videos/related?q=&topic=&limit=` | Key | Video terkait benda/topik untuk kelompok scan benda (LensAjar): `curated` = video kelas mini yang sudah dikurasi, `youtube` = hasil YouTube berlabel belum dikurasi |
| GET | `/videos/{id}` | Key | Detail video |
| POST | `/videos` | JWT | Sumbang video YouTube (status `menunggu`) ke kelas (`classId`) atau sebagai **topik baru** (`proposedTopic`) |
| GET | `/videos/submissions/mine` | JWT | Status video yang saya sumbang |
| GET | `/videos/pending` | Kurator | Antrean sumbangan |
| PATCH | `/videos/{id}/review` | Kurator | Setujui / tolak sumbangan; usulan topik baru wajib diberi `classId` tujuan |

### Catatan Detik

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| GET | `/videos/{id}/notes?sort=time|top` | Key | Catatan sebuah video |
| POST | `/videos/{id}/notes` | JWT | Tulis catatan di detik tertentu |
| POST | `/notes/{id}/like` | JWT | Suka / batal suka |
| DELETE | `/notes/{id}` | JWT | Hapus catatan (pemilik / kurator) |
| PATCH | `/notes/{id}/moderation` | Kurator | Sembunyikan / tampilkan catatan |

### Belajar

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| PUT | `/progress/{videoId}` | JWT | Simpan posisi terakhir (selesai bila ≥ 90%) |
| GET | `/users/me/history` | JWT | Riwayat tonton |
| GET | `/users/me/stats` | JWT | Angka ringkas profil |

### Nobar

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| POST | `/rooms` | JWT | Buat ruang (pembuat = host + pemegang remote), dapat kode 6 karakter |
| GET | `/rooms` | Key | Ruang publik yang aktif |
| GET | `/rooms/{kode}` | JWT | Status ruang |
| POST | `/rooms/{kode}/join` | JWT | Gabung dengan kode |
| POST | `/rooms/{kode}/remote` | JWT | Oper remote ke anggota lain |
| POST | `/rooms/{kode}/close` | JWT | Tutup ruang (host) |
| WS | `/ws/rooms/{kode}?token=` | JWT | Sinkron pemutaran, reaksi, chat, siaran Kuis Live |

### Kuis Live (bagian dari Nobar)

| Method | Path | Auth | Fungsi |
| --- | --- | --- | --- |
| GET | `/rooms/{kode}/quizzes` | JWT | Host: semua soal + kunci. Peserta: hanya yang sudah tampil |
| POST | `/rooms/{kode}/quizzes` | JWT (host) | Siapkan soal: `question`, `options` (2–4), `correctIndex`, `atSecond`, `explanation`, `source` (`manual`/`ai`) |
| DELETE | `/rooms/{kode}/quizzes/{id}` | JWT (host) | Hapus soal yang belum tampil |
| POST | `/rooms/{kode}/quizzes/{id}/start` | JWT (host) | Tampilkan serentak, video ikut dijeda |
| POST | `/rooms/{kode}/quizzes/{id}/answer` | JWT | Jawab sekali: `{"choice":0}` |
| POST | `/rooms/{kode}/quizzes/{id}/end` | JWT (host) | Umumkan kunci + hasil |

**Format error** (semua endpoint):

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Format email tidak valid", "details": { "field": "email" } } }
```

Kode: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `INTERNAL_ERROR` (500).

---

## 4. Contoh request

**Login**

```bash
curl -X POST https://kelompokFarizRiko.stei.site/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"riko@nobarilmu.test","password":"<sandi-uji>"}'
```

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": 2, "name": "Riko (Uji)", "email": "riko@nobarilmu.test",
            "role": "user", "interests": ["Budaya","Sains"], "needsOnboarding": false }
}
```

**Ambil kelas mini (kelompok lain, pakai API key)**

```bash
curl "https://kelompokFarizRiko.stei.site/api/classes?q=batik" -H "X-API-Key: <api-key>"
```

```json
{ "data": [ { "id": 1, "slug": "asal-usul-batik", "title": "Asal-usul Batik", "category": "Budaya",
              "tags": ["batik","budaya","sejarah","jawa"], "videoCount": 4, "totalDurationSec": 1500,
              "thumbnailUrl": "https://i.ytimg.com/vi/T7IlVves8D8/hqdefault.jpg" } ] }
```

**Detail kelas + progres**

```bash
curl https://kelompokFarizRiko.stei.site/api/classes/asal-usul-batik -H "Authorization: Bearer <token>"
```

```json
{ "data": { "id": 1, "title": "Asal-usul Batik", "nextVideoId": 2,
  "videos": [
    { "id": 1, "youtubeId": "T7IlVves8D8", "title": "Asal-usul Batik Indonesia", "durationSec": 420,
      "progress": { "lastSecond": 400, "completed": true, "percent": 95 } },
    { "id": 2, "youtubeId": "pWZZyJLV5qs", "title": "Sejarah dan Motif Batik Nusantara", "durationSec": 300,
      "progress": { "lastSecond": 100, "completed": false, "percent": 33 } } ] } }
```

**Tulis Catatan Detik**

```bash
curl -X POST https://kelompokFarizRiko.stei.site/api/videos/1/notes \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"second":135,"text":"Di sini dijelaskan fungsi malam sebagai perintang warna."}'
```

Detik di luar durasi video dibalas:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Detik catatan harus di antara 0 dan 420", "details": { "field": "second" } } }
```

**Simpan progres tonton**

```bash
curl -X PUT https://kelompokFarizRiko.stei.site/api/progress/1 \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"lastSecond":400}'
```

```json
{ "data": { "videoId": 1, "lastSecond": 400, "completed": true, "percent": 95 } }
```

**Sumbang video**

```bash
curl -X POST https://kelompokFarizRiko.stei.site/api/videos \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"youtubeUrl":"https://youtu.be/s94JDFvxSsQ","classId":1,"reason":"Menjelaskan sejarah batik dengan runtut dan jelas"}'
```

**Buat ruang nobar**

```bash
curl -X POST https://kelompokFarizRiko.stei.site/api/rooms \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"videoId":1,"visibility":"publik"}'
```

```json
{ "data": { "code": "K7QX2M", "status": "aktif", "host": { "id": 2, "name": "Riko (Uji)" },
            "remoteHolder": { "id": 2, "name": "Riko (Uji)" }, "playback": "paused", "positionSec": 0,
            "wsUrl": "wss://kelompokFarizRiko.stei.site/ws/rooms/K7QX2M", "members": [ ... ] } }
```

### Protokol WebSocket nobar

Sambung ke `wss://kelompokFarizRiko.stei.site/ws/rooms/K7QX2M?token=<JWT>`. Pengguna otomatis menjadi anggota ruang.

| Arah | Pesan | Keterangan |
| --- | --- | --- |
| klien → server | `{"type":"play","positionSec":12}` | Hanya pemegang remote |
| klien → server | `{"type":"pause","positionSec":40}` | Hanya pemegang remote |
| klien → server | `{"type":"seek","positionSec":90}` | Lompat ke detik tertentu |
| klien → server | `{"type":"seekBy","deltaSec":-10}` | Tombol −10 / +10 |
| klien → server | `{"type":"changeVideo","videoId":2}` | Ganti ke video berikutnya |
| klien → server | `{"type":"passRemote","userId":3}` | Oper remote |
| klien → server | `{"type":"reaction","emoji":"👏"}` | 👍 😂 😮 👏 ❤️ 🤔 |
| klien → server | `{"type":"chat","text":"Mantap!"}` | 1–200 karakter |
| server → klien | `state` | Snapshot lengkap ruang (saat masuk / ganti video) |
| server → klien | `playback` | `{playback, positionSec, serverTime, by}`: semua HP menyesuaikan pemutar |
| server → klien | `remote` / `presence` | Pemegang remote berganti / anggota online berubah |
| server → klien | `reaction` / `chat` / `closed` / `error` | – |
| server → klien | `quiz` | Kuis tampil (tanpa kunci jawaban) |
| server → klien | `quizProgress` | `{quizId, answered}` jumlah yang sudah menjawab |
| server → klien | `quizResult` | Kunci, penjelasan, dan jumlah per pilihan |

Contoh: HP yang bukan pemegang remote mengirim `play` → `{"type":"error","code":"FORBIDDEN","message":"Hanya pemegang remote yang boleh mengendalikan video"}`.

---

## 5. Menjalankan

### Di laptop (pengembangan)

```bash
cd backend
cp .env.example .env          # isi JWT_SECRET (openssl rand -hex 32) dan SEED_PASSWORD
docker compose up -d --build core-service gateway
curl http://localhost:8080/api/health
```

### Deploy di STB

```bash
git clone https://github.com/UshiParty/nobarilmu.git
cd nobarilmu/backend
cp .env.example .env && nano .env     # isi JWT_SECRET, SEED_PASSWORD, TUNNEL_TOKEN
docker compose up -d --build
docker compose ps                     # ketiga kontainer harus "Up"/"healthy"
docker compose logs tunnel | tail -3
curl https://kelompokFarizRiko.stei.site/api/health
```

### Pemantauan & backup

```bash
docker stats --no-stream      # pemakaian RAM/CPU tiap kontainer
free -h
sh backup.sh                  # salinan database ke backups/ (simpan 7 terakhir)
```

### Pengujian backend

```bash
cd backend/core-service && npm install && npm test        # HTTP + WebSocket + Kuis Live, database sementara
cd integration-service && npm install && npm test         # LensAjar & PahamIn: live, mock, hulu mati, cache
```

---

## 6. Layanan integrasi (Tugas 3)

Lihat **`integration-service/README.txt`** untuk arsitektur, endpoint, cara menjalankan, dan status integrasi.

| Kelompok | Layanan | Status (8 Des 2026) |
| --- | --- | --- |
| Dita | **LensAjar** `https://imut.stei.site/api` | **Terintegrasi**: Scan benda (`POST /scan`, `/scan/image`), soal Kuis Live & "Coba di sekitarmu" (`GET /content/:topik`). Kontrak: `integration-service/contracts/lensajar.md` |
| Nadine | **PahamIn / Uji Paham Belajar** `https://sakitkepala.stei.site/api` | **Terintegrasi**: bahan diskusi Ruang Nobar (`/public/v1/questions`), tanya-jawab Detail Kelas (`/qa`), pencocokan topik (`/topics`), **Tanya PahamIn** (`/public/v1/sessions`: tanya, ringkas pemahaman, jawaban terbuka). Kontrak: `integration-service/contracts/pahamin.md` |

### Bukti pemanggilan API

Pada 10 Desember 2026, API kelompok lain dipanggil melalui layanan integrasi yang sedang berjalan, dengan akun uji. Log lengkap tiap permintaan beserta potongan responsnya ada di [`integration-service/bukti/log-pemanggilan.txt`](integration-service/bukti/log-pemanggilan.txt).

| Permintaan | Sumber | Hasil | HTTP |
| --- | --- | --- | --- |
| `POST /scan` `{"object":"canting"}` | LensAjar | 4 topik belajar + kelas mini "Asal-usul Batik" (tag `batik`, `sejarah`) | 200 |
| `GET /lensajar/topics/{id}` | LensAjar | Ringkasan, poin penting, aktivitas, soal kuis | 200 |
| `GET /classes/asal-usul-batik/nearby` | LensAjar | Percobaan pertama lewat 20 detik → status `unavailable` + pesan, halaman tetap jalan; diulang → aktivitas "Coba di sekitarmu" | 200 |
| `GET /classes/asal-usul-batik/context` | Wikipedia, PahamIn | Ringkasan "Batik" + tanya-jawab PahamIn | 200 |
| `GET /classes/1/discussion` | PahamIn | 10 pertanyaan pemantik untuk Ruang Nobar | 200 |
| `POST /pahamin/sessions` | PahamIn | Sesi Tanya PahamIn `locked` + penjelasan | 201 |
| `GET /videos/related?q=canting&topic=batik` (core, dipakai LensAjar) | NobarIlmu | Video kelas "Asal-usul Batik" yang sudah dikurasi | 200 |
| `POST /scan` tanpa token | - | Ditolak | 401 |

Pengujian lengkapnya (unit test, uji fungsional APK, uji integrasi, dan uji ketahanan) ada di laporan testing aplikasi.

**Untuk kelompok lain yang memakai API NobarIlmu:** minta API key ke kontak kami, lalu panggil misalnya `GET /classes?tag=lingkaran` atau `GET /videos/related?q=laptop` dengan header `X-API-Key`. LensAjar memakai `/videos/related` untuk bagian Video setelah scan benda: video kelas mini yang sudah dikurasi diputar di NobarIlmu, video YouTube yang belum dikurasi cukup dibuka lewat tautannya.

---

## 7. Aplikasi mobile (`app/`)

```bash
cd app
npm install
cp .env.example .env     # EXPO_PUBLIC_API_URL dan EXPO_PUBLIC_INTEGRATION_URL
npx expo start           # scan QR dengan Expo Go
npm test                 # unit test Jest (validasi, sinkron nobar, ApiService)
eas build -p android --profile preview   # Aplikasi_Release.apk (URL https di eas.json)
```

| Layar | Fitur | API |
| --- | --- | --- |
| Masuk / Daftar / Pilih Minat | Login JWT, form tervalidasi | `/auth/*`, `/interests`, `/users/me/interests` |
| Beranda | Rekomendasi, cari kelas, ruang nobar aktif, tombol **Scan benda** | `/classes/recommended`, `/classes?q=`, `/rooms` |
| Scan benda | Foto / ketik nama benda → topik **LensAjar** (kelompok Dita) → kelas mini yang cocok | integrasi `/scan`, `/lensajar/topics/{id}` |
| Detail Kelas | Isi kelas + progres, **Tentang topik** (Wikipedia), **Coba di sekitarmu** (LensAjar), **Uji pahammu** (PahamIn), tombol **Tanya PahamIn** | `/classes/{id}`, integrasi `/classes/{id}/context` |
| Tanya PahamIn | Ajukan pertanyaan → penjelasan PahamIn → tulis ringkasan pemahaman (maks. 3 kali) → jawaban akhir terbuka; riwayat pertanyaan | integrasi `/pahamin/sessions`, `/pahamin/sessions/{id}/checkpoint` |
| Tonton | Pemutar YouTube, lanjut dari posisi terakhir, Catatan Detik muncul tepat di detiknya, tulis/suka/hapus catatan, progres tersimpan | `/videos/{id}/notes`, `/notes/*`, `/progress/{id}` |
| Nobar (tab) | Gabung dengan kode, buat ruang dari kelas, ruang publik | `/rooms`, `/rooms/{kode}/join` |
| Ruang Nobar | Video sinkron (WebSocket), remote & oper remote, chat, reaksi, Kuis Live, tab **Diskusi** (PahamIn) | `wss://…/ws/rooms/{kode}`, `/rooms/{kode}/*`, integrasi `/classes/{id}/discussion` |
| Kuis Live (host) | Soal manual, atau **soal dari LensAjar** (kelompok Dita) yang diperiksa & disunting host | `/rooms/{kode}/quizzes*`, integrasi `/scan`, `/lensajar/topics/{id}` |
| Sumbang (tab) | Usulkan video YouTube ke kelas yang ada atau sebagai **topik baru**, status usulan | `/videos`, `/videos/submissions/mine` |
| Video terkait (Scan & pencarian) | Topik tanpa kelas mini → video YouTube **belum dikurasi**, tonton langsung, **Usulkan ke kurator** | integrasi `/youtube/related` |
| Antrean tinjauan (kurator) | Setujui / tolak sumbangan; untuk topik baru pilih kelas atau **buat kelas baru** | `/videos/pending`, `/videos/{id}/review`, `POST /classes` |
| Profil | Statistik, lanjut nonton, ubah minat, keluar | `/users/me/stats`, `/users/me/history` |

Kalau API kelompok lain atau layanan integrasi mati, bagian itu menampilkan label "tidak tersedia" atau "data tersimpan", dan fitur lain tetap jalan.
