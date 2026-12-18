# AwasLubang: Rencana Backend (termasuk Login)

> Status repo saat ini (commit `6ab2a11`): frontend Next.js 16 sudah lengkap, semua data lewat `lib/api/*` dan masih membaca `lib/mock/*` (`NEXT_PUBLIC_USE_MOCK=true`). Folder `ml/` berisi notebook training YOLO26s (RDD2022). Belum ada backend sama sekali.
>
> Kabar baiknya: frontend sudah disiapkan untuk diganti. `lib/types.ts` adalah kontrak API, dan setiap fungsi di `lib/api/*` sudah punya komentar `TODO` dengan endpoint yang diharapkan. Tugas backend = memenuhi kontrak itu, lalu set `NEXT_PUBLIC_USE_MOCK=false`.

---

## 1. Keputusan penting soal login

Produk ini sengaja **tanpa login untuk warga**. Ini tertulis di UI (`/lapor`: "Tanpa login · 3 langkah", FAQ "Perlu daftar akun?", halaman Metodologi: "Tidak ada akun"). Warga diidentifikasi dengan *device id* anonim (`lib/device.ts`, header `X-Device-Id`).

Jadi login **untuk staf**, bukan warga:

| Role | Siapa | Bisa apa |
|---|---|---|
| `admin` | Tim AwasLubang | Semua. Kelola akun staf (undang, nonaktifkan), lihat audit log. |
| `moderator` | Relawan/tim verifikasi | Antrean review: laporan `pending_verification`, konfirmasi perbaikan yang `needs_human_review`, sembunyikan laporan spam/abuse. |
| `petugas` | Petugas dinas PU (dibatasi ke daerah + kewenangan jalan tertentu) | Ubah status ke `in_repair`, **klaim perbaikan** (menggantikan `claimOfficialFix()` yang sekarang dev-only). Klaim tidak pernah langsung jadi "Diperbaiki": tetap butuh 2 konfirmasi warga (`lib/domain/repairStatus.ts`). |

Akun warga opsional (mis. "Laporan saya" via Google) bisa jadi fase belakangan, **tanpa** mewajibkan login untuk lapor. Perlu disepakati dulu dengan Antonius (lihat bagian 9).

---

## 2. Arsitektur yang disarankan

```
Browser (Next.js UI)
   │  fetch("/api/...")  ← same-origin, cookie sesi ikut otomatis
   ▼
Next.js Route Handlers  (app/api/**/route.ts)   ← backend utama, TypeScript
   │        │          │
   │        │          └── Object storage (Cloudflare R2 / S3 / Supabase Storage): foto
   │        └── ML service (Python FastAPI + ONNX Runtime): POST /classify
   └── PostgreSQL + PostGIS (Drizzle ORM)
                             + OSRM (routing, fase 5) + geocoder (fase 5)
```

Alasan:

- **Route Handlers di repo yang sama.** `lib/api/client.ts` sudah default ke `API_BASE = "/api"`. Same-origin artinya cookie login aman (`SameSite=Lax`) tanpa urusan CORS, dan `lib/types.ts` + `lib/domain/*` bisa dipakai ulang langsung di server (aturan status perbaikan, skor rute, statistik tidak ditulis dua kali).
- **PostGIS.** Hampir semua fitur itu query spasial: cek duplikat radius 20 m, konfirmasi radius 30 m, filter `bbox` peta, lookup daerah dari koordinat, hazard dalam buffer 20 m dari rute.
- **ML terpisah (Python).** Ultralytics/ONNX nyaman di Python. Catatan lisensi dari `ml/README.md`: Ultralytics AGPL-3.0, jadi source service ML harus tetap publik.

Library: `drizzle-orm` + `drizzle-kit` (migrasi), `zod` (validasi input), `@node-rs/argon2` (hash password), `sharp` (resize foto + hapus EXIF). Untuk auth bisa pakai **Better Auth** (email+password, sesi di DB) atau implement sendiri; desain di bagian 4 berlaku untuk keduanya.

Lokal: `docker-compose.yml` dengan `postgis/postgis` + `minio` (S3 lokal) + service ML.

---

## 3. Skema database

```sql
-- Wilayah
provinces (id text pk, name text)
regions   (id text pk, slug, name, kind, province_id fk,
           center geography(Point), boundary geography(MultiPolygon))   -- batas kab/kota (BPS/GADM level 2)

-- Laporan
reports (
  id text pk,                         -- format id seperti di mock
  location geography(Point) not null, -- index GIST
  region_id fk, road_name, description,
  damage_type, severity, danger_level,
  base_status   ('pending_verification'|'verified'|'in_repair'),
  status        -- hasil resolveRepairStatus(), di-cache, dihitung ulang tiap ada perubahan
  reported_at, verified_at, repair_started_at,
  official_fix_claimed_at, claimed_by_user_id fk null,
  disputed_at, fixed_at,
  photo_key, after_photo_key null,
  duration_estimate, causes_accidents, is_lit, lane_position, road_authority,
  needs_human_review bool,
  classification jsonb, model_version text,   -- output ML saat lapor (untuk audit)
  device_hash text,                           -- HMAC(device_id), bukan device id mentah
  upvotes int default 0,                      -- counter denormalisasi
  hidden_at null, hidden_reason null          -- moderasi
)

upvotes (report_id, device_hash, created_at, primary key (report_id, device_hash))

fix_confirmations (
  id pk, report_id fk, device_hash, photo_key,
  verdict ('repaired'|'still_damaged'), photo_verdict ('repaired'|'still_damaged'|'unclear'),
  location geography(Point), needs_human_review bool,
  review_status ('none'|'pending'|'accepted'|'rejected'), reviewed_by fk null,
  created_at,
  unique (report_id, device_hash)
)

-- Statistik
region_daily_stats (region_id, date, open, repaired, ...)   -- snapshot harian untuk grafik trend

-- Auth & staf
users (id pk, email unique citext, name, password_hash, role ('admin'|'moderator'|'petugas'),
       is_active bool, totp_secret null, created_at, last_login_at)
user_scopes (user_id fk, region_id fk, road_authority)       -- wilayah kerja petugas
sessions (id pk, token_hash unique, user_id fk, expires_at, created_at, last_seen_at, ip, user_agent)
auth_tokens (token_hash pk, user_id fk null, email, purpose ('invite'|'reset_password'),
             role, expires_at, used_at)
audit_log (id, user_id, action, target_type, target_id, data jsonb, ip, created_at)
```

Catatan:

- `status` di-*cache* di kolom supaya filter/sort cepat, tapi selalu diisi dari `resolveRepairStatus()` (satu sumber kebenaran). `claim_stale` tergantung waktu, jadi dihitung saat dibaca (atau job harian).
- `upvoted_by_me` dan `confirmed_by_me` dihitung per request dari `device_hash` pemanggil.
- Device id **tidak pernah** disimpan mentah: `device_hash = HMAC-SHA256(DEVICE_SALT, device_id)` (sesuai komentar di `lib/types.ts` dan `lib/device.ts`).

---

## 4. Desain login (staf)

### Alur

1. **Tidak ada pendaftaran publik.** Admin pertama dibuat lewat script seed (`npm run create-admin`).
2. Admin mengundang staf: `POST /api/admin/invites { email, role, scopes }` → email berisi link `/masuk/undangan?token=...` (berlaku 72 jam, sekali pakai).
3. Staf membuka link, set nama + password → akun aktif, langsung login.
4. Login biasa di `/masuk` (email + password) → cookie sesi → diarahkan ke `/dasbor`.
5. Lupa password: `/masuk/lupa` → email link reset (berlaku 1 jam). Respons selalu sama ("Kalau email terdaftar, link sudah dikirim") supaya tidak bisa menebak email terdaftar.

### Sesi

- Token acak 32 byte, dikirim sebagai cookie `al_session`: `HttpOnly; Secure; SameSite=Lax; Path=/`.
- Di DB hanya disimpan `SHA-256(token)`. Kalau DB bocor, token tidak bisa dipakai.
- Masa berlaku: sliding 7 hari, maksimal 30 hari. Semua sesi dicabut saat ganti/reset password atau akun dinonaktifkan.
- Sesi di DB (bukan JWT) supaya logout dan nonaktifkan akun langsung berlaku.

### Keamanan

- Password: argon2id, minimal 10 karakter, tolak password yang umum.
- Rate limit login: 5 gagal / 15 menit per (email + IP), lalu jeda. Pesan error generik: "Email atau password salah".
- CSRF: `SameSite=Lax` + cek header `Origin` pada semua request non-GET.
- 2FA TOTP untuk `admin` (fase 3b, opsional).
- Semua aksi staf (verifikasi, klaim, sembunyikan, kelola akun) masuk `audit_log`.
- Otorisasi di server per endpoint: `requireRole("moderator")`, dan petugas dicek scope-nya (`region_id` + `road_authority` laporan harus ada di `user_scopes`).

### Endpoint auth

| Method | Path | Akses | Keterangan |
|---|---|---|---|
| POST | `/api/auth/login` | publik | `{ email, password }` → set cookie, return `User` |
| POST | `/api/auth/logout` | staf | hapus sesi |
| GET | `/api/auth/me` | publik | `User` atau `401` |
| POST | `/api/auth/forgot-password` | publik | selalu `200` |
| POST | `/api/auth/reset-password` | publik | `{ token, password }` |
| POST | `/api/auth/accept-invite` | publik | `{ token, name, password }` |
| PATCH | `/api/auth/password` | staf | `{ current, next }` |
| GET/POST | `/api/admin/users`, `/api/admin/invites` | admin | kelola staf |
| PATCH | `/api/admin/users/:id` | admin | ubah role/scope, nonaktifkan |

### Yang perlu ditambah di frontend

- Halaman: `/masuk`, `/masuk/lupa`, `/masuk/reset`, `/masuk/undangan`, `/dasbor` (antrean review, laporan di wilayah petugas, kelola staf untuk admin).
- `proxy.ts` (nama baru `middleware.ts` di Next 16) untuk redirect `/dasbor/**` ke `/masuk` kalau tidak ada cookie. Pengecekan sebenarnya tetap di server.
- `lib/api/auth.ts` + `lib/api/admin.ts` mengikuti pola file `lib/api` lain (supaya `check:boundaries` tetap lolos).
- Tombol "Klaim perbaikan" di `RepairActions` hanya muncul untuk petugas yang punya scope.

---

## 5. Endpoint publik (dari TODO di `lib/api`)

Semua response mengikuti tipe di `lib/types.ts`. Error selalu `{ code, message }` (dibaca oleh `ApiError` di `lib/api/client.ts`), pesan dalam bahasa Indonesia.

| Method | Path | Fungsi frontend | Catatan server |
|---|---|---|---|
| GET | `/reports?danger=&types=&status=&age=&regionId=&provinceId=&openOnly=&repairedOnly=&sort=&limit=&bbox=&minUpvotes=` | `getReports` | array dikirim comma-separated (`toQuery`) |
| GET | `/reports/:id` | `getReportById` | 404 → UI menampilkan "tidak ditemukan" |
| GET | `/reports/nearby?lat=&lng=&type=&radius=20` | `findDuplicateReports` | `ST_DWithin` |
| POST | `/reports` (multipart) | `submitReport` | **klasifikasi ulang foto di server** (jangan percaya hasil klien), resolve daerah, cek duplikat, rate limit per device + IP |
| POST | `/reports/:id/upvote` | `toggleUpvote` | toggle, unik per `device_hash` |
| POST | `/reports/:id/fix-confirmations` (multipart) | `submitFixConfirmation` | cek radius 30 m, satu per device, klasifikasi mode `fix_confirmation`, lalu hitung ulang status. Kode error: `not_road`, `too_far`, `already_confirmed`, `not_applicable` |
| POST | `/classify` (multipart: photo, context) | `classifyPhoto` | proxy ke service ML |
| GET | `/provinces`, `/regions`, `/regions/:prov/:slug` | `lib/api/regions.ts` | |
| GET | `/regions/lookup?lat=&lng=` | `resolveRegion` | `ST_Covers` ke `regions.boundary` (bagian 10) |
| GET | `/stats/regions/:id`, `/stats/national` | `getRegionStats`, `getNationalStats` | dihitung dengan `computeStats()` (bagian 10) |
| GET | `/leaderboard?metric=&view=&province=&minReports=&search=` | `getLeaderboard` | |
| GET | `/places?q=` | `getPlaces` | fase 5 |
| POST | `/routes/check` | `checkRoute` | fase 5: OSRM (alternatives) + logika buffer/skor dari `lib/domain/routeScore.ts` |

Endpoint staf (butuh login):

| Method | Path | Role |
|---|---|---|
| GET | `/api/staff/review-queue` | moderator |
| POST | `/api/staff/reports/:id/verify` / `/reject` / `/hide` | moderator |
| POST | `/api/staff/fix-confirmations/:id/accept` / `/reject` | moderator |
| POST | `/api/staff/reports/:id/start-repair` | petugas (scope) |
| POST | `/api/staff/reports/:id/claim-fix` (opsional foto) | petugas (scope) |

Fungsi yang juga perlu diganti: `getReportByIdForMetadata`, `getRegionForMetadata`, `getRegionStatsForMetadata` (dipakai `generateMetadata`/OG image). Di mode real ini query DB langsung di server, tidak lewat HTTP.

---

## 6. Anti-abuse untuk warga anonim

`lib/device.ts` sendiri menulis bahwa device id hanya penjaga UX dan gampang di-reset. Server wajib:

- Rate limit per `device_hash` **dan** per IP (mis. 10 laporan/jam, 60 upvote/jam). Simpan di Postgres dulu; pindah ke Redis/Upstash kalau perlu.
- Foto: maksimal 10 MB, cek magic bytes (JPEG/PNG/WebP), resize ke maks 1600 px, **hapus EXIF** (ada GPS dan info perangkat), simpan dengan nama acak.
- Laporan dengan `needs_human_review` masuk antrean moderator dan tidak dihitung di statistik sampai diverifikasi.
- Opsional nanti: Cloudflare Turnstile di form lapor kalau spam mulai muncul.
- Opsional nanti: blur wajah/plat nomor di foto.

---

## 7. Integrasi ML

- Service FastAPI kecil: `POST /classify` → `ClassificationResult`, memuat model ONNX hasil export `ml/weights/`.
- Pemetaan kelas sudah ada di `ml/README.md` (kelas 3 "other corruption" tidak pernah dikembalikan).
- **Celah:** detektor YOLO tidak menghasilkan `is_road`/`road_confidence`. Perlu model tambahan (klasifikasi jalan vs bukan, atau zero-shot CLIP) atau aturan sederhana. Perlu diputuskan dengan yang pegang ML.
- `severity`/`danger_level`/`needs_human_review` diturunkan dari deteksi + confidence; sebaiknya logikanya disamakan dengan `lib/domain/classification.ts`.
- Sebelum model siap: endpoint `/classify` di server bisa memakai mock classifier yang sudah ada, supaya fase 2 tidak menunggu ML.

---

## 8. Tahapan kerja

| Fase | Isi | Selesai kalau |
|---|---|---|
| **0. Fondasi** | docker-compose (PostGIS + MinIO), Drizzle + migrasi, `.env` baru (`DATABASE_URL`, `DEVICE_SALT`, `S3_*`, `ML_URL`, `SMTP_*`), seed provinsi/daerah + laporan dari `lib/mock/seed.ts` | `npm run db:migrate && npm run db:seed` jalan, data mock ada di DB |
| **1. API baca** | reports list/detail/nearby, regions, stats, leaderboard, fungsi `*ForMetadata` | Semua halaman tampil normal dengan `USE_MOCK=false` |
| **2. API tulis (anonim)** | upload foto, `POST /reports`, upvote, fix confirmation, `/classify` (masih mock), rate limit | Alur `/lapor` dan konfirmasi perbaikan jalan ujung ke ujung |
| **3. Login + dasbor staf** | tabel auth, endpoint auth, undangan via email, `/masuk`, `/dasbor`, antrean review, klaim petugas, audit log | Admin bisa undang moderator & petugas; petugas bisa klaim, warga mengonfirmasi |
| **4. ML** | service FastAPI + ONNX, ganti mock classifier | Foto asli diklasifikasi model |
| **5. Rute & tempat** | OSRM (data OSM DKI Jakarta saja, lihat bagian 10), geocoder (Photon/Nominatim self-host atau API berbayar) | `/cek-rute` jalan untuk lokasi bebas, bukan hanya preset |
| **6. Produksi** | test (vitest untuk domain + integration test API), deploy, backup DB, monitoring error | Bisa dipakai publik |

Kontrak tetap: jangan ubah bentuk tipe di `lib/types.ts` tanpa kesepakatan, karena frontend bergantung padanya. Kalau perlu field baru, tambahkan (jangan ganti nama).

---

## 9. Hal yang perlu disepakati dengan Antonius

1. **Login warga:** tetap tanpa login (sesuai UI sekarang) dan login hanya untuk staf? Atau ada akun warga opsional?
2. **Backend di repo yang sama** (Next.js Route Handlers) atau server terpisah (mis. Express/FastAPI)? Rencana ini memilih repo yang sama.
3. **Hosting & budget:** Vercel + Supabase/Neon (Postgres+PostGIS) + R2 itu paling murah untuk mulai. Service ML dan OSRM butuh VPS sendiri.
4. **Siapa pegang apa:** misalnya satu orang backend + auth, satu orang ML + integrasi frontend.
5. **Email** untuk undangan/reset password: Resend, Brevo, atau SMTP lain.

---

## 10. Perubahan setelah plan disetujui

Dicatat saat Fase 0 dimulai (8 Desember 2026). Bagian 1–9 di atas tetap berlaku kecuali yang tertulis di sini.

### Keputusan dari bagian 9

| Pertanyaan | Keputusan |
|---|---|
| Login warga | Tetap tanpa login; login hanya untuk staf (bagian 1). |
| Lokasi backend | Repo yang sama, Next.js Route Handlers. |
| Hosting | **Vercel.** Database dan foto memakai layanan terkelola (lihat di bawah); service ML dan OSRM tetap di VPS terpisah. |
| Pembagian tugas | Backend dan login: arlxaa. Frontend dan ML: Antonius-Ricky. |
| Email (undangan, reset password) | Tanpa layanan email: admin menyalin link undangan dan reset dari dasbor, lalu mengirimkannya sendiri (diputuskan di Fase 3). |

### Keputusan 13 Desember 2026

- **Data peta untuk rute (OSRM) hanya DKI Jakarta**, juga di produksi, karena data seluruh Indonesia atau Jawa terlalu berat. Ini menggantikan "Indonesia/Jawa" di bagian 8. `/cek-rute` hanya melayani rute di dalam Jakarta, di mode mock dan database: semua 12 preset tempat ada di Jakarta, dan titik di luar `ROUTE_AREA` (`lib/domain/limits.ts`, kotak di sekitar Jakarta) dijawab `outside_coverage`. Keputusan ini tidak membatasi wilayah laporan warga.
- **Foto laporan dan konfirmasi perbaikan hanya dari kamera di dalam aplikasi**, bukan dari galeri. Lokasi GPS dan waktu dicatat saat memotret, lalu diperiksa lagi di server: foto maksimal 1 jam, akurasi GPS maksimal 100 m, pin laporan maksimal 50 m dari titik foto, dan radius konfirmasi 30 m diukur dari titik foto. Aturannya ada di `lib/domain/captureProof.ts` dan angkanya di `lib/domain/limits.ts`.
  - `POST /reports` wajib membawa `capture_lat`, `capture_lng`, `capture_accuracy`, dan `capture_age_ms`. `POST /reports/:id/fix-confirmations` wajib membawa `capture_accuracy` dan `capture_age_ms`.
  - Migrasi `0004_capture_proof` menambah kolom di `reports` dan `fix_confirmations`. Titik foto tidak ditampilkan ke publik, hanya waktu dan akurasinya.
  - GPS palsu tetap mungkin, dan warga tanpa kamera atau GPS tidak bisa melapor.

### Keputusan 19 Desember 2026 (perlindungan dari laporan palsu)

Siapa pun bisa memanggil API tanpa aplikasi, dengan lokasi dan foto apa saja. Keputusan berikut mengurangi dampaknya. Aturannya dipakai bersama oleh mock dan server.

- **Status "Diperbaiki" butuh 2 konfirmasi warga ditambah klaim instansi atau persetujuan moderator.** Kalau 2 warga mengonfirmasi tanpa klaim, statusnya `repair_reported` ("Perbaikan Menunggu Verifikasi"), tetap dihitung terbuka, dan masuk antrean moderator. Moderator menyetujui (`POST /staff/reports/:id/approve-repair`) atau menolak (`reject-repair`; konfirmasi "sudah diperbaiki" itu tidak dihitung lagi). Aturannya di `lib/domain/repairStatus.ts`. Migrasi `0005_repair_verification` menambah `reports.repair_verified_at` dan `repair_verified_by`.
- **Peringkat daerah hanya dari laporan terverifikasi.** Terverifikasi berarti `verified_at` terisi: moderator memverifikasi, atau petugas memulai atau mengklaim perbaikan (dua aksi ini sekarang juga mengisi `verified_at`). Laporan seperti ini mendapat lencana "Terverifikasi". Halaman daerah dan angka nasional tetap menampilkan laporan yang belum diverifikasi.
- **Jawaban pelapor "pernah menyebabkan kecelakaan" dan "gelap" baru menaikkan tingkat bahaya setelah laporan terverifikasi.** Sebelumnya tingkat bahaya hanya dari foto (`verifiedDanger` di `lib/domain/newReport.ts`).
- **Laporan mencurigakan ditahan untuk moderator, tidak ditolak** (`lib/domain/reportHold.ts`). Alasannya disimpan di `reports.review_reasons`: analisis foto ragu, perangkat yang belum punya laporan terverifikasi, laporan di samping laporan serupa dengan pilihan "Bukan yang sama", foto sama dengan foto dari tempat lain, atau lebih dari 15 laporan per jam di satu daerah.
  - **Duplikat dicek di server.** Laporan dengan jenis sama dalam radius 20 m dari laporan terbuka ditolak (`409 duplicate`) kecuali `not_duplicate=true` dikirim; kalau dikirim, laporan diterima tapi ditahan.
  - **Sidik foto (dHash 64-bit)** dihitung untuk setiap foto laporan dan konfirmasi (`photo_dhash`). Foto yang sama dengan foto lain (selisih maksimal 4 bit) dari lokasi lebih dari 50 m ditahan. Foto konfirmasi yang sama dengan foto mana pun yang tersimpan menunggu tinjauan. Foto yang hampir polos (gelap, buram) tidak pernah dicocokkan. Foto yang dipotong atau dicerminkan lolos dari dHash.
  - Migrasi `0006_abuse_guards` menambah kolom-kolom itu. Foto lama diberi sidik dengan `npm run db:backfill-fingerprints`.
- **Yang tetap belum bisa dibuktikan:** bahwa piksel foto berasal dari kamera, dan bahwa GPS asli. Itu hanya mungkin dengan aplikasi native (Play Integrity, App Attest).

### Yang masih berbeda dari rencana (per 13 Desember 2026)

- `ml/service` belum memeriksa header `X-Classify-Key`.
- Klaim perbaikan petugas (`claim-fix`) belum menerima foto.
- Tidak ada endpoint tolak laporan; moderator memakai `hide`.
- 2FA admin belum dibuat.
- Belum ada CI. Pengujian API berjalan lewat script (`db:check`, `db:write-check`, `db:staff-check`) yang dijalankan manual.

### Dampak hosting di Vercel

- **Database:** Postgres + PostGIS dari Vercel Marketplace (Neon atau Supabase). `DATABASE_URL` diisi URL pooled, migrasi memakai URL langsung (`DATABASE_URL_UNPOOLED`). Koneksi per instance dibatasi (`DATABASE_POOL_MAX`, default 5).
- **Foto:** filesystem Vercel tidak permanen, jadi foto disimpan di object storage: **Vercel Blob** di produksi, disk lokal saat development (Fase 2).
- **Batas body request 4,5 MB** di Vercel Functions. Dampaknya ke upload foto ada di "Catatan untuk Fase 2" di bawah.
- **Service ML** berjalan di VPS dan dipanggil dari Vercel lewat internet, bukan jaringan privat. Perlu header rahasia bersama (misalnya `X-Classify-Key`) di `ml/service`, dikoordinasikan dengan Antonius.
- **Rate limit** disimpan di Postgres, karena memori tidak dibagi antar instance serverless.

### Perubahan teknis dari bagian 2 dan 3

- **Tanpa MinIO.** Development cukup Postgres di Docker; foto lokal disimpan di disk.
- **Driver `pg`** (node-postgres) untuk Drizzle.
- **`status` laporan tidak disimpan sebagai kolom cache.** Status dihitung saat dibaca dengan `resolveRepairStatus()` (`lib/domain/repairStatus.ts`), jadi tidak mungkin berbeda dengan aturan domain. Akibatnya untuk Fase 1: filter status, urutan, dan `limit` di daftar laporan diterapkan **setelah** status dihitung, bukan di SQL. Kalau `limit` dipasang di SQL lebih dulu, laporan yang statusnya cocok bisa ikut terpotong. Kolom cache bisa ditambah nanti kalau data membesar.
- **Tabel `region_daily_stats` tidak dibuat.** `computeStats()` sudah merekonstruksi tren 12 minggu dari `reported_at` dan `fixed_at`.
- **`fix_confirmations` memakai satu kolom `review_status`** (`none`, `pending`, `accepted`, `rejected`) sebagai pengganti `needs_human_review` + `review_status`. `pending` sama dengan `needs_human_review = true` di kontrak; `rejected` diabaikan saat menghitung status.
- **Hasil klasifikasi disimpan untuk audit** di `reports` dan `fix_confirmations` (kolom `classification` dan `model_version`). `reports` juga punya `needs_human_review` serta `hidden_at` dan `hidden_reason` untuk moderasi.
- **Nilai enum dijaga constraint CHECK** yang dibuat dari daftar di `lib/domain/enums.ts`. Kalau daftar itu berubah (misalnya ada jenis kerusakan baru dari model ML), perlu migrasi baru lewat `npm run db:generate`. `npm test` gagal kalau migrasinya lupa dibuat.
- **`reports.upvotes` dijaga trigger database**, sehingga selalu sama dengan jumlah baris di `upvotes`.
- **Seed hanya untuk database lokal.** `db:seed` dan `db:reset` menolak jalan kalau `DATABASE_URL` bukan localhost, supaya laporan dan dukungan tiruan tidak masuk produksi.
- **Tabel login staf** (`users`, `sessions`, `auth_tokens`, `audit_log`) dibuat di Fase 3, bukan Fase 0.
- **Batas wilayah (`regions.boundary`) belum ada datanya.** Kolomnya sudah dibuat. Sampai datanya diimpor, daerah sebuah laporan ditentukan dari pusat daerah terdekat, sama seperti mock. Cara ini hanya untuk development: dengan 18 daerah, laporan dari luar daerah-daerah itu akan masuk ke daerah yang salah (lihat "Wajib sebelum rilis").
- **Klasifikasi foto lewat backend** (`/api/classify` memanggil `CLASSIFY_URL` dari server). File model ML tidak ada di git, jadi saat development tanpa `CLASSIFY_URL` backend memakai classifier mock. Di produksi hal itu ditolak. Karena itu `lib/server` boleh memuat `lib/mock/classifier`, hanya lewat `await import()`. `npm run check:boundaries` tetap menolak impor `lib/mock` lain dari kode server.

### Perubahan dari Fase 1 (API baca)

- **Statistik daerah di `/stats/regions/:id`**, bukan `/regions/:id/stats`. Next.js tidak bisa punya folder `[id]` dan `[provinceId]` di level yang sama di bawah `app/api/regions/`.
- **Fungsi metadata ada di `lib/api/metadata.ts`**, khusus server (`import "server-only"`), dan membaca database langsung. `check:boundaries` mengizinkan file itu mengimpor `lib/server`, dan hanya file server di `app/` yang boleh mengimpornya.
- **Filter, urutan, leaderboard, statistik nasional, dan laporan terdekat ada di `lib/domain`** (`reportQuery.ts`, `leaderboard.ts`, `regions.ts`, `stats.ts`) dan dipakai bersama oleh mock dan server. SQL hanya menyaring kolom yang tersimpan lebih dulu. `npm run db:check` membandingkan hasil API dengan mock.
- **Daftar provinsi dan daerah di mode database diurutkan menurut nama**, karena database tidak menyimpan urutan tetap seperti di `lib/mock/geo.ts`.
- **`/regions/lookup` memakai `ST_Covers`**, karena `ST_Contains` tidak mendukung tipe `geography`. Selama batas wilayah belum diimpor, server memakai pusat terdekat, kecuali saat `VERCEL_ENV=production`. Di produksi, titik di luar batas wilayah dijawab `404 outside_coverage`.
- **Response API tidak di-cache** (`Cache-Control: no-store`), karena laporan berisi field per perangkat. Cache bisa ditambah nanti untuk endpoint yang tidak bergantung pada perangkat.

### Perubahan dari Fase 2 (API tulis)

- **Foto diproses di server sebelum dianalisis atau disimpan** (`lib/server/photos.ts`). Jenis file dibaca dari isinya (JPEG, PNG, WebP), lalu foto didekode dan disimpan ulang sebagai JPEG maksimal 1600 px. Proses ini membuang EXIF (posisi GPS dan info HP) dan memutar foto sesuai orientasinya. Batas upload 4 MB, di bawah batas body Vercel 4,5 MB.
- **HEIC ditolak dengan pesan yang jelas** (`415 heic_not_supported`), berisi cara mengirim JPG. HEIC yang bisa dibaca browser sudah dikompres jadi JPEG sebelum dikirim.
- **Foto disimpan di disk lokal saat development** (`PHOTO_DIR`, default `.data/photos`) dan disajikan oleh `/api/photos/:name`. Nama filenya acak, jadi foto hanya bisa ditemukan lewat laporannya. Di Vercel, foto belum bisa disimpan (`503 storage_unavailable`). Vercel Blob dipasang bersama persiapan produksi.
- **Produksi menolak semua foto warga** (`503 photos_disabled`), termasuk di `/api/classify`, sampai blur wajah dan plat nomor siap.
- **Klasifikasi di server** (`lib/server/classify.ts`). `CLASSIFY_URL` menunjuk ke service ML, dan `CLASSIFY_KEY` dikirim sebagai header `X-Classify-Key`. Tanpa `CLASSIFY_URL`, development memakai classifier mock, sedangkan produksi menolak (`503 classifier_unavailable`). Laporan dan konfirmasi selalu dianalisis ulang saat dikirim, dan hasil dari browser tidak ikut dikirim.
- **Rate limit disimpan di tabel `rate_limits`** dengan jendela tetap per jam. Hitungannya per hash perangkat dan per hash IP (HMAC dengan `DEVICE_SALT`), jadi IP tidak tersimpan. Angkanya ada di `RATE_LIMITS` (`lib/server/rateLimit.ts`). Jendela yang lebih tua dari sehari dihapus sambil jalan. IP dibaca dari `x-forwarded-for`, yang di Vercel diisi oleh platform.
- **Endpoint tulis wajib membawa `X-Device-Id`** (`400 device_required`).
- **Aturan bersama di `lib/domain`**: `newReport.ts` (jenis, keparahan, bahaya, dan nilai default laporan baru) dan `fixConfirmation.ts` (urutan pengecekan, penilaian foto, dan pesan). Mock dan server memakai fungsi yang sama.
- **Aman dari dua request bersamaan.** Toggle dukungan mengunci baris laporan. Konfirmasi kedua dari perangkat yang sama ditolak constraint UNIQUE, dijawab `already_confirmed`, dan fotonya dihapus.
- **`POST /reports` dari luar wilayah dijawab `422 outside_coverage`** (bukan 404 seperti `/regions/lookup`), dan hanya terjadi di produksi.
- **Berbeda dari bagian 5 dan 6.** Server tidak menolak laporan duplikat, karena UI sudah menampilkan laporan terdekat sebelum kirim. Laporan dengan `needs_human_review` masih dihitung di statistik sampai antrean moderator ada di Fase 3. Sejak Fase 3, laporan itu tidak dihitung sampai diperiksa staf.

### Perubahan dari Fase 3 (login dan dasbor staf)

- **Undangan dan reset password tanpa email.** Admin menyalin link dari dasbor dan mengirimkannya sendiri. Admin pertama, dan link reset untuk admin yang lupa password, dibuat lewat script: `npm run staff:create-admin` dan `npm run staff:reset-link`. Halaman `/masuk/lupa` dan endpoint `forgot-password` tidak dibuat.
- **Link sekali pakai dengan rahasia di fragment URL** (`/masuk/undangan#t=…`), supaya rahasianya tidak tercatat di log server dan tidak bocor lewat header `Referer`. Undangan berlaku 72 jam. Link reset berlaku 24 jam, bukan 1 jam, karena dikirim manual. Database hanya menyimpan SHA-256 dari rahasia link dan token sesi.
- **Password memakai argon2id bawaan Node** (`crypto.argon2`, Node 24.7 ke atas), tanpa paket npm tambahan. `package.json` mengunci Node 24 lewat `engines`.
- **Endpoint auth sedikit berbeda dari bagian 4.** Ganti password memakai `POST /api/auth/password` dengan `{ current_password, new_password }`. Ada tambahan `POST /api/auth/invite` (membaca isi undangan), `DELETE /api/admin/invites/:id`, `POST /api/admin/users/:id/reset-link`, dan `GET /api/admin/audit-log`. Endpoint kerja staf ada di `/api/staff/...`. Daftar lengkapnya di catatan Fase 3 ([`backend-notes.md`](backend-notes.md)).
- **Batas login**: 5 kali gagal per 15 menit untuk satu email dari satu jaringan, ditambah 50 kali gagal per 15 menit per jaringan. Hitungannya disimpan di tabel `rate_limits`. Setiap percobaan dihitung secara atomik sebelum password diperiksa, lalu dikembalikan kalau passwordnya benar. Dengan begitu, request yang dikirim bersamaan tidak bisa melewati batas.
- **Sesi sesuai bagian 4**, ditambah cookie penanda `al_staff` tanpa rahasia, supaya browser warga tidak memanggil `/api/auth/me`.
- **Klaim perbaikan hanya oleh petugas**, admin dan moderator tidak. Tombol klaim ada di `/dasbor` dan di halaman laporan (`RepairActions`).
- **Wilayah petugas** adalah pasangan daerah dan jenis jalan (tabel `user_scopes`). Laporan dengan jenis jalan `unknown` masuk ke semua wilayah di daerahnya.
- **Laporan yang ditandai AI dan belum diperiksa staf tidak dihitung di statistik**, sampai diverifikasi moderator atau mulai diperbaiki petugas (`awaitsReview` di `lib/domain/staff.ts`).
- **Skema**: tabel `users`, `sessions`, `user_scopes`, `auth_tokens`, dan `audit_log`, kolom `reports.claimed_by_user_id`, `fix_confirmations.reviewed_by` dan `reviewed_at`, serta constraint CHECK untuk `reports.hidden_reason` (migrasi `0003_staff_auth`).
- **Log audit ditulis di transaksi yang sama dengan perubahannya** dan menyimpan IP staf. Akun staf dinonaktifkan, tidak dihapus.
- **`db:reset` mempertahankan akun staf**, beserta sesi dan wilayahnya. Log audit ikut dikosongkan bersama laporan.
- **2FA untuk admin belum dibuat.**

### Perubahan dari Fase 5 (rute dan tempat)

- **Geocoder: Photon** (`GEOCODER_URL`), dipasang sendiri di VPS yang sama dengan OSRM. Saat development, instance publik komoot boleh dipakai sesekali. Tanpa `GEOCODER_URL`, development mencari di preset tempat dan produksi menolak (`503`).
- **Pencarian tempat di `GET /places?q=&lat=&lng=`**, dengan fungsi baru `searchPlaces` di `lib/api/route.ts` dan tipe baru `PlaceSearchResult`. `GET /places` tanpa `q` tetap mengembalikan preset untuk `getPlaces`. Kotak tempat di UI belum memakai pencarian; titik bebas dipilih lewat klik peta atau "Lokasi saya".
- **OSRM dengan dua graf.** Graf mobil dipakai mobil apa adanya dan motor tanpa jalan tol (`exclude=toll`). Graf sepeda opsional (`ROUTING_BICYCLE_URL`); tanpa itu, sepeda memakai graf mobil tanpa tol dengan kecepatan 15 km/jam. Tanpa `ROUTING_URL`, development memakai garis rute tiruan dan produksi menolak (`503`). Karena itu `lib/server` juga boleh memuat `lib/mock/routeGeometry` lewat `await import()`.
- **Logika buffer dan skor ada di `lib/domain/routeCheck.ts`**, dipakai mock dan server. Bobot dan rumus skornya tetap di `routeScore.ts`.
- **Data OSM untuk development hanya DKI Jakarta** (`npm run osrm:prepare`), bukan Indonesia atau Jawa, supaya ringan. Cakupan untuk produksi diputuskan bersama ukuran VPS di Fase 6.
- **Batas per jam**: cek rute 120 per perangkat dan 600 per jaringan, cari tempat 300 dan 1500. Daftar preset tidak dibatasi.

### Catatan untuk Fase 2 (upload foto)

Diputuskan di Fase 2: batas upload di server 4 MB dengan pesan yang jelas, dan HEIC ditolak dengan pesan, belum dikonversi (lihat "Perubahan dari Fase 2" di atas). Catatan aslinya:

- **HEIC (foto iPhone).** UI menerima HEIC, tetapi `sharp` versi bawaan npm umumnya tidak bisa membacanya karena codec HEVC tidak ikut dipaketkan. Server harus mengenali HEIC dari isi file (magic bytes), lalu mengonversinya ke JPEG (misalnya dengan decoder WASM) atau menolaknya dengan pesan yang jelas. Yang tidak boleh: gagal tanpa pesan, atau menyimpan file yang tidak bisa diproses.
- **Batas body 4,5 MB di Vercel** (bawaan Vercel Functions), sedangkan batas foto di UI 10 MB (`MAX_PHOTO_BYTES`). Browser biasanya sudah mengompres foto ke JPEG maksimal 1600 px sebelum diunggah (`lib/utils/image.ts`), jadi hasilnya jauh di bawah 4,5 MB. Yang bisa lolos tanpa kompresi adalah HEIC yang tidak bisa didekode browser desktop. Ada dua pilihan:
  - batas upload di server di bawah 4,5 MB, dengan pesan error yang jelas;
  - upload langsung dari browser ke Blob. Akibatnya foto mentah sudah tersimpan sebelum diproses, dan itu bertentangan dengan syarat blur di bawah.

  Usulan: pakai batas di server.

### Wajib sebelum rilis

- **Blur wajah dan plat nomor** sebelum foto warga disimpan di produksi. Sampai fitur ini ada, produksi tidak boleh menerima foto asli warga. Dikerjakan bersama tim lain; koordinasinya di luar dokumen ini.
- **Data batas wilayah semua kabupaten/kota** diimpor ke `regions.boundary`, lalu daerah laporan ditentukan dengan batas itu (`ST_Covers`). Penentuan dari pusat terdekat tidak boleh dipakai di produksi.
- **OSRM dan Photon di VPS**: datanya mencakup seluruh wilayah layanan, dan keduanya hanya bisa dipakai server AwasLubang, karena keduanya tidak punya login (lihat catatan Fase 5 di [`backend-notes.md`](backend-notes.md)).

Setup development: [`backend-dev.md`](backend-dev.md). Catatan perkembangan per fase: [`backend-notes.md`](backend-notes.md).
