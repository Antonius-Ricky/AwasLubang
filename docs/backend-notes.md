# Catatan backend

Catatan perkembangan backend untuk sisi frontend dan ML. Entri terbaru ada di atas. Rencana lengkapnya di [`backend-plan.md`](backend-plan.md), cara menjalankan database lokal di [`backend-dev.md`](backend-dev.md).

## Fase 1: API baca (8 Desember 2026)

### Ringkasnya

- Semua fungsi baca di `lib/api` sekarang punya endpoint di server (`app/api/...`). Dengan `NEXT_PUBLIC_USE_MOCK=false`, semua halaman tampil normal dengan data dari database.
- **Mode default tetap mock.** Selama `NEXT_PUBLIC_USE_MOCK` tidak diubah, UI dan deploy Vercel yang sekarang tidak berubah.
- Logika filter, urutan, leaderboard, statistik nasional, dan pencarian laporan terdekat dipindah ke `lib/domain`, lalu dipakai bersama oleh mock dan server. Hasil kedua mode jadi selalu sama, dan `npm run db:check` memastikannya.
- Yang **belum** jalan di mode database: kirim laporan baru, "Saya juga kena", dan konfirmasi perbaikan (Fase 2), serta cek rute (Fase 5). Halamannya tetap tampil, tetapi bagian itu menampilkan pesan "belum tersedia" dari server.

### Mencoba mode database

1. Database lokal sudah jalan dan sudah di-seed (lihat [`backend-dev.md`](backend-dev.md)).
2. Di `.env.local`, ganti `NEXT_PUBLIC_USE_MOCK=true` menjadi `false`, lalu jalankan ulang `npm run dev`.

### Endpoint

| Method | Path | Fungsi di `lib/api` |
|---|---|---|
| GET | `/api/reports?danger=&types=&status=&age=&regionId=&provinceId=&openOnly=&repairedOnly=&sort=&limit=&bbox=&minUpvotes=` | `getReports` |
| GET | `/api/reports/:id` | `getReportById` (404 jadi `null`) |
| GET | `/api/reports/nearby?lat=&lng=&type=&radius=20` | `findDuplicateReports` |
| GET | `/api/provinces`, `/api/regions` | `getProvinces`, `getRegions` |
| GET | `/api/regions/:provinsi/:slug` | `getRegion` (404 jadi `null`) |
| GET | `/api/regions/lookup?lat=&lng=` | `resolveRegion` |
| GET | `/api/stats/regions/:id` | `getRegionStats` |
| GET | `/api/stats/national` | `getNationalStats` |
| GET | `/api/leaderboard?metric=&view=&province=&minReports=&search=` | `getLeaderboard` |

Error selalu berbentuk `{ code, message }` dengan pesan bahasa Indonesia, dan `ApiError` menampilkannya apa adanya:

- `400 invalid_query`: parameter tidak valid. Pesannya menyebut nama parameter yang salah.
- `404 not_found`: laporan atau daerah tidak ada, termasuk alamat API yang belum dibuat.
- `404 outside_coverage`: titik di luar wilayah yang dicakup (hanya di produksi, lihat di bawah).
- `501 not_implemented`: `POST /api/reports` (Fase 2).
- `503 db_unavailable`: database tidak bisa dihubungi.
- `500 server_error`: error lain. Detailnya hanya ada di log server.

Semua response memakai `Cache-Control: no-store`, karena laporan berisi field per perangkat (`upvoted_by_me`, `confirmed_by_me`).

### Hasil pengecekan

- `npm run db:check` sekarang juga membandingkan API dengan mock di database hasil seed. Hasilnya lolos semua: 259 laporan sama persis di setiap field, 13 kombinasi filter (urutan dan total), 52 titik pencarian laporan terdekat, 38 provinsi dan 18 daerah, statistik 18 daerah plus nasional, dan 18 variasi leaderboard. Pengecekan ini juga sudah dicoba dengan bug yang sengaja dipasang, dan bug itu terdeteksi.
- Dicek manual di browser dengan mode database: beranda (angka nasional, paling banyak dikeluhkan, pratinjau peta, peringkat, sebelum dan sesudah), `/peta` (259 laporan, filter bahaya dan daerah), `/daerah` (filter provinsi), `/daerah/jawa-barat/kota-bandung`, `/laporan/demo-lubang-tertua`, gambar OG laporan dan daerah, `/lapor`, dan `/metodologi`. Tidak ada error di log server.
- `next build` dalam mode database tetap berhasil walaupun database tidak bisa dihubungi. Artinya build tidak pernah membaca database, karena semua endpoint baru dijalankan saat ada request.
- Build mode mock juga dicoba tanpa database: halaman laporan, halaman daerah, dan gambar OG tetap jalan.
- Empat cek wajib lolos: `npx tsc --noEmit`, `npm test` (92 tes, 32 di antaranya baru), `npm run check:boundaries`, dan `CI=1 npm run build`.

### Yang berubah di luar folder backend

- **Empat file halaman** sekarang mengimpor fungsi metadata dari `@/lib/api/metadata` dan menambah `await`, sesuai catatan Fase 0. Tampilannya tidak berubah.
- **`getReportByIdForMetadata`, `getRegionForMetadata`, dan `getRegionStatsForMetadata` pindah ke `lib/api/metadata.ts`** dan sekarang async. File ini khusus server (`import "server-only"`) dan membaca database langsung, tidak lewat HTTP. Di mode mock isinya tetap dari seed mock. Versi lama yang sync sudah dihapus dari `lib/api/reports.ts` dan `lib/api/regions.ts`.
- **Logika bersama pindah ke `lib/domain`**:
  - `reportQuery.ts`: filter, urutan, `limit`, dan laporan terdekat (sebelumnya di `lib/mock/store.ts`)
  - `leaderboard.ts`: peringkat Sorotan dan Teladan (sebelumnya di `lib/api/regions.ts`)
  - `regions.ts`: daerah dengan pusat terdekat
  - `stats.ts`: tambahan `computeNationalStats`

  Hasilnya sama seperti sebelumnya, kecuali urutan data yang nilainya seri. Sekarang urutannya selalu tetap: laporan diurutkan dari yang terbaru lalu menurut id, dan daerah di daftar "belum cukup laporan" diurutkan menurut nama. Sebelumnya urutan seri mengikuti urutan data seed.
- **`getRegionStats` sekarang memanggil `/stats/regions/:id`**, bukan `/regions/:id/stats` seperti di plan, karena Next.js tidak bisa punya folder `[id]` dan `[provinceId]` di level yang sama.
- **`getRegion` mengembalikan `null` kalau server menjawab 404**, sama seperti `getReportById`.
- Komentar `TODO` di `lib/api` untuk endpoint yang sudah jadi diganti dengan catatan endpoint-nya.
- **Aturan baru di `check:boundaries`**: `lib/api/metadata.ts` boleh mengimpor `lib/server` dan wajib memuat `import "server-only"`. File itu hanya boleh diimpor oleh file server di `app/`, tidak oleh `components/`, file `"use client"`, atau file `lib/api` lain.

### Perbedaan mode database dan mode mock

- **Daftar provinsi dan daerah diurutkan menurut nama**, misalnya di dropdown `/daerah` dan filter `/peta`. Database tidak punya kolom untuk urutan tetap seperti di `lib/mock/geo.ts`.
- **`fix_confirmations[].deviceId` selalu kosong** dari API, karena hash perangkat tidak boleh keluar dari server. UI saat ini tidak memakai field itu.
- **Penentuan daerah di `/lapor`.** Selama data batas wilayah belum diimpor, server memakai daerah dengan pusat terdekat, sama seperti mock. Di produksi (Vercel production) cara itu dimatikan, dan titik di luar batas wilayah yang sudah diimpor dijawab `404 outside_coverage` dengan pesan "Lokasi ini belum masuk wilayah yang dicakup AwasLubang." Saat ini `LocationStep` menelan error itu, sehingga daerahnya kosong tanpa pesan. Mungkin nanti perlu ditampilkan.

### Perlu diketahui ke depan

- **Skala.** Setiap request membaca semua laporan yang cocok dengan filter, lalu menghitung statusnya di memori (sesuai keputusan di plan bagian 10). Cara ini cukup untuk ribuan laporan. Sebelum datanya mencapai puluhan ribu, perlu kolom cache status atau cache response.
- **Perbandingan dengan mock hanya berlaku di hari seed dibuat.** Tanggal di mock bergeser setiap hari, sedangkan database menyimpan tanggal saat seed. Di hari lain, `npm run db:check` melewati perbandingan API dan menyarankan `npm run db:reset`.

### Berikutnya

Fase 2: API tulis untuk warga anonim. Isinya upload foto, kirim laporan, "Saya juga kena", konfirmasi perbaikan, `/api/classify`, dan rate limit.

## Fase 0: database (8 Desember 2026)

### Ringkasnya

- Database lokal sudah ada: PostgreSQL 17 + PostGIS 3.5 di Docker. Skema dan migrasinya memakai Drizzle, dan isinya diambil dari seed mock yang sama dengan yang dipakai UI.
- **Belum ada yang berubah untuk UI.** Aplikasi tetap memakai mock (`NEXT_PUBLIC_USE_MOCK` default `true`), dan belum ada halaman yang membaca database. Itu mulai di Fase 1.
- Mau mencoba database-nya? Ikuti [`backend-dev.md`](backend-dev.md) (butuh Docker Desktop). Kalau tidak, tidak ada yang perlu dilakukan.
- Keputusan dari bagian 9 plan (login warga, lokasi backend, hosting di Vercel, pembagian tugas) dicatat di [`backend-plan.md`](backend-plan.md) bagian 10. Tolong kabari kalau ada yang tidak sesuai.

### Hasil pengecekan

Dijalankan di database lokal setelah `npm run db:migrate` dan `npm run db:seed`:

- `npm run db:check` lolos semua. Isinya 38 provinsi, 18 daerah, 259 laporan, 87 konfirmasi perbaikan, dan 6007 dukungan. Status dan jumlah dukungan setiap laporan sama persis dengan mock.
- Kedua migrasi (`0000_init` dan `0001_postgis`) tercatat. Kolom PostGIS, indeks GIST, trigger penghitung dukungan, dan 16 constraint CHECK sudah ada.
- Database menolak nilai enum yang tidak dikenal, koordinat di luar rentang, serta dukungan atau konfirmasi kedua dari perangkat yang sama. Menghapus laporan ikut menghapus dukungan dan konfirmasinya.
- Empat cek wajib lolos: `npx tsc --noEmit`, `npm test` (60 tes), `npm run check:boundaries`, dan `CI=1 npm run build`.

Catatan kecil: di PowerShell, `npm run db:migrate` kadang tidak menampilkan baris `migrations applied successfully!` karena soal tampilan spinner. Migrasinya tetap jalan, dan `npm run db:check` bisa dipakai untuk memastikannya.

### Yang berubah di luar folder backend

Perubahannya kecil, dan semua impor lama tetap jalan:

- **Konstanta pindah ke `lib/domain/limits.ts`**: `DUPLICATE_RADIUS_M`, `FIX_CONFIRM_RADIUS_M`, `ROUTE_BUFFER_M`, `MAX_ROUTE_KM`, `DEFAULT_MIN_REPORTS`, dan `MAX_PHOTO_BYTES`. Tujuannya supaya browser dan server memakai angka yang sama. `lib/api/*` mengekspor ulang semuanya, jadi impor di komponen tidak perlu diubah.
- **`lib/domain/enums.ts` baru**: berisi daftar nilai enum dari `lib/types.ts` dalam bentuk array. TypeScript akan gagal kalau ada nilai di `lib/types.ts` yang lupa dimasukkan.
- **`scripts/check-boundaries.mjs` ditulis ulang** dengan aturan yang lebih lengkap (lihat bagian "Struktur" di [`backend-dev.md`](backend-dev.md)). Lima file di `lib/api` yang masih mengimpor `lib/mock` secara statis dicatat sebagai pengecualian, dan daftar itu hanya boleh berkurang.
- **Dependensi baru**: `drizzle-orm`, `pg`, `sharp`, dan `zod`, ditambah `drizzle-kit`, `tsx`, dan `@types/pg` untuk development. `package-lock.json` hanya bertambah 104 entri paket baru, dan versi paket yang sudah ada tidak berubah.

### Perlu diketahui ke depan

- **Nilai enum baru perlu migrasi database.** Kalau nanti ada jenis kerusakan atau nilai enum baru di `lib/types.ts` dan `lib/domain/enums.ts` (misalnya dari model ML), database akan menolaknya sampai ada migrasi baru. Jalankan `npm run db:generate` lalu commit file baru di `drizzle/`, atau kabari backend. `npm test` akan gagal sebagai pengingat.
- **Service ML akan dipanggil dari server**, bukan langsung dari browser. Di produksi (Vercel) perlu header rahasia bersama di `ml/service`, misalnya `X-Classify-Key`. Dibahas di Fase 2.
- **HEIC dan ukuran foto (Fase 2).** Di Vercel, server menerima body maksimal 4,5 MB, dan `sharp` versi bawaan tidak bisa membaca HEIC. Server akan mengonversi HEIC atau menolaknya dengan pesan yang jelas, jadi mungkin perlu pesan error baru di UI.
- **Fase 1 akan menambah `await` di empat file halaman.** `getReportByIdForMetadata`, `getRegionForMetadata`, dan `getRegionStatsForMetadata` akan jadi async karena membaca database. Yang perlu diubah: `app/laporan/[id]/page.tsx`, `app/laporan/[id]/opengraph-image.tsx`, `app/daerah/[prov]/[kota]/page.tsx`, dan `app/daerah/[prov]/[kota]/opengraph-image.tsx`. Perubahannya mekanis, tanpa perubahan tampilan.
- **Wajib sebelum rilis**: blur wajah dan plat nomor sebelum foto warga disimpan, serta data batas wilayah semua kabupaten/kota. Detailnya di [`backend-plan.md`](backend-plan.md) bagian 10.

### Catatan review rencana Fase 0

| Catatan | Tindak lanjut |
|---|---|
| `db:seed` juga harus menolak database selain localhost | Selesai. `db:seed` dan `db:reset` menolak sebelum terhubung ke database. |
| Classifier mock di server perlu masuk pengecualian `check:boundaries` | Selesai. `lib/server` boleh memuat `lib/mock/classifier`, tapi hanya lewat `await import()`. |
| Filter status, urutan, dan `limit` diterapkan setelah status dihitung | Dicatat sebagai aturan Fase 1. |
| Skema memuat `needs_human_review`, `classification`, `model_version`, `hidden_at` | Sudah ada di `reports`. `fix_confirmations` juga menyimpan `classification` dan `model_version`. |
| `sharp` bawaan tidak bisa membaca HEIC | Dicatat untuk Fase 2. |
| Batas body Vercel 4,5 MB, sedangkan batas foto 10 MB | Dicatat untuk Fase 2. Usulannya: batas upload di server di bawah 4,5 MB. |
| Blur wajah dan plat nomor sebelum foto asli disimpan | Dicatat sebagai syarat sebelum rilis. |
| Penentuan daerah dari pusat terdekat hanya untuk development | Dicatat. Data batas wilayah wajib ada sebelum rilis. |

### Berikutnya

Fase 1: API baca. Isinya daftar laporan, detail, laporan terdekat, daerah, statistik, leaderboard, dan fungsi metadata. Fase ini selesai kalau semua halaman tampil normal dengan `NEXT_PUBLIC_USE_MOCK=false`.
