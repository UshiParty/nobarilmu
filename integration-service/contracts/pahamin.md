# Kontrak API PahamIn / Uji Paham Belajar (kelompok Nadine, SakitKepala) yang dipakai NobarIlmu

Sumber: "Panduan Integrasi API PahamIn" (kontrak v1.0, 8 Desember 2026), Swagger `https://sakitkepala.stei.site/api/docs`,
dan pemanggilan langsung pada 8 Desember 2026. Bila berbeda, yang berlaku adalah dokumen PahamIn.

- **Base URL:** `https://sakitkepala.stei.site/api`, prefix `/public/v1`
- **Auth:** header `X-API-Key` (satu key per kelompok; key NobarIlmu disimpan di `integration-service/.env`, tidak di-commit, tidak di aplikasi)
- **Batas:** 60 panggilan/menit per key (429 + `Retry-After: 60`); gateway mereka 10 req/detik per IP
- **Saran mereka (kami ikuti):** panggil dari server, timeout 4–5 detik, cache 5–10 menit, `count: 0` = "belum ada Q&A" (bukan error)

| Endpoint | Dipakai NobarIlmu untuk | Cache |
| --- | --- | --- |
| `GET /public/v1/topics?limit=100` | Mencocokkan kelas mini dengan topik mereka (tag persis / kata utuh / judul kelas) | 1 jam |
| `GET /public/v1/qa?topic=&limit=6` | Kartu **"Uji pahammu"** di Detail Kelas (jawaban muncul setelah diketuk) | 10 menit |
| `GET /public/v1/questions?topic=&limit=10` | Tab **"Diskusi"** di Ruang Nobar (pertanyaan pemantik, bisa dikirim ke chat) | 10 menit |

Contoh respons `/qa`:

```json
{ "contract_version": "1.0", "topic": "batik", "count": 1,
  "items": [ { "question": "Apa fungsi utama dari malam atau lilin dalam proses membatik?",
               "answer": "Malam berfungsi sebagai zat perintang warna …" } ] }
```

Topik yang tersedia saat dicek (8 Des 2026): batik (10), makanan, rekursi, bernyanyi, komponen perangkat keras komputer,
nyanyi, bemer, fotosintesis, ngoding, string, vokal. Kelas NobarIlmu yang cocok: *Asal-usul Batik* (batik) dan
*Cara Kerja Internet* (komponen perangkat keras komputer, lewat tag "komputer"). Data mereka bertambah seiring sesi belajar.

## Tambahan 9 Des 2026: sesi belajar dengan pertanyaan bebas ("Tanya PahamIn")

Sumber: Panduan-Integrasi-API-PahamIn.pdf (kontrak v1.0, diperbarui 9 Des 2026).

| PahamIn | Dipanggil dari NobarIlmu (layanan integrasi) |
|---|---|
| `POST /public/v1/sessions` `{external_user_id, topic, question}` → 201, `status: LOCKED`, `explanation`, `attempts_left`, `quota` | `POST /api/pahamin/sessions` `{topic, question}` |
| `POST /public/v1/sessions/{id}/checkpoint` `{external_user_id, summary}` → `passed`, `feedback`, `final_result` (hanya bila UNLOCKED) | `POST /api/pahamin/sessions/:id/checkpoint` `{summary}` |
| `GET /public/v1/sessions/{id}?external_user_id=` | `GET /api/pahamin/sessions/:id` |
| `GET /public/v1/sessions?external_user_id=` | `GET /api/pahamin/sessions` |

- `external_user_id` = `nbi-<id pengguna NobarIlmu>` (ID internal, bukan email/nama).
- Timeout 60 detik (memanggil AI), tanpa cache, tanpa coba-ulang otomatis untuk `POST /sessions`.
- Input diperiksa dulu di NobarIlmu (topik 2–80, pertanyaan 5–1000, ringkasan 30–2000) supaya kuota tidak terbuang.
- Error diterjemahkan: 409 `ALREADY_UNLOCKED`/`ATTEMPTS_EXHAUSTED`, 429 `QUOTA_EXCEEDED` (5/hari per pengguna) /
  `PARTNER_QUOTA_EXCEEDED` (100/hari NobarIlmu) / batas 60 per menit, 503 AI mati (kuota tidak terpotong), timeout → 504 + saran cek riwayat.
- Setelah sesi dibuat, cache topik & Q&A dibuang: pertanyaan baru langsung menambah "Uji pahammu" di Detail Kelas.
- Dicek ke server asli 9 Des 2026: riwayat → 200 `sessions: []`, sesi tidak dikenal → 404 `{"detail":"Sesi tidak ditemukan"}`.
