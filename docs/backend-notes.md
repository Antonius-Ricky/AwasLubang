# Catatan backend

Catatan perkembangan backend untuk sisi frontend dan ML. Entri terbaru ada di atas. Rencana lengkapnya di [`backend-plan.md`](backend-plan.md), cara menjalankan database lokal di [`backend-dev.md`](backend-dev.md).

## Fase 5: cek rute dan pencarian tempat (11 Desember 2026)

### Ringkasnya

- **`/cek-rute` sekarang jalan di mode database.** Preset tempat dibaca dari `GET /api/places`, dan rute dicek oleh `POST /api/routes/check`. Sebelumnya, di mode database halaman ini hanya menampilkan pesan "belum tersedia".
- **Garis rute dari OSRM** (data OpenStreetMap). Mobil boleh lewat jalan tol, motor tidak. Sepeda memakai profil sepeda kalau server sepedanya dipasang. Hazard, skor, dan label tiap rute dihitung dengan aturan yang sama dengan mock, yang sekarang ada di `lib/domain/routeCheck.ts`.
- **Tanpa OSRM**, server development memakai garis rute tiruan yang sama dengan mock, jadi hasilnya sama dengan mode mock. Produksi menolak (`503 routing_unavailable`).
- **Pencarian tempat dengan Photon** (`GET /api/places?q=`), geocoder untuk data OpenStreetMap. Endpoint ini belum dipakai UI: kotak tempat di `/cek-rute` tetap memfilter preset, dan titik bebas tetap dipilih lewat klik peta atau "Lokasi saya" (lihat "Untuk frontend").
- **Uji OSRM lokal memakai data DKI Jakarta saja** (sekitar 76 MB), bukan Pulau Jawa (859 MB), supaya ringan. Cakupan data untuk produksi diputuskan di Fase 6, bersama ukuran VPS.
- **Mode default tetap mock, dan tampilannya tidak berubah.** Hasil cek rute mock sebelum dan sesudah perubahan identik byte demi byte di 1092 pengecekan.

### Mencoba di lokal

1. Pakai mode database seperti biasa (`NEXT_PUBLIC_USE_MOCK=false`). Tanpa langkah lain, `/cek-rute` sudah jalan dengan garis rute tiruan.
2. Untuk jalan sungguhan, jalankan `npm run osrm:prepare` (unduh dan bangun data Jakarta, cukup sekali) dan `npm run osrm:up`. Lalu isi `ROUTING_URL=http://localhost:5000` dan `ROUTING_BICYCLE_URL=http://localhost:5001` di `.env.local`, dan jalankan ulang `npm run dev`.
3. Untuk pencarian tempat, isi `GEOCODER_URL=https://photon.komoot.io` di `.env.local`. Itu layanan publik komoot, jadi pakai hanya untuk mencoba sesekali.

Langkah lengkapnya ada di [`backend-dev.md`](backend-dev.md).

### Endpoint baru

| Method | Path | Fungsi di `lib/api` | Catatan |
|---|---|---|---|
| GET | `/api/places` | `getPlaces` | 12 preset tempat (`Place[]`). Tanpa `X-Device-Id` dan tanpa batas per jam |
| GET | `/api/places?q=&lat=&lng=` | `searchPlaces` (baru) | Tempat di Indonesia yang cocok dengan `q`, maksimal 8 (`PlaceSearchResult[]`). `lat` dan `lng` opsional: tempat di dekat titik itu didahulukan. Butuh `X-Device-Id`. `q` kurang dari 2 huruf dijawab daftar kosong; lebih dari 100 huruf dijawab `400 invalid_query` |
| POST | `/api/routes/check` | `checkRoute` | Body `{ origin, destination, options }` dan response `RouteResult`, seperti di mock. Butuh `X-Device-Id` |

Kode error baru:

| Kode | Status | Kapan |
|---|---|---|
| `too_close`, `too_far` | 422 | Jarak garis lurus kurang dari 0,2 km atau lebih dari 40 km (sama dengan mock) |
| `outside_coverage` | 422 | Titik asal atau tujuan lebih dari 1 km dari jalan yang dikenal OSRM, misalnya di luar data atau di laut |
| `no_route` | 422 | Tidak ada jalan yang menghubungkan kedua titik |
| `routing_unavailable`, `geocoder_unavailable` | 503 | Produksi tanpa `ROUTING_URL` atau `GEOCODER_URL` |
| `routing_unreachable`, `geocoder_unreachable` | 503 | OSRM atau Photon tidak bisa dihubungi |
| `routing_failed`, `geocoder_failed`, `invalid_response` | 502 | OSRM atau Photon menjawab dengan error atau jawaban yang tidak dikenal |
| `timeout` | 504 | OSRM lebih dari 10 detik, atau Photon lebih dari 5 detik |

Semua pesannya dalam bahasa Indonesia dan tampil lewat `ApiError` seperti error lain.

### Aturan baru

- **Satu aturan untuk mock dan server.** `lib/domain/routeCheck.ts` berisi pengecekan jarak (`routeDistanceProblem`), pemilihan hazard dalam 20 m dari garis rute, skor, serta penanda "Paling mulus" dan "Tercepat" (`scoreRoutes`). Mock memakainya dengan garis rute tiruan, server dengan garis dari OSRM. Bobot dan rumus skornya tetap dari `routeScore.ts`.
- **Lebih cepat tanpa mengubah hasil.** Sebelum jarak persisnya dihitung dengan turf, laporan disaring dulu dengan perkiraan jarak datar yang murah (batas 25 m). Hitungan tiga rute mock turun dari sekitar 65 ms ke 9 ms. Tes acak memastikan tidak ada laporan yang terbuang: 2400 titik di sekitar batas 20 m, pada garis dengan segmen sampai 900 m, di seluruh rentang lintang Indonesia.
- **Kendaraan.** Mobil memakai graf mobil apa adanya, termasuk jalan tol. Motor memakai graf mobil tanpa jalan tol, karena motor dilarang masuk tol. Sepeda memakai graf sepeda (`ROUTING_BICYCLE_URL`). Kalau server sepeda tidak dipasang, sepeda memakai graf mobil tanpa tol, dan waktu tempuhnya dihitung dari kecepatan 15 km/jam.
- **Nama rute** diambil dari dua jalan utama menurut OSRM, misalnya "Via Jl. Jenderal Sudirman dan Jl. M.H. Thamrin". Kalau OSRM tidak memberi nama jalan, namanya "Rute 2" dan seterusnya. Dua rute dengan nama yang sama diberi nomor, misalnya "(rute 3)". Id rute dari OSRM adalah `r0` sampai `r2` (di mock `v0` sampai `v2`).
- **Paling banyak 3 rute**: rute terbaik menurut OSRM ditambah alternatifnya. OSRM kadang hanya menemukan satu atau dua.
- **Waktu tempuh dari OSRM tidak memperhitungkan lalu lintas**, jadi mengandaikan jalan lancar. Di Jakarta, waktu sebenarnya bisa jauh lebih lama.
- **Laporan di sekitar rute** diambil dari database dalam kotak di sekeliling semua garis rute (dilebarkan sekitar 55 m), lalu aturan bersama yang memutuskan mana yang dihitung. Laporan yang disembunyikan moderator tidak ikut. Laporan yang ditandai AI tetap ikut, sama seperti di peta.
- **Pencarian tempat** hanya mengembalikan tempat di Indonesia: kotak Indonesia dikirim ke Photon, lalu hasil dengan kode negara lain dibuang. Hasil bernama sama yang berjarak kurang dari 500 m digabung, karena OSM sering memetakan satu tempat dua kali (sebagai titik dan sebagai area). Jawaban disimpan di memori server selama 10 menit. Titik `lat,lng` dibulatkan ke 0,1° (sekitar 11 km), supaya pengguna yang berdekatan memakai simpanan yang sama.

### Batas per jam

| Aksi | Per perangkat | Per jaringan |
|---|---|---|
| Cek rute | 120 | 600 |
| Cari tempat (dengan `q`) | 300 | 1500 |

Daftar preset (`GET /api/places` tanpa `q`) tidak dibatasi.

### Hasil pengecekan

- **Mock tidak berubah.** Semua pasangan dari 12 preset dan dua titik bebas, dengan tiga kendaraan, siang dan malam: 1092 pengecekan, 516 di antaranya menghasilkan rute. Hasil `checkRoute` mock sebelum dan sesudah perubahan identik byte demi byte.
- **Server sama dengan mock** untuk garis rute yang sama: 792 pengecekan antar preset, 360 dengan rute, 1584 hazard. Hazard, posisinya di sepanjang rute, jaraknya dari garis, bobot, skor, label, jarak, waktu, dan penanda semuanya sama. `npm run db:check` sekarang ikut membandingkan ini di bagian "Read API", yang berlaku di hari seed dibuat.
- **Lewat HTTP**, di server dev mode database: preset tanpa perangkat; pencarian tanpa perangkat ditolak; `q` satu huruf; `q` terlalu panjang; pencarian ke Photon sungguhan beserta cache-nya; cek rute; `too_far`; `too_close`; body tidak valid; body bukan JSON; cek rute tanpa perangkat; dan `GET` (405). Di browser, `/cek-rute?dari=monas&ke=blok-m` di mode database memuat preset dan menampilkan tiga rute tanpa error.
- `lib/server/routing.ts` diuji dengan jawaban OSRM tiruan: URL untuk tiap kendaraan, nama rute, batas 3 rute, dan semua jalur error. `lib/server/geocoder.ts` diuji dengan jawaban Photon tiruan, termasuk penggabungan hasil dan cache.
- Fungsi unduh `osrm:prepare` diuji dengan server HTTP lokal: unduhan baru, melanjutkan unduhan yang terputus, MD5 tidak cocok, file yang sudah lengkap, dan server tanpa dukungan Range. Unduhan juga lanjut sendiri saat koneksi putus, karena unduhan pertama dari download.openstreetmap.fr putus di 15 MB. `scripts/osrm/download.test.ts` menguji bagian ini.
- Empat cek wajib lolos: `npx tsc --noEmit`, `npm test` (218 tes, 40 di antaranya baru), `npm run check:boundaries`, dan `CI=1 npm run build`.
- **Dengan OSRM sungguhan** (data DKI Jakarta per 9 Desember 2026), `npm run db:route-check` lolos semua:
  - tiga pasangan preset Jakarta dengan ketiga kendaraan menghasilkan 2–3 rute bernama jalan, misalnya Monas → Blok M "Via Jl. Mohammad Husni Thamrin dan Jl. Jenderal Sudirman", 10,6 km, 11 menit;
  - Kota Tua → Cawang: 2 dari 3 rute mobil lewat tol, sedangkan tidak ada rute motor yang lewat tol;
  - Gedung Sate → ITB (Bandung) dan Monas → Stasiun Citayam (Depok) dijawab `422 outside_coverage`;
  - satu cek rute (OSRM dan database) rata-rata 15 ms, paling lama 67 ms.
- **Di browser**, `/cek-rute` di mode database dengan OSRM menampilkan 3 rute untuk Monas → Blok M, 2 rute untuk Bundaran HI → Stasiun Manggarai, dan pesan "di luar wilayah peta rute" untuk rute di Bandung, tanpa error. Pesan itu sebelumnya meminta warga memilih titik yang lebih dekat ke jalan, yang menyesatkan kalau wilayahnya memang belum tercakup data.

### Yang berubah di luar folder backend

- `lib/api/route.ts`: cabang mock memakai `lib/domain/routeCheck.ts`, dan kode mock dimuat lewat `await import()`. Jadi file ini keluar dari daftar pengecualian `check:boundaries`, dan kode mock tidak lagi ikut terbawa ke browser di mode database. Ada fungsi baru `searchPlaces(q, near?)`. `getPlaces` dan `checkRoute` tidak berubah.
- `lib/types.ts`: hanya tipe baru `PlaceSearchResult`. `Place` tidak berubah (`city` tetap `"Jakarta" | "Bandung"`).
- `lib/domain/places.ts` (baru): preset tempat, dipindah dari `lib/mock/geo.ts` (yang mengekspornya ulang untuk seed), dan `searchPresetPlaces`.
- `lib/domain/routeCheck.ts` (baru), dan `MIN_ROUTE_KM = 0.2` di `lib/domain/limits.ts` (sebelumnya angka langsung di mock).
- `lib/mock/routeGeometry.ts`: `mockRouteLines`, garis rute tiruan dengan jarak dan waktu, untuk mock dan server development.
- `docker-compose.yml`: service `osrm-car` dan `osrm-bicycle` (profile `routing`, tidak ikut menyala dengan `db:up`).
- `package.json`: script `osrm:prepare`, `osrm:up`, `osrm:down`, dan `db:route-check`.
- `scripts/check-boundaries.mjs`: pengecualian `lib/api` tinggal 4 file, dan `lib/server` boleh memuat `lib/mock/routeGeometry` lewat `await import()` untuk garis tiruan saat development.
- Tidak ada komponen UI yang diubah.

### Untuk frontend

- **Kotak tempat belum memakai pencarian.** `searchPlaces(q, near)` sudah ada di `lib/api/route.ts`. Usulan: panggil saat pengguna mengetik (jeda sekitar 300 ms, minimal 2 huruf), kirim titik tengah peta atau lokasi pengguna sebagai `near`, dan tampilkan `detail` di bawah nama. `city` hasil pencarian bisa nama kota apa saja atau kosong, makanya tipenya `PlaceSearchResult`, bukan `Place`. Sampai itu dibuat, lokasi bebas tetap lewat klik peta atau "Lokasi saya".
- **Nama rute dari OSRM lebih panjang** dari nama mock. Judul daftar titik rusak memakai `selected.name.toLowerCase()`, jadi tampil "Titik rusak di via jl. mohammad husni thamrin dan jl. jenderal sudirman" (terlihat saat dicoba dengan OSRM). Usulan: tampilkan nama apa adanya, atau ganti judulnya jadi "Titik rusak di rute ini". Nama yang panjang juga membuat kartu rute tinggi di layar sempit.
- **`/metodologi`** menyebut waktu tempuh sebagai "perkiraan tiruan, belum dari layanan rute sungguhan". Saat OSRM dipakai, waktu tempuh datang dari OSRM tanpa data lalu lintas, jadi kalimat itu perlu disesuaikan. Ini perubahan UI, jadi tidak diubah dari sisi backend.
- **Jumlah rute bisa 1 sampai 3**, sedangkan mock selalu 3. Daftar rute dan peta membaca `alternatives` apa adanya, jadi seharusnya tetap tampil benar. Dengan satu rute, penanda "Paling mulus" dan "Tercepat" ada di rute yang sama. Tampilan dua rute sudah dicoba di browser dan normal; satu rute belum.

### Untuk ML (`ml/service`)

Tidak ada perubahan.

### Berbeda dari rencana

- **Geocoder: Photon.** Di produksi dipasang sendiri di VPS yang sama dengan OSRM. Saat development, instance publik komoot boleh dipakai sesekali.
- **Data uji lokal hanya DKI Jakarta**, bukan Indonesia atau Jawa. Cakupan produksi diputuskan bersama ukuran VPS di Fase 6.
- **Pencarian tempat belum dipakai UI** (rencana: `/cek-rute` jalan untuk lokasi bebas). Lokasi bebas sudah bisa lewat klik peta dan "Lokasi saya", dan server menerima titik mana pun.
- **Sepeda tanpa server sepeda memakai graf mobil tanpa tol**, dengan waktu tempuh dari kecepatan 15 km/jam.
- **Tambahan di kontrak:** fungsi `searchPlaces` dan tipe `PlaceSearchResult`.

### Perlu diketahui ke depan

- **OSRM dan Photon tidak punya login.** Di VPS, keduanya perlu dilindungi, misalnya dengan reverse proxy yang meminta header rahasia (seperti `CLASSIFY_KEY`) atau dengan membatasi siapa yang boleh menghubunginya. Server belum mengirim header rahasia ke keduanya; menambahkannya cukup kecil.
- **Tol yang boleh dilewati motor.** Rute motor menghindari semua jalan yang bertanda tol di OSM. Tol Bali Mandara punya jalur khusus motor. Kalau jalur itu juga bertanda tol di OSM, rute motor di Bali tidak akan lewat sana. Perlu dicek kalau data meluas ke luar Jakarta. Di Jakarta, motor memang tidak boleh masuk tol.
- **Data OSRM perlu diperbarui** secara berkala. Di lokal: `npm run osrm:down`, lalu `npm run osrm:prepare -- --fresh`, lalu `npm run osrm:up`. Untuk produksi, jadwalnya diatur di Fase 6.
- **Cache pencarian tempat ada di memori tiap instance server.** Di Vercel, tiap instance punya cache sendiri. Untuk sekarang itu cukup.
- **Photon publik** (photon.komoot.io) punya batas pemakaian wajar dan tidak dijamin selalu ada, jadi tidak untuk produksi.

### Ukuran OSRM untuk data Jakarta

Diukur di laptop development, sebagai bahan memilih ukuran VPS di Fase 6:

| Apa | Ukuran |
|---|---|
| Data OSM DKI Jakarta | 77 MB |
| Graf mobil, graf sepeda | 188 MB, 211 MB |
| Image Docker OSRM | 391 MB |
| RAM per server OSRM (mobil, sepeda) | sekitar 143 MB |
| Membangun graf mobil, graf sepeda | sekitar 33 detik, 22 detik |

Data Pulau Jawa (859 MB) sekitar 11 kali data Jakarta. Kalau kebutuhannya naik sebanding, kedua server butuh sekitar 3 GB RAM dan 5 GB disk. Angka itu hanya perkiraan dan perlu diukur sebelum memilih VPS.

Server download.openstreetmap.fr lambat saat dicoba: sekitar 16 KB/detik, dan koneksinya beberapa kali putus. Mengunduh 76 MB makan waktu lebih dari satu jam. Image OSRM dari ghcr.io selesai dalam 33 detik.

### Berikutnya

Fase 6: produksi. Ukuran VPS dan cakupan data OSRM dan Photon diputuskan di sana, dengan angka di atas sebagai titik awal.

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
