NOBARILMU - LAYANAN INTEGRASI (Tugas 3 TST x PWAM, K02)
=======================================================

Anggota : 18224028 Muhammad Fariz Difa'urrahman · 18224108 Riko Satriya Giovanni
Repo    : https://github.com/UshiParty/nobarilmu  (folder integration-service/)
URL     : https://easter-hybrid-barriers-minister.trycloudflare.com/api
          (laptop + Cloudflare quick tunnel; lihat bagian 4 "Deploy")
          http://localhost:4000/api                      (pengembangan)

Catatan URL: layanan integrasi berjalan di laptop anggota, bukan di STB (sesuai aturan
STB). Alamat di atas hanya aktif selama layanan dan tunnel dijalankan. Alamat quick tunnel
berganti setiap tunnel dimulai ulang; alamat yang berlaku ditulis di sini dan sama dengan
EXPO_PUBLIC_INTEGRATION_URL di app/eas.json (dipakai saat build APK).

Layanan gabungan = layanan inti NobarIlmu (di STB) + LensAjar (Dita) + PahamIn (Nadine) + Wikipedia.
Sesuai guide, layanan ini TIDAK berjalan di STB (STB hanya untuk microservice).


1. ARSITEKTUR
-------------

  Aplikasi mobile NobarIlmu (Expo)
     |  Bearer JWT                         |  Bearer JWT
     v                                     v
  Core NobarIlmu (STB)  <-- token -->  Layanan integrasi (laptop / server lain)
  kelompokFarizRiko.stei.site/api          |-- LensAjar (kelompok Dita)  imut.stei.site/api
                                           |-- PahamIn / Uji Paham Belajar (kelompok Nadine)  sakitkepala.stei.site/api
                                           '-- Wikipedia (id)

- Layanan integrasi tidak menyimpan JWT_SECRET. Token pengguna diteruskan ke core
  (GET /users/me) untuk memastikan pengguna login.
- Setiap API luar dibungkus Anti-Corruption Layer di src/adapters/. Bila bentuk API
  kelompok lain berubah, hanya file adapter yang diubah.
- Tahan gangguan: batas waktu (LensAjar 25 dtk, lainnya 5 dtk), satu kali coba ulang bila
  LensAjar membalas 5xx, cache (LensAjar 6 jam, PahamIn 10 menit / topik 1 jam, Wikipedia 24 jam),
  data lama dipakai saat
  hulu mati, dan setiap bagian melapor status:
    source = penyedia data, mode = live | mock, status = ok | cache | unavailable


2. KESEPAKATAN DENGAN KELOMPOK LAIN
-----------------------------------

  Kelompok | Layanan            | Base URL                       | Endpoint dipakai                      | Auth        | Status
  ---------+--------------------+--------------------------------+---------------------------------------+-------------+--------------------------
  Dita     | LensAjar           | https://imut.stei.site/api     | POST /scan, POST /scan/image,         | x-api-key   | TERINTEGRASI (live, 8 Des)
           |                    |                                | GET /content/:topicId                 | key khusus  | dua arah
  Nadine   | PahamIn (Uji Paham | https://sakitkepala.stei.site  | GET /api/public/v1/topics, /qa,       | X-API-Key   | TERINTEGRASI (live, 8 Des)
           | Belajar)           | /api                           | /questions                            | 60/menit    |
           |                    |                                | POST /public/v1/sessions,             | sesi: 5 per | TERINTEGRASI (live, 10 Des)
           |                    |                                | POST /sessions/{id}/checkpoint,       | pengguna/   |
           |                    |                                | GET /sessions/{id}, GET /sessions     | hari, 100   |
           |                    |                                |                                       | per kelompok|

  Key kedua kelompok dikirim pribadi dan disimpan di .env (tidak di-commit).
  Kontrak yang kami pakai: contracts/lensajar.md, contracts/pahamin.md
  Kontak (kode kelompok di API Registry):
    k02-kelompokFarizRiko (kami)  18224108 Riko Satriya Giovanni, 18224028 Muhammad Fariz Difa'urrahman
    k02-imut (LensAjar)           18224026 M. B. Adyanti Narandita, 18224054 Kayla Fiyaza Nawal Zaghbi
    k02-SakitKepala (PahamIn)     18224012 Nadine Arindy Octavia, 18224080 Anisa Aulia Alhaqi
  Bug pada API dilaporkan lewat GitHub Issue repositori masing-masing kelompok.

Pemakaian LensAjar (kelompok Dita) di aplikasi NobarIlmu:
  - Layar SCAN BENDA: foto / ketik nama benda -> LensAjar mengenali benda & memberi topik
    belajar -> NobarIlmu menampilkan kelas mini yang cocok (dicocokkan lewat tag kelas).
  - KUIS LIVE: host mengambil soal pilihan ganda dari materi topik LensAjar, memeriksa &
    menyunting, lalu soal tampil serentak di ruang nobar (source = "ai").
  - DETAIL KELAS "Coba di sekitarmu": aktivitas & poin penting dari topik LensAjar yang
    paling cocok dengan judul kelas.
Pemakaian PahamIn (kelompok Nadine) di aplikasi NobarIlmu:
  - RUANG NOBAR tab "Diskusi": pertanyaan pemantik per topik kelas (/questions), bisa
    dikirim ke chat ruang oleh siapa pun.
  - DETAIL KELAS "Uji pahammu": tanya-jawab konsep (/qa); jawaban baru muncul setelah diketuk.
  - TANYA PAHAMIN (dari Detail Kelas atau hasil Scan): pengguna bertanya -> PahamIn memberi
    penjelasan -> pengguna menulis ringkasan pemahaman (30-2000 karakter, maks. 3 percobaan)
    -> bila lolos, jawaban akhir terbuka. external_user_id = "nbi-<id pengguna NobarIlmu>".
    Riwayat pertanyaan bisa dibuka lagi.
  - Topik dicocokkan lewat /topics: tag kelas sama persis, tag muncul sebagai kata utuh di topik,
    atau topik muncul di judul kelas. Topik tanpa data ditampilkan "belum ada", bukan error.

  Arah sebaliknya, LensAjar memakai API NobarIlmu (X-API-Key dari kami):
    GET https://kelompokFarizRiko.stei.site/api/classes?tag=<konsep>      kelas mini per konsep
    GET https://kelompokFarizRiko.stei.site/api/videos/related?q=<benda>  bagian Video setelah scan:
        curated = video kelas mini yang sudah dikurasi kurator (diputar di NobarIlmu),
        youtube = hasil YouTube berlabel belum dikurasi (dibuka lewat tautan YouTube).


3. ENDPOINT (prefix /api, semua kecuali /health butuh Authorization: Bearer <JWT NobarIlmu>)
--------------------------------------------------------------------------------------------

  GET  /health                       status layanan + mode tiap hulu
  POST /scan                         { "object": "roda" }  atau  { "image": "<base64>", "mimeType": "image/jpeg" }
                                     -> benda, topik LensAjar, kelas mini NobarIlmu yang cocok
  GET  /lensajar/topics/{id}         materi topik: ringkasan, poin penting, aktivitas, kuis
                                     (kuis sudah dalam format Kuis Live: question, options, correctIndex)
  GET  /classes/{id|slug}/context    { topic: ringkasan Wikipedia, faq: tanya-jawab PahamIn }
  GET  /classes/{id|slug}/nearby     "Coba di sekitarmu" dari LensAjar (aktivitas + poin penting);
                                     bila LensAjar lewat 20 detik -> status "unavailable" + pesan
  GET  /classes/{id|slug}/discussion { topic, questions[] } pertanyaan pemantik PahamIn untuk Ruang Nobar
  POST /pahamin/sessions             { "topic", "question" } -> sesi Tanya PahamIn (LOCKED + penjelasan)
  GET  /pahamin/sessions             riwayat pertanyaan pengguna
  GET  /pahamin/sessions/{id}        detail sesi (jawaban akhir hanya bila UNLOCKED)
  POST /pahamin/sessions/{id}/checkpoint  { "summary" } -> lolos: UNLOCKED + jawaban akhir;
                                     belum: umpan balik + sisa percobaan
  GET  /youtube/related?q=           video YouTube terkait (BELUM dikurasi) untuk topik tanpa kelas mini:
                                     berbahasa Indonesia, 1–20 menit, boleh di-embed, cache 24 jam.
                                     Butuh YOUTUBE_API_KEY (sama dengan backend/.env STB).

  Error: format sama dengan core { "error": { "code", "message" } }
    400 input salah · 401 belum login · 404 benda/topik tidak dikenal · 413 foto terlalu besar
    422 benda di foto kurang jelas · 503 LensAjar tidak bisa dihubungi / pengenalan foto mati
  Batas: 60 request / menit per IP.

Contoh:
  curl -X POST http://localhost:4000/api/scan -H "Authorization: Bearer <token>" \
       -H "Content-Type: application/json" -d '{"object":"canting"}'


4. MENJALANKAN
--------------

  cd integration-service
  cp .env.example .env            # isi LENSAJAR_API_KEY dan PAHAMIN_API_KEY (dikirim pribadi)
  npm install
  npm start                       # log: "LensAjar (kelompok Dita): live (https://imut.stei.site/api)"

  Deploy (yang dipakai untuk APK dan demo):
    npm start                                          # terminal 1
    cloudflared tunnel --url http://localhost:4000     # terminal 2 -> https://<acak>.trycloudflare.com
    caffeinate -d                                      # macOS: laptop tidak tidur
  Cek:  curl https://<alamat-tunnel>/api/health   -> "status":"ok", semua upstream "live"
  Bila alamat tunnel berganti: perbarui URL di atas dan app/eas.json, lalu build ulang APK.

  Alternatif Docker:  docker compose up -d --build
  + tunnel bernama:   isi TUNNEL_TOKEN, lalu  docker compose --profile tunnel up -d --build

  Server mock (bentuk respons sama dengan API asli, untuk uji tanpa internet):
    npm run mock-upstreams        # http://localhost:4100, key: mock-key
    LENSAJAR_BASE_URL=http://localhost:4100/lensajar LENSAJAR_API_KEY=mock-key npm start

  Pengujian otomatis (butuh juga  npm install  di ../backend/core-service):
    npm test                      # 17 skenario (termasuk pencarian YouTube): LensAjar (scan, kuis, coba ulang, mati, cache) dan
                                  # PahamIn (pencocokan topik, diskusi, tanya-jawab, sesi Tanya PahamIn, mati, cache)


5. BUKTI PEMANGGILAN (untuk README / video)
--------------------------------------------
Log pemanggilan nyata (10 Des 2026, lewat alamat tunnel, akun uji riko@nobarilmu.test):
  bukti/log-pemanggilan.txt   12 permintaan: health, scan LensAjar, materi topik, Coba di
                              sekitarmu (termasuk saat LensAjar lambat), konteks Wikipedia +
                              PahamIn, diskusi PahamIn, YouTube, Tanya PahamIn, video terkait
                              di core, dan penolakan tanpa token.

Yang ditunjukkan di aplikasi / video:
- Log saat start menunjukkan mode "live" LensAjar.
- Layar Scan: ketik "canting" -> topik dari LensAjar + kelas "Asal-usul Batik".
- Kuis Live: "Soal dari LensAjar" -> soal tampil di semua HP dengan label "soal dari LensAjar".
- Detail Kelas: kartu "Coba di sekitarmu" berlabel "LensAjar (kelompok Dita)" dan kartu
  "Uji pahammu" berlabel "PahamIn (kelompok Nadine)".
- Ruang Nobar: tab "Diskusi" (PahamIn) -> "Kirim" -> pertanyaan muncul di chat semua anggota.
