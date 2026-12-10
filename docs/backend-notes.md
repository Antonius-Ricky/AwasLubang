# Catatan backend

Catatan perkembangan backend untuk sisi frontend dan ML. Entri terbaru ada di atas. Rencana lengkapnya di [`backend-plan.md`](backend-plan.md), cara menjalankan database lokal di [`backend-dev.md`](backend-dev.md).

## Fase 3: login dan dasbor staf (10 Desember 2026)

### Ringkasnya

- Staf sekarang bisa masuk di `/masuk` dan bekerja di `/dasbor`. Ada tiga peran: admin, moderator, dan petugas dinas. Warga tetap tidak perlu login.
- **Tidak ada email otomatis.** Admin pertama dibuat dengan `npm run staff:create-admin`. Setelah itu admin mengundang staf dari dasbor, lalu menyalin link undangan dan mengirimkannya sendiri. Link reset password juga dibuat admin dengan cara yang sama.
- Moderator (dan admin) memakai antrean review: memverifikasi atau menyembunyikan laporan, serta menerima atau menolak konfirmasi perbaikan yang perlu ditinjau.
- Petugas dinas melihat laporan di wilayah tugasnya, menandai "Dalam Perbaikan", dan mengklaim selesai. Klaim tampil sebagai "Klaim Diperbaiki" dan baru menjadi "Diperbaiki" setelah 2 warga mengonfirmasi, sesuai aturan yang sudah ada. Tombol klaim juga muncul di halaman laporan, hanya untuk petugas yang wilayahnya mencakup laporan itu.
- Admin mengelola akun staf dan membaca log audit. Semua tindakan staf tercatat di sana.
- **Laporan yang ditandai AI dan belum diperiksa staf tidak lagi dihitung di statistik daerah**, di mode database maupun mock.
- **Mode default tetap mock.** Di mode mock, `/masuk` menampilkan "Login staf belum aktif di sini", dan `/dasbor` dialihkan ke `/masuk`.

### Mencoba di lokal

1. Jalankan `npm run db:migrate` untuk membuat tabel staf (migrasi `0003_staff_auth`).
2. Di `.env.local`, isi `NEXT_PUBLIC_USE_MOCK=false`, lalu jalankan ulang `npm run dev`.
3. Buat undangan admin pertama: `npm run staff:create-admin -- --email admin@contoh.test`. Script mencetak link yang berlaku 72 jam.
4. Buka link itu, lalu isi nama dan password. Akun langsung aktif dan masuk ke `/dasbor`.
5. Undang moderator atau petugas dari tab Staf. Satu browser hanya memegang satu sesi, jadi untuk mencoba peran lain sekaligus, buka link undangannya di jendela Incognito atau browser lain.

Langkah lengkapnya ada di [`backend-dev.md`](backend-dev.md).

### Halaman baru

| Path | Isi |
|---|---|
| `/masuk` | Login staf. Kalau sudah login, langsung ke `/dasbor` |
| `/masuk/undangan#t=…` | Membuat akun dari link undangan |
| `/masuk/reset#t=…` | Membuat password baru dari link reset |
| `/dasbor` | Tab sesuai peran: Antrean review (admin, moderator), Wilayah saya (petugas), Staf dan Log audit (admin), Akun (semua) |

Rahasia link ditaruh setelah `#t=`. Bagian itu tidak ikut terkirim saat halaman dibuka, jadi tidak tercatat di log server dan tidak bocor lewat header `Referer`. Semua halaman staf memakai `noindex`.

### Endpoint baru

| Method | Path | Akses | Fungsi di `lib/api` |
|---|---|---|---|
| POST | `/api/auth/login` | publik | `login` (`auth.ts`) |
| POST | `/api/auth/logout` | staf | `logout` |
| GET | `/api/auth/me` | staf | `getMe` |
| POST | `/api/auth/invite` | pemegang link | `getInviteInfo` |
| POST | `/api/auth/accept-invite` | pemegang link | `acceptInvite` |
| POST | `/api/auth/reset-password` | pemegang link | `resetPassword` |
| POST | `/api/auth/password` | staf | `changePassword` |
| GET, POST | `/api/admin/invites` | admin | `listInvites`, `createInvite` (`admin.ts`) |
| DELETE | `/api/admin/invites/:id` | admin | `revokeInvite` |
| GET | `/api/admin/users` | admin | `listStaff` |
| PATCH | `/api/admin/users/:id` | admin | `updateStaff` |
| POST | `/api/admin/users/:id/reset-link` | admin | `createResetLink` |
| GET | `/api/admin/audit-log?before=` | admin | `getAuditLog` |
| GET | `/api/staff/review-queue` | admin, moderator | `getReviewQueue` (`staff.ts`) |
| POST | `/api/staff/reports/:id/verify` | admin, moderator | `verifyReport` |
| POST | `/api/staff/reports/:id/hide` | admin, moderator | `hideReport` |
| POST | `/api/staff/fix-confirmations/:id/accept` | admin, moderator | `acceptFixConfirmation` |
| POST | `/api/staff/fix-confirmations/:id/reject` | admin, moderator | `rejectFixConfirmation` |
| GET | `/api/staff/reports` | petugas | `getMyReports` |
| POST | `/api/staff/reports/:id/start-repair` | petugas | `startRepair` |
| POST | `/api/staff/reports/:id/claim-fix` | petugas | `claimRepair` |

Body request berupa JSON. Error baru memakai bentuk `{ code, message }` yang sama:

- `401 unauthenticated`: belum login atau sesi sudah berakhir. Di `/dasbor`, UI langsung mengarahkan ke `/masuk`.
- `401 invalid_credentials`: email atau password salah. Pesannya sama untuk email yang tidak terdaftar.
- `403 forbidden` (peran tidak berwenang), `403 out_of_scope` (laporan di luar wilayah petugas), dan `403 cross_site` (request tulis dari situs lain).
- `400 invalid_link`: link undangan atau reset salah, sudah dipakai, sudah kedaluwarsa, atau dibatalkan.
- `400 weak_password`, `400 wrong_password` (password saat ini salah), `400 scope_required` (petugas tanpa wilayah tugas), dan `400 invalid_input`.
- `409 email_taken`, `409 own_account` (admin mengubah peran atau status akunnya sendiri), `409 inactive` (link reset untuk akun nonaktif), `409 invalid_status` (misalnya mengklaim laporan yang sudah diklaim), `409 already_verified`, dan `409 already_reviewed`.
- `429 rate_limited`: terlalu banyak login gagal.
- Di mode mock, fungsi staf di `lib/api` langsung gagal dengan `staff_unavailable` tanpa memanggil server.

### Keamanan

- **Password** di-hash dengan argon2id dari modul `crypto` bawaan Node. Fitur ini butuh Node 24.7 atau lebih baru, jadi `package.json` sekarang mengunci `"engines": { "node": "24.x" }`. Password minimal 10 karakter, password umum ditolak, dan tidak boleh sama dengan email atau nama.
- **Sesi** memakai token acak 32 byte di cookie `al_session` (`HttpOnly`, `SameSite=Lax`, dan `Secure` di HTTPS). Database hanya menyimpan SHA-256-nya. Sesi berakhir setelah 7 hari tidak dipakai, paling lama 30 hari. Semua sesi akun dihapus saat password diganti atau di-reset, dan saat akun dinonaktifkan.
- Cookie kedua, `al_staff=1`, tidak berisi rahasia. Cookie ini hanya memberi tahu UI bahwa browser ini mungkin milik staf, jadi browser warga tidak pernah memanggil `/api/auth/me`.
- **Batas login**: 5 kali gagal per 15 menit untuk satu email dari satu jaringan, dan 50 kali gagal per 15 menit dari satu jaringan.
  - Setiap percobaan dihitung lebih dulu dengan satu query atomik, baru password diperiksa. Jadi percobaan yang dikirim bersamaan tidak bisa lolos semuanya.
  - Percobaan yang ditolak karena batas tidak ikut dihitung.
  - Login yang berhasil menghapus hitungan email itu dan mengembalikan satu hitungan ke jaringannya. Jadi yang tetap terhitung hanya kegagalan.
  - Password lama di form ganti password dihitung dengan cara yang sama.
- **CSRF**: asal setiap request tulis staf dicek lewat header `Sec-Fetch-Site` atau `Origin`. Request dari situs lain ditolak.
- **Link undangan dan reset** hanya bisa dipakai sekali. Link undangan berlaku 72 jam, link reset 24 jam, dan database hanya menyimpan SHA-256-nya. Link baru untuk email yang sama membatalkan link lama.
- Akun staf dinonaktifkan, tidak pernah dihapus, karena dirujuk log audit. Admin tidak bisa mengubah peran atau menonaktifkan akunnya sendiri, jadi selalu ada admin aktif.
- IP staf disimpan di tabel sesi dan log audit untuk penyelidikan, tetapi tidak tampil di dasbor. IP warga tetap tidak disimpan.

### Aturan baru

- **Antrean review** berisi laporan yang belum diverifikasi dan tidak disembunyikan, maksimal 200. Yang ditandai AI ada di atas, lalu urut dari yang terlama. Di bawahnya ada konfirmasi perbaikan yang perlu ditinjau (`review_status = pending`).
- **Statistik**: laporan yang ditandai AI (`needs_human_review`) dan masih "Menunggu Verifikasi" tidak dihitung di statistik daerah. Aturannya `awaitsReview` di `lib/domain/staff.ts`, dipakai oleh `computeStats`. Laporan itu masuk statistik setelah diverifikasi moderator, atau saat petugas mulai memperbaikinya.
- **Menyembunyikan laporan** butuh alasan dari daftar `HIDE_REASONS`: spam, kasar, bukan kerusakan jalan, ganda, memuat data pribadi, atau lainnya. Catatan boleh ditambahkan untuk log audit. Laporannya tidak dihapus, hanya hilang dari semua endpoint publik (`404` di halaman detail).
- **Wilayah petugas** adalah pasangan daerah dan jenis jalan (nasional, provinsi, atau kabupaten/kota). Laporan yang jenis jalannya "Tidak tahu" masuk ke semua wilayah di daerahnya, supaya tidak menunggu dinas yang tidak pernah melihatnya.
- **Hanya petugas yang bisa mengklaim**, admin dan moderator tidak. "Mulai perbaikan" bisa dari status Menunggu Verifikasi atau Terverifikasi. Klaim selesai bisa kapan saja selama laporan belum diklaim dan belum diperbaiki. Laporan yang disengketakan boleh diklaim lagi setelah diperbaiki ulang.
- **Log audit** ditulis di transaksi yang sama dengan perubahannya, jadi tidak ada perubahan tanpa catatan.

### Hasil pengecekan

- `npm run db:staff-check` (baru) menjalankan 59 pengecekan lewat route handler, persis seperti browser:
  - admin bergabung lewat undangan, lalu mengundang moderator dan petugas;
  - penolakan karena peran, wilayah, CSRF, link yang sudah dipakai, akun nonaktif, dan batas login;
  - 15 password salah yang dikirim bersamaan, di login dan di ganti password: hanya 5 yang diperiksa;
  - antrean review dan aturan statistik;
  - klaim petugas sampai "Diperbaiki" setelah 2 konfirmasi warga;
  - meninjau konfirmasi perbaikan dan menyembunyikan laporan;
  - sesi berakhir saat password diganti;
  - log audit yang lengkap, dan logout.

  Semua akun, link, laporan uji, entri audit, dan hitungan rate limit dihapus lagi di akhir, juga saat ada pengecekan yang gagal.
- `npm run db:check` dan `npm run db:write-check` tetap lolos semua.
- Dicek manual di browser dengan mode database:
  - admin dibuat dari link `staff:create-admin`, lalu memverifikasi laporan dari antrean;
  - admin mengundang petugas dan menyalin linknya;
  - petugas bergabung, menandai "Dalam Perbaikan", lalu mengklaim dari halaman laporan. Hasilnya "Klaim diperbaiki oleh instansi" dengan 0 dari 2 konfirmasi warga;
  - log audit, logout, login dengan password salah, lalu dengan password yang benar.

  Tidak ada error di log server. Akun uji dan perubahan datanya sudah dihapus dari database lokal.
- Empat cek wajib lolos: `npx tsc --noEmit`, `npm test` (178 tes, 32 di antaranya baru), `npm run check:boundaries`, dan `CI=1 npm run build`.

### Yang berubah di luar folder backend

- **`components/report/RepairActions.tsx`**: untuk petugas yang sedang login dan wilayahnya mencakup laporan, muncul blok "Petugas dinas · nama" dengan tombol "Klaim selesai diperbaiki". Blok ini hanya dicek kalau cookie `al_staff` ada, jadi warga tidak melihat perubahan dan tidak ada request tambahan. **Perubahan UI ini perlu persetujuan Antonius-Ricky.**
- Halaman baru di `app/masuk/` dan `app/dasbor/`, dengan komponen di `components/staff/`. Komponennya memakai token warna dan font yang sudah ada, dan boleh dirapikan.
- `proxy.ts` (nama baru `middleware.ts` di Next 16): `/dasbor` tanpa cookie sesi langsung diarahkan ke `/masuk?next=…`. Pemeriksaan sesi yang sebenarnya tetap di server.
- `lib/types.ts`: hanya tipe baru (`StaffUser`, `StaffScope`, `StaffInvite`, `ReviewQueue`, `AuditEntry`, dan lain-lain). Field yang sudah ada tidak berubah.
- `lib/domain/stats.ts`: pengecualian statistik di atas.
- `lib/domain/enums.ts`: `STAFF_ROLES`, `SCOPE_AUTHORITIES`, dan `HIDE_REASONS`.
- `lib/labels.ts`: label peran, alasan menyembunyikan, dan tindakan audit.
- `lib/utils/days.ts`: `formatDateTime` (tanggal dan jam WIB).
- `lib/api/client.ts`: `jsonInit` dan `staffUnavailable`.
- `package.json`: `engines` Node 24, serta script `db:staff-check`, `staff:create-admin`, dan `staff:reset-link`.

### Untuk frontend

- **Statistik Kota Bandung berkurang satu laporan, juga di mode mock.** Laporan `demo-baru-dilaporkan` (Jl. Kebon Jati) ditandai AI dan masih menunggu verifikasi, jadi tidak lagi dihitung di statistik daerah. Laporannya tetap tampil di peta dan daftar laporan.
- Tidak ada halaman "Lupa password". Halaman `/masuk` meminta staf menghubungi admin untuk link reset.
- Tampilan dasbor bebas diubah. Aturan peran dan wilayah ada di `lib/domain/staff.ts` (`canModerate`, `canClaimFix`, dan lain-lain), dan server memeriksanya lagi.

### Untuk ML (`ml/service`)

Tidak ada perubahan. Konfirmasi perbaikan yang fotonya tidak jelas (`needs_human_review`) sekarang bisa diterima atau ditolak moderator di dasbor.

### Berbeda dari rencana

- **Tanpa email.** Link undangan dan reset disalin admin. Halaman `/masuk/lupa` dan endpoint `forgot-password` tidak dibuat.
- **Link reset berlaku 24 jam** (rencana: 1 jam), karena admin mengirimkannya sendiri.
- **Ganti password memakai `POST /api/auth/password`** dengan `{ current_password, new_password }` (rencana: `PATCH` dengan `{ current, next }`).
- **`POST /api/auth/invite` ditambahkan** supaya halaman undangan bisa menampilkan email dan peran sebelum formulir diisi.
- **Script admin pertama bernama `npm run staff:create-admin`** (rencana: `npm run create-admin`). Ada juga `npm run staff:reset-link` untuk admin yang lupa password.
- **2FA untuk admin belum dibuat** (opsional di rencana).
- **Statistik sudah tidak menghitung laporan yang ditandai AI dan belum diperiksa.** Di Fase 2 laporan itu masih dihitung.

### Perlu diketahui ke depan

- Laporan yang disembunyikan tidak tampil lagi di API, tetapi file fotonya masih bisa dibuka lewat alamat langsung `/api/photos/:name` kalau alamat itu diketahui. Route itu hanya ada saat development (perilaku Fase 2). Penyajian foto di produksi diatur bersama Vercel Blob.
- Vercel memilih Node 24 dari `engines`. Kalau setting proyek memaksa versi lain, login staf gagal karena `crypto.argon2` tidak tersedia.
- Link yang dibuat dari dasbor memakai alamat situs yang sedang dibuka. Untuk script yang menunjuk database produksi, tambahkan `--remote --url https://alamat-situs`.

### Berikutnya

Fase 4 (model ML) ada di sisi Antonius-Ricky. Backend sudah memanggil `CLASSIFY_URL` sejak Fase 2. Pekerjaan backend berikutnya adalah Fase 5: cek rute dan pencarian tempat.

## Fase 2: API tulis (9 Desember 2026)

### Ringkasnya

- Alur `/lapor` dan konfirmasi perbaikan sekarang jalan ujung ke ujung di mode database (`NEXT_PUBLIC_USE_MOCK=false`): analisis foto, kirim laporan, "Saya juga kena", dan konfirmasi perbaikan sampai status "Diperbaiki".
- **Mode default tetap mock.** UI dan deploy Vercel yang sekarang tidak berubah.
- Foto selalu dianalisis ulang di server saat laporan atau konfirmasi dikirim. Hasil analisis dari browser tidak dikirim dan tidak dipercaya.
- Aturan laporan baru dan konfirmasi perbaikan (jenis, keparahan, bahaya, radius 30 m, satu konfirmasi per perangkat, dan semua pesannya) pindah ke `lib/domain`, lalu dipakai bersama oleh mock dan server. Pesan di kedua mode jadi sama persis.
- **Produksi belum menerima foto warga.** Di Vercel production, semua endpoint yang membawa foto menjawab `503 photos_disabled` sampai blur wajah dan plat nomor siap (lihat "Wajib sebelum rilis" di [`backend-plan.md`](backend-plan.md)).

### Mencoba di lokal

1. Jalankan `npm run db:migrate` untuk membuat tabel baru `rate_limits`.
2. Di `.env.local`, isi `NEXT_PUBLIC_USE_MOCK=false`, lalu jalankan ulang `npm run dev`.
3. Tanpa `CLASSIFY_URL`, server memakai classifier mock yang membaca nama file, sama seperti mode mock (aturannya di `lib/mock/classifier.ts`). Panel aturan dev tidak tampil di mode database.
4. Foto yang dikirim tersimpan di `.data/photos`, yang tidak ikut git.
5. Tombol "Dev: di lokasi" di dialog konfirmasi hanya ada di mode mock. Di mode database, palsukan lokasi lewat Chrome DevTools > Sensors (caranya di [`backend-dev.md`](backend-dev.md)).

### Endpoint baru

| Method | Path | Fungsi di `lib/api` |
|---|---|---|
| POST | `/api/classify` (multipart: `photo`, `context`) | `classifyPhoto` |
| POST | `/api/reports` (multipart: `photo` dan field laporan) | `submitReport` |
| POST | `/api/reports/:id/upvote` | `toggleUpvote` |
| POST | `/api/reports/:id/fix-confirmations` (multipart: `photo`, `verdict`, `lat`, `lng`) | `submitFixConfirmation` |
| GET | `/api/photos/:name` | foto yang tersimpan (hanya development) |

Semua endpoint tulis butuh header `X-Device-Id`, yang selalu dikirim `apiFetch` (`lib/api/client.ts`).

Penolakan konfirmasi perbaikan (`not_applicable`, `already_confirmed`, `too_far`, `not_road`) tetap berupa jawaban `200` dengan `ok: false`, sama seperti mock, karena dialognya menampilkan masing-masing. Error lain berbentuk `{ code, message }` dan tampil apa adanya lewat `ApiError`:

- `400 device_required`: header `X-Device-Id` tidak ada atau tidak valid.
- `400 invalid_input`: ada field form yang tidak valid. Pesannya menyebut nama field-nya.
- Foto: `400 photo_required`, `413 photo_too_large` (di atas 4 MB), `415 unsupported_photo` (menurut isi file bukan JPG, PNG, atau WEBP), `415 heic_not_supported`, dan `422 invalid_photo` (rusak atau terlalu kecil).
- `422 not_road`: `POST /api/reports` dengan foto yang bukan jalan.
- `422 outside_coverage`: `POST /api/reports` dari luar batas wilayah (hanya di produksi).
- `429 rate_limited`: terlalu banyak permintaan dalam satu jam. Ada header `Retry-After`.
- `503 photos_disabled` (produksi) dan `503 storage_unavailable` (Vercel preview, karena Vercel Blob belum dipasang).
- Layanan analisis foto: `503 classifier_unavailable`, `503 classifier_unreachable`, `504 timeout`, `502 classify_failed`, dan `502 invalid_response`.

### Batas per jam

| Aksi | Per perangkat | Per jaringan |
|---|---|---|
| Analisis foto (`/classify`) | 40 | 200 |
| Laporan baru | 10 | 50 |
| Konfirmasi perbaikan | 10 | 50 |
| "Saya juga kena" | 60 | 300 |

Jaringan dihitung dari IP pengirim yang di-hash, jadi alamat IP tidak disimpan. Batas per jaringan lebih longgar karena banyak HP berbagi satu IP operator seluler. Permintaan yang ditolak tetap ikut dihitung.

### Hasil pengecekan

- `npm run db:write-check` (baru) mengirim laporan, dukungan, dan konfirmasi lewat route handler persis seperti browser, lalu membandingkan setiap jawaban dengan mock. Ke-36 pengecekannya lolos:
  - Request yang ditolak (tanpa perangkat, HEIC, SVG, field kurang, bukan jalan) tidak menyimpan apa pun.
  - Laporan baru sama dengan mock di setiap field. Foto tersimpan tanpa EXIF, jadi posisi GPS dan merek HP hilang.
  - Urutan "Saya juga kena", termasuk dua ketukan bersamaan dari satu perangkat.
  - Konfirmasi perbaikan dari "terlalu jauh" sampai "Diperbaiki".
  - "Disengketakan" setelah klaim instansi. Klaimnya diisi langsung di database, karena endpoint klaim baru dibuat di Fase 3.
  - Dua konfirmasi bersamaan dari satu perangkat hanya tersimpan satu, dan tidak ada foto yang tertinggal tanpa laporan.
  - Batas per perangkat dan per jaringan.

  Data ujinya dihapus lagi di akhir.
- `npm run db:check` tetap lolos semua, termasuk perbandingan API baca dengan mock.
- Dicek manual di browser dengan mode database:
  - `/lapor` dari foto sampai "Laporan terkirim", lalu halaman laporannya dengan foto dari `/api/photos`.
  - "Saya juga kena" dimatikan lalu dinyalakan lagi.
  - Konfirmasi perbaikan dari dua perangkat sampai "Diperbaiki", dengan foto sebelum dan sesudah.
  - Pesan untuk foto HEIC.

  Tidak ada error di log server maupun console. Laporan uji itu sudah dihapus dari database lokal.
- `next build` sempat memberi peringatan karena akses file yang dinamis di `lib/server/storage.ts`. Akses itu membuat seluruh isi project ikut dipaketkan ke setiap function di Vercel. Sudah diperbaiki: akses file itu hanya jalan saat development dan ditandai `turbopackIgnore`, sehingga build sekarang tanpa peringatan.
- Empat cek wajib lolos: `npx tsc --noEmit`, `npm test` (146 tes, 54 di antaranya baru), `npm run check:boundaries`, dan `CI=1 npm run build`.

### Yang berubah di luar folder backend

- `lib/mock/store.ts`: `createReport` dan `submitFixConfirmation` sekarang memakai `lib/domain/newReport.ts` dan `lib/domain/fixConfirmation.ts`. Perilaku dan pesannya tidak berubah.
- `lib/mock/classifier.ts` dan `lib/api/submit.ts`: pesan "Foto ini tidak terdeteksi sebagai jalan" sekarang diambil dari `NOT_ROAD_MESSAGE` di `lib/domain/classification.ts`.
- `lib/domain/limits.ts`: konstanta baru `MAX_DESCRIPTION_CHARS = 500` untuk validasi deskripsi di server. `DetailsStep.tsx` masih punya `MAX_DESCRIPTION = 500` sendiri. Nilainya sama, dan bisa diganti dengan impor kapan saja.
- Komentar `TODO` di `lib/api` untuk endpoint tulis diganti dengan catatan endpoint-nya. Yang tersisa hanya cek rute dan pencarian tempat (Fase 5).
- `.gitignore`: folder `.data/` untuk foto lokal.

### Untuk frontend

Tidak ada UI yang diubah. Beberapa hal yang mungkin perlu disesuaikan:

- **Teks di langkah foto** menyebut "JPG, PNG, WEBP, atau HEIC, maks 10 MB". Server menerima maksimal 4 MB setelah foto dikompres browser, karena batas body di Vercel 4,5 MB. Foto yang sudah dikompres jauh di bawah itu. HEIC yang bisa dibaca browser ikut dikompres jadi JPEG. HEIC yang tidak bisa dibaca browser ditolak server dengan pesan yang menjelaskan cara mengirim JPG.
- **Foto contoh SVG** ditolak server (`415 unsupported_photo`). Di mode database, pakai foto JPG atau PNG.
- **`outside_coverage` di langkah lokasi** masih tidak tampil (catatan Fase 1). Di produksi, `POST /api/reports` sekarang juga menolak titik di luar wilayah (422) dengan pesan yang sama. Jadi warga baru melihat pesannya saat mengirim.

### Untuk ML (`ml/service`)

- Server memanggil `POST {CLASSIFY_URL}/classify` dengan multipart `photo` dan `context`, sama seperti browser memanggil service sekarang. Fotonya sudah diproses server: JPEG, maksimal 1600 px, tanpa EXIF, dengan nama file `photo.jpg`. Nama file asli dari warga tidak dikirim.
- **Header rahasia.** Kalau `CLASSIFY_KEY` diisi, server mengirim header `X-Classify-Key`. `ml/service` belum memeriksanya. Sebelum service dipasang di VPS untuk produksi, service perlu menolak request tanpa header yang benar (misalnya dengan `401`).
- **`model_version` (opsional).** Kalau response menyertakan `model_version`, server menyimpannya di kolom `model_version` laporan dan konfirmasi untuk audit. Kalau tidak ada, yang tersimpan `ml-service`. Hasil classifier mock tersimpan sebagai `mock-filename`.
- Batas waktunya 30 detik. Error `413`, `415`, dan `422` dari service yang berbentuk `{ code, message }` diteruskan apa adanya ke warga. Error lain dijawab `502 classify_failed`.
- Panggilan dari server tidak butuh CORS (`CLASSIFY_ALLOWED_ORIGINS`). Di mode database, isi `CLASSIFY_URL` dan biarkan `NEXT_PUBLIC_CLASSIFY_URL` kosong. Kalau keduanya menunjuk ke tempat berbeda, hasil di langkah foto bisa tidak sama dengan hasil saat kirim, karena server selalu menganalisis ulang.

### Berbeda dari rencana

- **Laporan dengan `needs_human_review` masih ikut dihitung di statistik**, sama seperti mock. Antrean moderator baru ada di Fase 3. Konfirmasi perbaikan yang perlu ditinjau sudah tidak dihitung (`review_status = pending`), sesuai aturan status.
- **Server tidak menolak laporan duplikat.** Langkah lokasi sudah menampilkan laporan terdekat sebelum kirim (`/api/reports/nearby`), sama seperti mock.
- **Foto belum bisa disimpan di Vercel.** Vercel Blob dipasang bersama persiapan produksi, setelah blur siap. Sampai saat itu, satu-satunya fitur tulis yang jalan di Vercel adalah "Saya juga kena".
- **HEIC ditolak, belum dikonversi.** Decoder HEIC (misalnya versi WASM) bisa ditambah nanti kalau penolakan ini sering terjadi.

### Berikutnya

Fase 3: login dan dasbor staf. Isinya tabel auth, undangan lewat email, `/masuk`, `/dasbor`, antrean review untuk laporan dan konfirmasi yang perlu ditinjau, klaim perbaikan oleh petugas, dan audit log. Layanan emailnya masih perlu diputuskan.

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
