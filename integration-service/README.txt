NOBARILMU - LAYANAN INTEGRASI (Tugas 3 TST x PWAM, K02)
=======================================================

Anggota : 18224028 Muhammad Fariz D. · 18224108 Riko Satriya Giovanni
Repo    : https://github.com/UshiParty/nobarilmu  (folder integration-service/)
URL     : https://kelompokfarizriko-int.stei.site/api   (bila tunnel -int dipasang)
          http://<IP-laptop>:4000/api                    (pengembangan)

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

  Key kedua kelompok dikirim pribadi dan disimpan di .env (tidak di-commit).
  Kontrak yang kami pakai: contracts/lensajar.md, contracts/pahamin.md
  Kontak: (lengkapi nama/kontak perwakilan tiap kelompok)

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
  - Topik dicocokkan lewat /topics: tag kelas sama persis, tag muncul sebagai kata utuh di topik,
    atau topik muncul di judul kelas. Topik tanpa data ditampilkan "belum ada", bukan error.

  Arah sebaliknya, LensAjar bisa mengambil kelas mini NobarIlmu:
    GET https://kelompokFarizRiko.stei.site/api/classes?tag=<konsep>   (X-API-Key dari kami)


3. ENDPOINT (prefix /api, semua kecuali /health butuh Authorization: Bearer <JWT NobarIlmu>)
--------------------------------------------------------------------------------------------

  GET  /health                       status layanan + mode tiap hulu
  POST /scan                         { "object": "roda" }  atau  { "image": "<base64>", "mimeType": "image/jpeg" }
                                     -> benda, topik LensAjar, kelas mini NobarIlmu yang cocok
  GET  /lensajar/topics/{id}         materi topik: ringkasan, poin penting, aktivitas, kuis
                                     (kuis sudah dalam format Kuis Live: question, options, correctIndex)
  GET  /classes/{id|slug}/context    { topic: ringkasan Wikipedia, nearby: "Coba di sekitarmu" LensAjar,
                                       faq: tanya-jawab PahamIn }
  GET  /classes/{id|slug}/discussion { topic, questions[] } pertanyaan pemantik PahamIn untuk Ruang Nobar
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

  Docker:      docker compose up -d --build
  + publik:    isi TUNNEL_TOKEN, lalu  docker compose --profile tunnel up -d --build

  Server mock (bentuk respons sama dengan API asli, untuk uji tanpa internet):
    npm run mock-upstreams        # http://localhost:4100, key: mock-key
    LENSAJAR_BASE_URL=http://localhost:4100/lensajar LENSAJAR_API_KEY=mock-key npm start

  Pengujian otomatis (butuh juga  npm install  di ../backend/core-service):
    npm test                      # 16 skenario (termasuk pencarian YouTube): LensAjar (scan, kuis, coba ulang, mati, cache) dan
                                  # PahamIn (pencocokan topik, diskusi, tanya-jawab, mati, cache)


5. BUKTI PEMANGGILAN (untuk README / video)
--------------------------------------------
- Log saat start menunjukkan mode "live" LensAjar.
- Layar Scan: ketik "canting" -> topik dari LensAjar + kelas "Asal-usul Batik".
- Kuis Live: "Soal dari LensAjar" -> soal tampil di semua HP dengan label "soal dari LensAjar".
- Detail Kelas: kartu "Coba di sekitarmu" berlabel "LensAjar (kelompok Dita)" dan kartu
  "Uji pahammu" berlabel "PahamIn (kelompok Nadine)".
- Ruang Nobar: tab "Diskusi" (PahamIn) -> "Kirim" -> pertanyaan muncul di chat semua anggota.
