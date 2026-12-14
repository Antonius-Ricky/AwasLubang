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
| `npm run db:write-check` | Menguji API tulis (laporan, dukungan, konfirmasi, rate limit) di database lokal, lalu menghapus lagi data ujinya. Hanya mau jalan kalau `DATABASE_URL` menunjuk ke localhost |
| `npm run db:staff-check` | Menguji login dan dasbor staf (undangan, peran, antrean review, klaim petugas, log audit) di database lokal, lalu menghapus lagi akun dan data ujinya. Hanya mau jalan kalau `DATABASE_URL` menunjuk ke localhost |
| `npm run db:route-check` | Menguji cek rute dengan OSRM sungguhan (hanya membaca). Butuh `ROUTING_URL` (lihat "Cek rute dengan OSRM") |
| `npm run osrm:prepare` | Mengunduh data OSM DKI Jakarta dan membangun graf OSRM. Cukup sekali; tambahkan `-- --fresh` untuk data yang lebih baru |
| `npm run osrm:up` | Menyalakan server rute OSRM (mobil di port 5000, sepeda di port 5001) |
| `npm run osrm:down` | Mematikan server rute OSRM |
| `npm run db:reset` | **Menghapus semua data** lalu mengisi ulang dari mock. Tabel rate limit dan log audit ikut dikosongkan, dan foto unggahan di folder foto lokal ikut dihapus. Akun staf tetap ada. Seperti `db:seed`, hanya mau jalan kalau `DATABASE_URL` menunjuk ke localhost |
| `npm run staff:create-admin -- --email <email>` | Mencetak link undangan admin (berlaku 72 jam). Dipakai untuk admin pertama |
| `npm run staff:reset-link -- --email <email>` | Mencetak link reset password (berlaku 24 jam), misalnya kalau satu-satunya admin lupa password |

Tanggal laporan hasil seed mengikuti hari saat seed dijalankan, sedangkan mock menghitung ulang relatif terhadap "hari ini". Kalau mau membandingkan halaman versi database dengan versi mock di hari lain, jalankan `npm run db:reset` dulu.

## Mode database

Secara default UI memakai mock (`NEXT_PUBLIC_USE_MOCK=true`). Untuk memakai database lewat API di `app/api/`:

1. Pastikan database jalan (`npm run db:up`) dan sudah di-seed.
2. Di `.env.local`, ubah `NEXT_PUBLIC_USE_MOCK` menjadi `false`.
3. Jalankan ulang `npm run dev`. Nilai `NEXT_PUBLIC_*` dibaca saat server dev atau build dimulai, jadi perubahan tidak terbaca sebelum di-restart.

Yang sudah jalan: semua halaman baca (beranda, peta, daerah, detail laporan, gambar OG), kirim laporan, "Saya juga kena", konfirmasi perbaikan, login dan dasbor staf, serta cek rute. Sampai OSRM dipasang, cek rute memakai garis rute tiruan (lihat "Cek rute dengan OSRM" di bawah). Daftar endpoint dan format error ada di [`backend-notes.md`](backend-notes.md).

### Foto dan klasifikasi

- Foto yang dikirim tersimpan di `.data/photos`, atau di folder `PHOTO_DIR` kalau diisi. Folder ini tidak ikut git, dan `npm run db:reset` ikut mengosongkannya.
- Tanpa `CLASSIFY_URL`, server memakai classifier mock yang membaca nama file (`lib/mock/classifier.ts`). Contohnya, `lubang-parah.jpg` jadi lubang parah dan `bukan-jalan.jpg` ditolak. Untuk konfirmasi perbaikan, `sudah-tambal.jpg` terbaca sudah diperbaiki dan `masih-rusak.jpg` masih rusak.
- Untuk memakai model asli, jalankan `ml/service`, lalu isi `CLASSIFY_URL=http://localhost:8000` di `.env.local`. Variabel ini khusus server, jadi tanpa awalan `NEXT_PUBLIC_`. Biarkan `NEXT_PUBLIC_CLASSIFY_URL` kosong di mode database.

### Mencoba konfirmasi perbaikan

Konfirmasi hanya bisa dikirim dalam radius 30 m dari titik laporan. Tombol "Dev: di lokasi" hanya ada di mode mock, jadi di mode database lokasinya dipalsukan lewat browser:

1. Di Chrome, buka DevTools, lalu menu ⋮ > More tools > Sensors.
2. Di bagian Location, pilih "Other…", lalu isi koordinat laporan. Koordinatnya tertera di halaman laporan.
3. Status "Diperbaiki" butuh dua perangkat berbeda. Pakai jendela Incognito sebagai perangkat kedua, karena device id disimpan di localStorage. Lokasinya perlu dipalsukan lagi di jendela itu.

### Login staf dan dasbor

Login staf hanya ada di mode database. Di mode mock, `/masuk` menampilkan "Login staf belum aktif di sini".

1. Jalankan `npm run db:migrate` kalau tabel staf belum ada.
2. Buat undangan admin pertama:

   ```bash
   npm run staff:create-admin -- --email admin@contoh.test
   ```

   Script mencetak link `http://localhost:3000/masuk/undangan#t=…`. Kalau server dev jalan di port lain, tambahkan `--url http://localhost:<port>`.
3. Buka link itu, lalu isi nama dan password. Akun langsung aktif dan masuk ke `/dasbor`. Password tidak pernah lewat baris perintah.
4. Di tab Staf, undang moderator atau petugas. Petugas butuh minimal satu wilayah tugas (daerah dan jenis jalan). Salin link yang muncul. Link itu hanya tampil sekali.
5. Satu browser hanya memegang satu sesi. Membuka link undangan di browser yang sedang login akan mengganti sesi itu. Pakai jendela Incognito atau browser lain untuk peran kedua.

Yang bisa dicoba:

- **Moderator**: verifikasi atau sembunyikan laporan di Antrean review. Laporan yang ditandai AI ada di atas, misalnya `demo-baru-dilaporkan` dari seed. Konfirmasi perbaikan yang perlu ditinjau ada di bawahnya.
- **Petugas**: di Wilayah saya, pilih "Mulai perbaikan" lalu "Klaim selesai diperbaiki". Tombol klaim juga muncul di halaman laporan yang masuk wilayahnya. Status "Diperbaiki" tetap butuh dua konfirmasi warga (lihat bagian sebelumnya).
- **Admin**: ubah peran, wilayah, atau status akun, buat link reset password, dan baca log audit.

Akun staf tidak ikut terhapus oleh `npm run db:reset`. Untuk menghapus akun uji lokal, jalankan `docker compose exec db psql -U awaslubang -d awaslubang -c "DELETE FROM audit_log; DELETE FROM auth_tokens; DELETE FROM users"`. Perintah ini menghapus semua akun staf, sesi, wilayah tugas, dan log audit di database lokal. Kalau ada laporan yang pernah diklaim petugas atau konfirmasi yang pernah ditinjau moderator, jalankan `npm run db:reset` lebih dulu, karena baris itu masih merujuk akun staf.

### Cek rute dengan OSRM

Tanpa `ROUTING_URL`, server development memakai garis rute tiruan, sama seperti mode mock. Untuk jalan sungguhan, pakai OSRM dengan data DKI Jakarta (sekitar 76 MB). Data Pulau Jawa sengaja tidak dipakai di lokal karena jauh lebih berat. Cakupan data untuk produksi diputuskan di Fase 6.

1. Pastikan Docker Desktop sedang berjalan.
2. Siapkan data (cukup sekali):

   ```bash
   npm run osrm:prepare
   ```

   Script ini mengunduh `jakarta.osm.pbf` dari download.openstreetmap.fr (sekitar 76 MB) ke `.data/osrm/` dan memeriksa MD5-nya. Lalu script membangun graf mobil (dipakai mobil dan motor) di `.data/osrm/car/` dan graf sepeda di `.data/osrm/bicycle/` lewat Docker. Pertama kali, Docker juga mengunduh image `ghcr.io/project-osrm/osrm-backend:v26.11.0-debian` (sekitar 122 MB). Kalau koneksi putus, unduhan dilanjutkan sendiri. Kalau script tetap berhenti, jalankan lagi perintah yang sama: unduhan dilanjutkan dari bagian yang sudah ada, dan file data yang sudah lengkap dipakai ulang. Server itu bisa lambat: saat dicoba, unduhannya makan waktu lebih dari satu jam. Membangun kedua graf kurang dari satu menit.

3. Nyalakan server rute:

   ```bash
   npm run osrm:up
   ```

   Graf mobil ada di `localhost:5000`, graf sepeda di `localhost:5001`. Keduanya tidak ikut menyala dengan `npm run db:up`.
4. Tambahkan dua baris ini di `.env.local`, lalu jalankan ulang `npm run dev`:

   ```bash
   ROUTING_URL=http://localhost:5000
   ROUTING_BICYCLE_URL=http://localhost:5001
   ```

5. Cek hasilnya:

   ```bash
   npm run db:route-check
   ```

   Script ini mengecek rute antar preset Jakarta dengan ketiga kendaraan, memastikan rute motor tidak lewat jalan tol, dan memastikan titik di Bandung dan Depok dijawab "di luar peta". Script hanya membaca database.

Data ini hanya mencakup DKI Jakarta, jadi rute di Bandung, atau dengan titik di luar Jakarta, dijawab `422 outside_coverage`. Server rute dimatikan dengan `npm run osrm:down`. Untuk memperbarui data, jalankan `npm run osrm:down`, lalu `npm run osrm:prepare -- --fresh`, lalu `npm run osrm:up`.

Tanpa `ROUTING_BICYCLE_URL`, sepeda memakai graf mobil tanpa jalan tol, dan waktu tempuhnya dihitung dari kecepatan 15 km/jam.

### Pencarian tempat

`GET /api/places?q=` memakai geocoder Photon di `GEOCODER_URL`. Tanpa variabel ini, development hanya mencari di 12 preset tempat, sedangkan produksi menolak (`503 geocoder_unavailable`). Untuk mencoba dengan data sungguhan, isi `GEOCODER_URL=https://photon.komoot.io` di `.env.local`. Itu layanan publik komoot dengan batas pemakaian wajar, jadi pakai sesekali saja. Di produksi, Photon dipasang sendiri di VPS yang sama dengan OSRM. UI belum memakai pencarian ini (lihat catatan Fase 5 di [`backend-notes.md`](backend-notes.md)).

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
| `lib/server/` | Kode khusus server: query baca (`reports.ts`, `regions.ts`, `stats.ts`), penulisan (`submitReport.ts`, `upvotes.ts`, `fixConfirmations.ts`), foto (`photos.ts`, `storage.ts`), klasifikasi (`classify.ts`), rate limit (`rateLimit.ts`), validasi parameter, form, dan JSON (`params.ts`, `forms.ts`, `json.ts`), format response dan error (`http.ts`), hash device id. Login staf: sesi dan cookie (`sessions.ts`), password (`passwords.ts`), token (`tokens.ts`), login, undangan, dan reset (`authFlows.ts`), kelola akun (`staffAccounts.ts`, `staffUsers.ts`), batas login (`loginLimit.ts`), cek asal request (`origin.ts`). Kerja staf: antrean review (`moderation.ts`), klaim petugas (`agency.ts`), log audit (`audit.ts`). Cek rute (`checkRoute.ts`, dengan OSRM di `routing.ts`) dan pencarian tempat (`geocoder.ts`, Photon). Tidak boleh diimpor kode browser |
| `lib/server/db/` | Skema Drizzle, koneksi (`getDb()`), mapper baris database ke tipe domain |
| `lib/domain/` | Aturan bersama browser dan server: status perbaikan, laporan baru (`newReport.ts`), konfirmasi perbaikan (`fixConfirmation.ts`), filter dan urutan laporan (`reportQuery.ts`), statistik, leaderboard, skor rute, cek rute (`routeCheck.ts`), preset tempat (`places.ts`), daftar enum (`enums.ts`), batas jarak dan ukuran (`limits.ts`) |
| `drizzle/` | File migrasi SQL (di-commit) |
| `scripts/db/` | Seed, reset, check (termasuk perbandingan API dengan mock di `api-parity.ts`), uji API tulis (`write-check.ts`), uji login serta dasbor staf (`staff-check.ts`), dan uji cek rute dengan OSRM (`route-check.ts`) |
| `scripts/staff/` | Undangan admin pertama (`create-admin.ts`) dan link reset password (`reset-link.ts`) dari baris perintah |
| `scripts/osrm/` | Unduh data OSM dan bangun graf OSRM untuk development (`prepare.ts`, `download.ts`) |

`npm run check:boundaries` menjaga batas impor antar lapisan: UI tidak boleh mengimpor `lib/mock`, kode browser tidak boleh mengimpor `lib/server`, `lib/server` tidak boleh mengimpor `lib/mock` atau `lib/api`, dan `lib/domain` harus tetap murni. Empat file di `lib/api` masih mengimpor `lib/mock` secara statis; daftar pengecualiannya ada di skrip dan hanya boleh berkurang. Dua pengecualian untuk server: `lib/server` boleh memuat `lib/mock/classifier` dan `lib/mock/routeGeometry` lewat `await import()`, untuk classifier dan garis rute tiruan saat development tanpa service ML atau OSRM. Satu pengecualian di `lib/api`: `lib/api/metadata.ts` (fungsi metadata untuk `generateMetadata` dan gambar OG) boleh mengimpor `lib/server`, wajib memuat `import "server-only"`, dan hanya boleh diimpor file server di `app/`.

## Produksi (Vercel)

- Database: Postgres dengan PostGIS dari integrasi Vercel Marketplace (Neon atau Supabase, keduanya mendukung PostGIS). Migrasi `0001_postgis.sql` menyalakan ekstensinya.
- Env di Vercel: `DATABASE_URL` diisi URL **pooled**, `DATABASE_URL_UNPOOLED` URL langsung (dipakai `drizzle-kit migrate`), dan `DEVICE_SALT` yang berbeda dari lokal.
- Service ML: `CLASSIFY_URL` dan `CLASSIFY_KEY` (header rahasia bersama; lihat catatan Fase 2 di [`backend-notes.md`](backend-notes.md)).
- Cek rute dan pencarian tempat: `ROUTING_URL` (OSRM graf mobil), `ROUTING_BICYCLE_URL` (opsional, OSRM graf sepeda), dan `GEOCODER_URL` (Photon), semuanya di VPS. Tanpa `ROUTING_URL` atau `GEOCODER_URL`, endpointnya menjawab `503`. OSRM dan Photon tidak punya login, jadi keduanya perlu dilindungi sebelum produksi (lihat catatan Fase 5 di [`backend-notes.md`](backend-notes.md)).
- **Foto warga belum diterima di produksi** (`503 photos_disabled`) sampai blur wajah dan plat nomor siap. Di preview, foto belum bisa disimpan (`503 storage_unavailable`) sampai Vercel Blob dipasang.
- Migrasi dijalankan dari komputer developer atau CI dengan env produksi, bukan saat build Vercel.
- `db:seed` dan `db:reset` tidak untuk produksi. Keduanya menolak jalan di database selain localhost.
- Node 24 wajib, karena password staf memakai `crypto.argon2` (Node 24.7 ke atas). Vercel membaca versinya dari `engines` di `package.json`.
- Admin pertama di produksi: setelah migrasi, jalankan `npm run staff:create-admin -- --email <email> --remote --url https://<alamat-situs>` dengan `DATABASE_URL` produksi. Tanpa `--remote`, script menolak database yang bukan localhost. Link yang tercetak hanya bisa dipakai sekali; kirim lewat jalur pribadi.

## Masalah umum

- **`failed to connect to the docker API`**: Docker Desktop belum jalan.
- **Port 5433 sudah dipakai**: ganti `"5433:5432"` di `docker-compose.yml` dan port di `DATABASE_URL` pada `.env.local`.
- **`DEVICE_SALT is missing`**: isi `DEVICE_SALT` di `.env.local` (langkah 2).
- **`already has N reports`** saat seed: database sudah terisi. Pakai `npm run db:reset` kalau memang mau mengulang dari awal.
- **`Refusing to seed ...` atau `Refusing to reset ...`**: `DATABASE_URL` tidak menunjuk ke localhost. Seed hanya untuk database lokal.
- **"Server sedang tidak bisa membaca data" (`503 db_unavailable`) di mode database**: database belum jalan. Jalankan `npm run db:up`.
- **`skip the seed is from an earlier day ...` di `db:check`**: tanggal di mock bergeser setiap hari, jadi perbandingan dengan mock hanya berlaku di hari seed dibuat. Jalankan `npm run db:reset` kalau perlu membandingkan lagi.
- **`relation "rate_limits" does not exist`**: migrasi Fase 2 belum dijalankan. Jalankan `npm run db:migrate`.
- **`429 rate_limited` saat mencoba-coba di lokal**: batas per jam sudah tercapai (angkanya ada di [`backend-notes.md`](backend-notes.md)). Tunggu sampai jam berikutnya, atau kosongkan tabelnya dengan `docker compose exec db psql -U awaslubang -d awaslubang -c "TRUNCATE rate_limits"`.
- **Foto HEIC ditolak**: server belum bisa membaca HEIC. Pakai JPG.
- **`relation "users" does not exist`**: migrasi Fase 3 belum dijalankan. Jalankan `npm run db:migrate`.
- **"Login staf belum aktif di sini" di `/masuk`**: `NEXT_PUBLIC_USE_MOCK` masih `true`. Ubah di `.env.local`, lalu jalankan ulang `npm run dev`.
- **`Password hashing needs Node.js 24.7 or later`**: versi Node terlalu lama. Pasang Node 24 terbaru.
- **"Terlalu banyak percobaan masuk" (`429 rate_limited`) saat login**: sudah 5 kali gagal dalam 15 menit. Tunggu 15 menit, atau kosongkan `rate_limits` dengan perintah di atas.
- **Link undangan atau reset "tidak berlaku"**: link sudah dipakai, sudah kedaluwarsa, atau sudah diganti link yang lebih baru untuk email yang sama. Minta admin membuat link baru, atau pakai `npm run staff:create-admin` / `npm run staff:reset-link` di lokal.
- **"Titik asal atau tujuan ada di luar wilayah peta rute" (`422 outside_coverage`) di cek rute**: data OSRM lokal hanya mencakup DKI Jakarta, jadi rute di Bandung atau ke luar Jakarta memang dijawab begitu.
- **"Layanan rute tidak bisa dihubungi" (`503 routing_unreachable`)**: server OSRM belum jalan. Jalankan `npm run osrm:up`, atau hapus `ROUTING_URL` dari `.env.local` untuk kembali ke garis rute tiruan.
- **`osrm:prepare failed: docker did not start`**: Docker Desktop belum jalan.
- **`osrm:prepare failed: docker exited with code ...`**: baca pesan Docker di atasnya. Penyebab yang umum: koneksi terputus saat mengunduh image, atau memori Docker kurang saat `osrm-extract`. Ulangi setelah penyebabnya beres.
- **`osrm:prepare` gagal menghapus file lama di `.data/osrm`**: server rute masih menyala. Jalankan `npm run osrm:down`, lalu ulangi.
- **`osrm:prepare failed: The download stopped at …`**: koneksi ke download.openstreetmap.fr putus lima kali berturut-turut tanpa data baru. Bagian yang sudah terunduh tetap ada di `.data/osrm/jakarta.osm.pbf.part`; jalankan lagi untuk melanjutkan.
- **`osrm:prepare failed: MD5 does not match`**: unduhan rusak, misalnya karena data diperbarui saat sedang diunduh. File yang rusak sudah dihapus; jalankan lagi.
