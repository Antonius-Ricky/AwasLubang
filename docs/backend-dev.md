# Backend: setup untuk development

Panduan menjalankan database lokal AwasLubang. Rencana besarnya ada di [`backend-plan.md`](backend-plan.md); bagian 10 di sana mencatat keputusan yang berubah sejak plan disetujui. Catatan perkembangan per fase untuk frontend dan ML ada di [`backend-notes.md`](backend-notes.md).

## Prasyarat

- Node 24 dan npm 11
- **Docker Desktop yang sedang berjalan.** CLI saja tidak cukup: `docker info` harus berhasil. Kalau muncul error `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`, buka Docker Desktop dan tunggu sampai statusnya "running".

## Pertama kali

Semua perintah dijalankan dari folder repo.

1. Pasang dependensi:

   ```bash
   npm install
   ```

2. Buat file env lokal dari contoh:

   ```bash
   cp .env.example .env.local
   ```

   Lalu isi `DEVICE_SALT` di `.env.local` dengan string acak (minimal 32 karakter). Buat dengan:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   `.env.local` tidak ikut ke git. Jangan ganti `DEVICE_SALT` setelah database berisi data asli, karena aturan satu dukungan dan satu konfirmasi per perangkat bergantung padanya.

3. Nyalakan database (pertama kali mengunduh image `postgis/postgis:17-3.5`, sekitar 220 MB):

   ```bash
   npm run db:up
   ```

   Database berjalan di `localhost:5433` (bukan 5432, supaya tidak bentrok dengan Postgres lain). Datanya tersimpan di volume Docker `awaslubang-db`, jadi tetap ada walau container dimatikan.

4. Buat tabel:

   ```bash
   npm run db:migrate
   ```

5. Isi data dari mock (38 provinsi, 18 daerah, sekitar 260 laporan beserta konfirmasi dan dukungannya):

   ```bash
   npm run db:seed
   ```

   Seed hanya mau jalan kalau `DATABASE_URL` menunjuk ke localhost, karena isinya data tiruan.

6. Cek hasilnya:

   ```bash
   npm run db:check
   ```

   Semua baris harus `ok`, termasuk "Derived status matches the mock", "Support counts match the mock", dan bagian "Read API" yang membandingkan hasil API dengan mock.

## Sehari-hari

| Perintah | Fungsi |
|---|---|
| `npm run db:up` | Menyalakan database dan menunggu sampai siap |
| `npm run db:down` | Mematikan database (data tetap ada) |
| `npm run db:check` | Cek kesehatan database (hanya membaca) |
| `npm run db:reset` | **Menghapus semua data** lalu mengisi ulang dari mock. Seperti `db:seed`, hanya mau jalan kalau `DATABASE_URL` menunjuk ke localhost |

Tanggal laporan hasil seed mengikuti hari saat seed dijalankan, sedangkan mock menghitung ulang relatif terhadap "hari ini". Kalau mau membandingkan halaman versi database dengan versi mock di hari lain, jalankan `npm run db:reset` dulu.

## Mode database

Secara default UI memakai mock (`NEXT_PUBLIC_USE_MOCK=true`). Untuk memakai database lewat API di `app/api/`:

1. Pastikan database jalan (`npm run db:up`) dan sudah di-seed.
2. Di `.env.local`, ubah `NEXT_PUBLIC_USE_MOCK` menjadi `false`.
3. Jalankan ulang `npm run dev`. Nilai `NEXT_PUBLIC_*` dibaca saat server dev atau build dimulai, jadi perubahan tidak terbaca sebelum di-restart.

Yang sudah jalan: semua halaman baca (beranda, peta, daerah, detail laporan, gambar OG). Yang belum: kirim laporan, "Saya juga kena", konfirmasi perbaikan (Fase 2), dan cek rute (Fase 5). Halamannya tetap tampil dengan pesan "belum tersedia". Daftar endpoint dan format error ada di [`backend-notes.md`](backend-notes.md).

## Mengubah skema

1. Ubah `lib/server/db/schema.ts`.
2. Buat migrasi: `npm run db:generate`, lalu baca SQL baru di folder `drizzle/`.
3. Jalankan: `npm run db:migrate`, lalu commit file migrasinya.

Constraint CHECK untuk kolom enum dibuat dari daftar di `lib/domain/enums.ts`. Jadi kalau daftar itu berubah (misalnya ada jenis kerusakan baru), langkah 2 dan 3 tetap perlu dijalankan walau `schema.ts` tidak disentuh. `npm test` gagal sampai migrasinya dibuat (`lib/server/db/schema.test.ts`).

Bagian khusus Postgres (ekstensi PostGIS, kolom `location` dan `boundary`, trigger penghitung dukungan) ditulis tangan di `drizzle/0001_postgis.sql`, bukan di skema TypeScript. Untuk mengubahnya, buat migrasi kosong dengan `npx drizzle-kit generate --custom --name <nama>` dan tulis SQL-nya sendiri.

Jangan pakai `drizzle-kit push`: perintah itu membandingkan dengan database langsung dan akan mencoba menghapus kolom PostGIS yang tidak ada di skema TypeScript.

## Struktur

| Folder | Isi |
|---|---|
| `app/api/` | Route handler (endpoint HTTP). Isinya tipis: membaca parameter, memanggil `lib/server`, mengirim JSON |
| `lib/server/` | Kode khusus server: query baca (`reports.ts`, `regions.ts`, `stats.ts`), validasi parameter (`params.ts`), format response dan error (`http.ts`), hash device id. Tidak boleh diimpor kode browser |
| `lib/server/db/` | Skema Drizzle, koneksi (`getDb()`), mapper baris database ke tipe domain |
| `lib/domain/` | Aturan bersama browser dan server: status perbaikan, filter dan urutan laporan (`reportQuery.ts`), statistik, leaderboard, skor rute, daftar enum (`enums.ts`), batas jarak dan ukuran (`limits.ts`) |
| `drizzle/` | File migrasi SQL (di-commit) |
| `scripts/db/` | Seed, reset, check (termasuk perbandingan API dengan mock di `api-parity.ts`) |

`npm run check:boundaries` menjaga batas impor antar lapisan: UI tidak boleh mengimpor `lib/mock`, kode browser tidak boleh mengimpor `lib/server`, `lib/server` tidak boleh mengimpor `lib/mock` atau `lib/api`, dan `lib/domain` harus tetap murni. Lima file di `lib/api` masih mengimpor `lib/mock` secara statis; daftar pengecualiannya ada di skrip dan hanya boleh berkurang. Satu pengecualian untuk server: `lib/server` boleh memuat `lib/mock/classifier` lewat `await import()`, untuk classifier tiruan saat development tanpa service ML. Satu pengecualian di `lib/api`: `lib/api/metadata.ts` (fungsi metadata untuk `generateMetadata` dan gambar OG) boleh mengimpor `lib/server`, wajib memuat `import "server-only"`, dan hanya boleh diimpor file server di `app/`.

## Produksi (Vercel)

- Database: Postgres dengan PostGIS dari integrasi Vercel Marketplace (Neon atau Supabase, keduanya mendukung PostGIS). Migrasi `0001_postgis.sql` menyalakan ekstensinya.
- Env di Vercel: `DATABASE_URL` diisi URL **pooled**, `DATABASE_URL_UNPOOLED` URL langsung (dipakai `drizzle-kit migrate`), dan `DEVICE_SALT` yang berbeda dari lokal.
- Migrasi dijalankan dari komputer developer atau CI dengan env produksi, bukan saat build Vercel.
- `db:seed` dan `db:reset` tidak untuk produksi. Keduanya menolak jalan di database selain localhost.

## Masalah umum

- **`failed to connect to the docker API`**: Docker Desktop belum jalan.
- **Port 5433 sudah dipakai**: ganti `"5433:5432"` di `docker-compose.yml` dan port di `DATABASE_URL` pada `.env.local`.
- **`DEVICE_SALT is missing`**: isi `DEVICE_SALT` di `.env.local` (langkah 2).
- **`already has N reports`** saat seed: database sudah terisi. Pakai `npm run db:reset` kalau memang mau mengulang dari awal.
- **`Refusing to seed ...` atau `Refusing to reset ...`**: `DATABASE_URL` tidak menunjuk ke localhost. Seed hanya untuk database lokal.
- **"Server sedang tidak bisa membaca data" (`503 db_unavailable`) di mode database**: database belum jalan. Jalankan `npm run db:up`.
- **`skip the seed is from an earlier day ...` di `db:check`**: tanggal di mock bergeser setiap hari, jadi perbandingan dengan mock hanya berlaku di hari seed dibuat. Jalankan `npm run db:reset` kalau perlu membandingkan lagi.
