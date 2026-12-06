NOBARILMU - LAYANAN INTEGRASI (Tugas 3 TST x PWAM, K02)
=======================================================

Anggota : 18224028 Muhammad Fariz D. · 18224108 Riko Satriya Giovanni
Repo    : https://github.com/UshiParty/nobarilmu  (folder integration-service/)
URL     : https://kelompokfarizriko-int.stei.site/api   (bila tunnel -int dipasang)
          http://<IP-laptop>:4000/api                    (pengembangan)

Layanan gabungan = layanan inti NobarIlmu (di STB) + 2 kelompok lain + Wikipedia.
Sesuai guide, layanan ini TIDAK berjalan di STB (STB hanya untuk microservice).


1. ARSITEKTUR
-------------

  Aplikasi mobile NobarIlmu (Expo)
     |  Bearer JWT                         |  Bearer JWT
     v                                     v
  Core NobarIlmu (STB)  <-- token -->  Layanan integrasi (laptop / server lain)
  kelompokFarizRiko.stei.site/api          |-- AI kelompok Andin   (soal Kuis Live)
                                           |-- Scan kelompok Dita  (benda <-> konsep)
                                           '-- Wikipedia (id)      (ringkasan topik)

- Layanan integrasi tidak menyimpan JWT_SECRET. Token pengguna diteruskan ke core
  (GET /users/me) untuk memastikan pengguna login; aturan host/anggota tetap dijaga core.
- Setiap API luar dibungkus Anti-Corruption Layer di src/adapters/. Bila bentuk API
  kelompok lain berubah, hanya file adapter yang diubah.
- Tahan gangguan: timeout (5 dtk, AI 20 dtk), cache (scan 5-10 menit, Wikipedia 24 jam),
  data lama dipakai saat hulu mati, dan setiap bagian melapor status:
    source = penyedia data, mode = live | mock, status = ok | cache | unavailable


2. STATUS INTEGRASI KELOMPOK LAIN  (per 6 Des 2026)
--------------------------------------------------

API kedua kelompok BELUM tersedia. Sesuai guide ("API kelompok lain belum siap? Pakai
mock dari kontraknya"), layanan ini memakai MOCK yang mengikuti DRAF kontrak kami:

  contracts/ai-andin.draft.yaml   - DRAF, belum disepakati dengan kelompok Andin
  contracts/scan-dita.draft.yaml  - DRAF, belum disepakati dengan kelompok Dita

Mode mock terlihat jelas di aplikasi (label "data contoh (mock)") dan di GET /api/health.
Begitu API asli ada: isi AI_BASE_URL/AI_API_KEY dan SCAN_BASE_URL/SCAN_API_KEY di .env,
lalu sesuaikan adapter bila bentuknya berbeda dari draf.

  Kelompok            | Nama kelompok / base URL | Endpoint dipakai | Batas panggil | Kontak
  --------------------+--------------------------+------------------+---------------+-------
  Andin (AI)          | (belum ada)              | (lihat draf)     | (belum ada)   | (isi)
  Dita (scan benda)   | (belum ada)              | (lihat draf)     | (belum ada)   | (isi)

  Kesepakatan tertulis (endpoint, format, batas pemanggilan, kontak) wajib dicatat di
  README kedua kelompok: lengkapi tabel di atas setelah kontrak disepakati.

Kelompok Andin - platform AI yang membuat pengguna aktif: pengguna wajib MENJELASKAN dulu
  sebelum boleh memakai hasil AI. Di NobarIlmu: host memberi ringkasan bagian video ->
  AI membuat soal pilihan ganda -> host memeriksa/menyunting -> host menulis penjelasan ->
  bila diterima AI kelompok Andin, soal disimpan ke Kuis Live (source = "ai").

Kelompok Dita - scan benda (mis. roda) -> materi terkait (mis. lingkaran). Dua arah:
  - NobarIlmu ambil: benda untuk sebuah konsep  -> kartu "Cari di sekitarmu" (Detail Kelas)
                     benda yang sering di-scan  -> kartu "Lagi sering di-scan" (Beranda)
  - Dita ambil dari core NobarIlmu: kelas mini sesuai konsep hasil scan
        GET https://kelompokFarizRiko.stei.site/api/classes?tag=<konsep>   (X-API-Key)


3. ENDPOINT (prefix /api, semua kecuali /health butuh Authorization: Bearer <JWT NobarIlmu>)
--------------------------------------------------------------------------------------------

  GET  /health                          status layanan + mode tiap hulu
  GET  /classes/{id|slug}/context       { topic: ringkasan Wikipedia, nearby: benda dari kelompok Dita }
  GET  /home/trending                   benda yang sering di-scan + kelas mini yang cocok
  POST /quiz/generate                   { roomCode, summary (50-2000), count 1-5 } -> soal dari AI (host saja)
  POST /quiz/generations/{id}/publish   { explanation (>=30), items[] } -> AI menilai penjelasan,
                                        bila diterima soal disimpan ke core /rooms/{kode}/quizzes

  Error: format sama dengan core { "error": { "code", "message", "details" } }
    401 belum login · 403 bukan host · 422 EXPLANATION_REJECTED / NO_QUESTIONS
    503 UPSTREAM_UNAVAILABLE (AI kelompok Andin mati -> aplikasi menyarankan tulis soal manual)
  Batas: 60 request / menit per IP.

Contoh:
  curl http://localhost:4000/api/classes/asal-usul-batik/context -H "Authorization: Bearer <token>"


4. MENJALANKAN
--------------

  cd integration-service
  cp .env.example .env            # CORE_API_URL; kosongkan *_BASE_URL untuk mock
  npm install
  npm start                       # http://localhost:4000/api/health

  Docker:      docker compose up -d --build
  + publik:    isi TUNNEL_TOKEN, lalu  docker compose --profile tunnel up -d --build
               (hostname kelompokfarizriko-int.stei.site -> http://integration:4000)

  Uji jalur "live" tanpa API asli (server mock mengikuti draf kontrak):
    npm run mock-upstreams        # http://localhost:4100
    AI_BASE_URL=http://localhost:4100/ai SCAN_BASE_URL=http://localhost:4100/scan npm start

  Pengujian otomatis (butuh juga  npm install  di ../backend/core-service):
    npm test                      # 7 skenario: mock, live, hulu mati, cache, alur Kuis AI


5. BUKTI PEMANGGILAN
--------------------
Log server mencetak mode tiap hulu saat start. Untuk README/video: tunjukkan GET /api/health,
kartu "Cari di sekitarmu" dan "Lagi sering di-scan" (label mode), dan alur Kuis Live dari AI.
