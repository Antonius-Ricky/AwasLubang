# Catatan backend

Catatan perkembangan backend untuk sisi frontend dan ML. Entri terbaru ada di atas. Rencana lengkapnya di [`backend-plan.md`](backend-plan.md), cara menjalankan database lokal di [`backend-dev.md`](backend-dev.md).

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
