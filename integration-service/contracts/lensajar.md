# Kontrak API LensAjar (kelompok Dita) yang dipakai NobarIlmu

Sumber: halaman dokumentasi mereka `https://imut.stei.site/api/docs` dan pemanggilan langsung, dicek **8 Desember 2026**.
Ini salinan untuk acuan kami, bukan dokumen resmi mereka. Bila berbeda, yang berlaku adalah dokumentasi LensAjar.

- **Base URL:** `https://imut.stei.site/api`
- **Auth:** header `x-api-key` (semua rute kecuali `/health` dan `/docs`)
- **Error:** `{"error": "<pesan>"}` — 400 body kurang, 401 key salah, 404 objek/topik tidak ada, 413 foto terlalu besar, 422 benda di foto tidak jelas, 503 pengenalan foto (Gemini) belum aktif

| Endpoint | Dipakai NobarIlmu untuk |
| --- | --- |
| `POST /scan` `{"object":"roda"}` | Layar **Scan** (ketik nama benda) dan kartu **Coba di sekitarmu** di Detail Kelas |
| `POST /scan/image` `{"image":"<base64 tanpa data:>","mimeType":"image/jpeg"}` | Layar **Scan** (foto benda), foto diperkecil ke lebar 768 px |
| `GET /content/:topicId` | **Coba di sekitarmu** (`activity`, `keyPoints`) dan **soal Kuis Live** (`quiz`) |

Respons scan:

```json
{ "object": "roda",
  "detected": { "id": "roda-sepeda", "name": "Roda Sepeda", "emoji": "🚲" },
  "candidate_topics": [
    { "id": "lingkaran", "topic": "Keliling & Luas Lingkaran", "subject": "Matematika",
      "level": "SD", "minutes": 6, "reason": "Materi inti LensAjar tentang keliling & luas lingkaran" } ] }
```

Respons materi (dipotong):

```json
{ "id": "lingkaran", "title": "Keliling & Luas Lingkaran", "summary": "…", "keyPoints": ["d = 2 x r"],
  "activity": "Ukur diameter roda sepeda lalu hitung kelilingnya.",
  "quiz": [ { "q": "Rumus luas lingkaran…", "options": ["pi x d", "2 pi r", "pi x r^2", "r x r"], "answer": 2 } ],
  "resources": [ { "title": "Wikipedia: …", "url": "https://…" } ] }
```

## Catatan perilaku (hasil pengamatan)

- Benda di luar data inti mereka ditebak AI: `detected.id` diawali `ai-` dan topik bertanda `"ai": true`.
  NobarIlmu menandainya "tebakan AI" di aplikasi.
- Topik buatan AI butuh 3–8 detik dan kadang gagal dengan 500 / 502. NobarIlmu memakai batas waktu 25 detik,
  satu kali coba ulang untuk 5xx, dan cache 6 jam.

## Arah sebaliknya: LensAjar memakai NobarIlmu

Kelas mini sesuai hasil scan: `GET https://kelompokFarizRiko.stei.site/api/classes?tag=<konsep>` dengan header `X-API-Key`
(key dibuat kurator NobarIlmu lewat `POST /api-keys`).
