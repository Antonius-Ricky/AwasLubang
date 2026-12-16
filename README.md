# AwasLubang

**Laporkan, pantau, hindari jalan berlubang.**

AwasLubang adalah aplikasi web tempat warga melaporkan jalan rusak dengan foto dan titik lokasi, melihat sudah berapa hari kerusakan itu dibiarkan, dan mengecek lubang di rute sebelum berangkat.

*AwasLubang is a civic web app for reporting and tracking damaged roads in Indonesia. The interface is in Indonesian.*

**Demo:** <https://awaslubang.vercel.app>. Semua angka dan laporan di demo adalah **data contoh**, bukan data sungguhan.

## Yang bisa dilakukan

| Halaman | Isi |
|---|---|
| **Lapor** (`/lapor`) | Foto, tandai lokasi, kirim. Tanpa login |
| **Peta** (`/peta`) | Jalan rusak yang dilaporkan: tingkat bahaya, status perbaikan, dan lama dibiarkan |
| **Cek rute** (`/cek-rute`) | Membandingkan rute berdasarkan jumlah dan bahaya lubang, dengan skor kenyamanan untuk motor, mobil, dan sepeda, plus mode malam. **Baru melayani Jakarta** |
| **Daerah** (`/daerah`) | Peringkat kabupaten/kota menurut laporan yang masih terbuka, lama dibiarkan, dan persentase perbaikan yang dikonfirmasi warga |
| **Metodologi** (`/metodologi`) | Cara setiap angka dan status dihitung |
| **Dasbor staf** (`/dasbor`) | Moderator meninjau laporan, petugas menandai perbaikan. Butuh login dan database |

## Lihat fiturnya

Semua gambar memakai **data contoh**. Foto jalan di dalamnya adalah ilustrasi, dan hasil analisis pada alur lapor berasal dari classifier tiruan.

### Beranda

<img src="docs/screenshots/beranda.jpg" alt="Halaman beranda AwasLubang" width="800">

Di bawah judul ada animasi jalan: mobil menghantam lubang sampai lampu depannya pecah, lalu sepeda motor terjungkal di lubang dan meledak. Mobilnya berganti-ganti (sedan, pikap kabin ganda, angkot, hatchback, MPV, dan SUV). Animasi bisa dijeda, dan tampil sebagai gambar diam bila perangkat meminta gerakan dikurangi.

<img src="docs/screenshots/beranda-animasi.webp" alt="Animasi beranda: sedan menghantam lubang, sepeda motor terjungkal lalu meledak, kemudian pikap lewat" width="800">

### Melaporkan kerusakan, tanpa login

Foto diambil langsung dengan kamera di aplikasi, dengan waktu dan lokasi GPS tercatat otomatis. Setelah dianalisis, pin di peta hanya bisa digeser sedikit dari titik foto.

| 1. Kamera dengan stempel waktu dan GPS | 2. Hasil analisis foto | 3. Lokasi terkunci ke titik foto |
|:---:|:---:|:---:|
| <img src="docs/screenshots/lapor-1-kamera.jpg" alt="Kamera di dalam aplikasi" width="260"> | <img src="docs/screenshots/lapor-2-hasil-analisis.jpg" alt="Hasil deteksi lubang" width="260"> | <img src="docs/screenshots/lapor-3-lokasi.jpg" alt="Pin lokasi di peta" width="260"> |

#### Contoh: model AI memindai foto

Tangkapan layar dari layanan ML yang berjalan lokal (detektor v2 + gerbang jalan CLIP), bukan classifier tiruan. Kalau satu lubang terdeteksi dengan keyakinan 80% atau lebih, laporan langsung diterima tanpa tinjauan manual. Kalau tidak ada kerusakan yang ditemukan, aplikasi mengatakannya terus terang, tetapi laporan tetap diterima dan ditinjau manual karena detektor masih bisa melewatkan lubang. Foto hanya ditolak kalau jelas bukan jalan.

| 1. Sedang memindai | 2. Lubang terdeteksi | 3. Jalan dalam kondisi baik |
|:---:|:---:|:---:|
| <img src="docs/screenshots/model-1-memindai.jpg" alt="Layar memindai foto dengan garis pindai" width="260"> | <img src="docs/screenshots/model-2-lubang.jpg" alt="Empat lubang terdeteksi, yang terkuat 82%, keparahan parah" width="260"> | <img src="docs/screenshots/model-3-jalan-baik.jpg" alt="Tidak ada kerusakan terdeteksi pada jalan mulus" width="260"> |

| 4. Bukan jalan: foto ditolak | 5. Lanjut: tandai lokasi | 6. Lanjut: detail |
|:---:|:---:|:---:|
| <img src="docs/screenshots/model-4-ditolak.jpg" alt="Foto lubang wastafel ditolak karena bukan jalan" width="260"> | <img src="docs/screenshots/model-5-lokasi.jpg" alt="Pin lokasi terkunci ke titik foto di Kota Jakarta Pusat" width="260"> | <img src="docs/screenshots/model-6-detail.jpg" alt="Formulir detail laporan: umur kerusakan, kecelakaan, penerangan, posisi, jenis jalan, catatan" width="260"> |

#### Blur pelat nomor dan wajah (masih dikembangkan)

Sebelum foto warga disimpan, pelat nomor ditutup dengan warna rata dan wajah dibuat kotak-kotak lalu diburamkan. Hanya foto yang sudah diburamkan yang disimpan. Kalau blur gagal, foto ditolak, bukan disimpan apa adanya. Tangkapan layar ini dari panel uji yang hanya muncul saat pengembangan, dengan layanan ML lokal. Blur belum terpasang di alur laporan.

Modelnya masih tahap awal. Di foto ini, pelat depan dua sepeda motor terdekat belum tertutup. Pada uji dengan foto jalan Indonesia, model baru menemukan sekitar tiga dari empat pelat yang tingginya 15 piksel atau lebih, sedangkan targetnya 95%.

<img src="docs/screenshots/blur-privasi.jpg" alt="Panel uji blur: foto asli dan hasil blur berdampingan, 2 pelat dan 5 wajah ditutup" width="800">

<sub>Foto: detikcom.</sub>

### Peta laporan

Semua laporan di peta, bisa disaring menurut tingkat bahaya, jenis kerusakan, dan status.

<img src="docs/screenshots/peta.jpg" alt="Peta laporan jalan rusak di Jakarta dengan panel filter" width="800">

### Detail laporan

Penghitung hari menunjukkan sudah berapa lama kerusakan dibiarkan. Warga lain bisa menekan "Saya juga kena" untuk menaikkan prioritas.

<img src="docs/screenshots/detail-laporan.jpg" alt="Detail laporan dengan penghitung hari dan tombol dukungan" width="800">

### Konfirmasi perbaikan oleh warga

Status "Diperbaiki" butuh dua warga berbeda yang memotret di lokasi. Laporan yang sudah diperbaiki menampilkan foto sebelum dan sesudah.

| Formulir konfirmasi | Sebelum dan sesudah |
|:---:|:---:|
| <img src="docs/screenshots/konfirmasi-perbaikan.jpg" alt="Formulir konfirmasi perbaikan" width="260"> | <img src="docs/screenshots/sebelum-sesudah.jpg" alt="Penggeser foto sebelum dan sesudah" width="520"> |

### Cek rute (Jakarta)

Pilih asal, tujuan, dan kendaraan, lalu bandingkan lubang di tiap alternatif rute.

<img src="docs/screenshots/cek-rute.jpg" alt="Formulir cek rute dengan tiga alternatif di peta" width="800">

<img src="docs/screenshots/cek-rute-hasil.jpg" alt="Perbandingan skor kenyamanan tiga rute" width="800">

**Mode peringatan** (simulasi) memperlihatkan peringatan yang muncul di sepanjang rute.

<img src="docs/screenshots/mode-peringatan.jpg" alt="Simulasi mode peringatan" width="800">

### Peringkat dan statistik daerah

<img src="docs/screenshots/daerah-peringkat.jpg" alt="Peringkat kabupaten dan kota" width="800">

<img src="docs/screenshots/daerah-detail.jpg" alt="Statistik Kota Jakarta Selatan" width="800">

### Metodologi yang terbuka

<img src="docs/screenshots/metodologi.jpg" alt="Halaman metodologi dan disclaimer" width="800">

### Untuk staf

Moderator meninjau laporan, admin mengundang staf, dan petugas dinas menandai perbaikan di wilayah tugasnya.

<img src="docs/screenshots/staf-masuk.jpg" alt="Halaman masuk staf" width="800">

<img src="docs/screenshots/staf-antrean.jpg" alt="Antrean review di dasbor staf" width="800">

<img src="docs/screenshots/staf-kelola.jpg" alt="Undang staf dengan peran admin, moderator, atau petugas dinas" width="800">

## Prinsip

- **Warga tetap anonim.** Tidak ada akun warga. Perangkat hanya dikenali lewat penanda acak, yang di server disimpan dalam bentuk hash.
- **Foto diambil di tempat.** Foto hanya bisa diambil lewat kamera di dalam aplikasi, bukan dari galeri. Lokasi GPS dan waktu tercatat otomatis. Ini mempersulit foto lama atau lokasi yang salah, walau GPS palsu tetap mungkin.
- **Klaim saja tidak cukup.** Laporan baru berstatus "Diperbaiki" setelah dua warga berbeda mengirim foto dari lokasi.
- **Lebih baik ditinjau daripada ditolak.** Hanya foto yang jelas bukan jalan yang ditolak. Hasil yang ragu diterima dan ditinjau manusia.

## Analisis foto

Model di folder [`ml/`](ml/) memeriksa apakah foto memang jalan, mendeteksi lubang dan retakan, lalu memperkirakan keparahannya. Model ini belum sempurna: lubang yang kecil atau jauh sering terlewat, dan belum diuji pada foto malam atau jalan basah. Tanpa layanan model, aplikasi memakai classifier tiruan untuk pengembangan. Hasil pengujian ada di [`ml/detector-v2-report.md`](ml/detector-v2-report.md).

## Status

Masih dikembangkan dan **belum siap dipakai publik**. Yang masih kurang antara lain pengaburan wajah dan pelat nomor pada foto (sedang dikembangkan, belum terpasang di alur laporan), penyimpanan foto di produksi, data batas wilayah, serta server untuk model dan rute.

## Teknologi

Next.js 16, React 19, TypeScript, Tailwind CSS 4, MapLibre, PostgreSQL + PostGIS dengan Drizzle, OSRM untuk rute, serta Python (FastAPI, YOLO, CLIP) untuk analisis foto.

## Menjalankan di komputer sendiri

Butuh Node.js 24.

```bash
npm install
npm run dev
```

Buka <http://localhost:3000>. Secara bawaan aplikasi memakai data contoh, jadi tidak perlu database. Kamera hanya bisa dibuka di `localhost` atau lewat `https`.

- Database, API, login staf, dan rute sungguhan: [`docs/backend-dev.md`](docs/backend-dev.md)
- Model dan layanan analisis foto: [`ml/README.md`](ml/README.md)
- Rencana backend: [`docs/backend-plan.md`](docs/backend-plan.md)

## Sumber data dan lisensi pihak ketiga

- Data latih: [RDD2022](https://arxiv.org/abs/2209.08538) (Arya dkk., CC BY-SA 4.0), disalin dari [Kaggle](https://www.kaggle.com/datasets/aliabdelmenam/rdd-2022). Sumber tambahan beserta lisensinya ada di [`ml/README.md`](ml/README.md).
- Detektor: [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) (AGPL-3.0).
- Blur privasi: deteksi wajah dengan [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) dari OpenCV Zoo (MIT). Detektor pelat dilatih dengan foto jalan Indonesia yang dilabeli sendiri dan beberapa dataset pelat nomor publik.
- Foto contoh blur: detikcom.
- Peta: [OpenStreetMap](https://www.openstreetmap.org/copyright) lewat [OpenFreeMap](https://openfreemap.org).
