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
