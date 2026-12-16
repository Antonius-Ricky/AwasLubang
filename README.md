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

### Dua model, bekerja berurutan

Layanan analisis memakai Python dan FastAPI. Setiap foto melewati tahap berikut, dan AI hanya alat bantu awal: keputusan akhir tetap di tangan manusia.

| Tahap | Apa | Asal modelnya |
|---|---|---|
| 1. Penyaring jalan | **CLIP ViT-B/32**: apakah ini foto jalan atau bukan? | **Pretrained** (bobot LAION-2B), dipakai tanpa dilatih ulang. Kami hanya menyusun daftar kalimat pembanding dan menyetel ambangnya |
| 2. Detektor kerusakan | **YOLO26s** (640 px, dijalankan dengan ONNX Runtime): kotak lokasi, jenis, dan keyakinan | **Dilatih sendiri**: berangkat dari bobot COCO, lalu dilatih dengan data jalan (v2 melanjutkan v1) |
| 3. Aturan keparahan | Menentukan keparahan dan tingkat bahaya dari hasil deteksi | Bukan model AI, melainkan aturan terbuka di `lib/domain/classification.ts` |
| 4. Peninjauan | Menentukan perlu tidaknya moderator memeriksa | Aturan di `ml/configs/service.yaml` |

**Penyaring jalan.** Foto ditolak hanya kalau CLIP yakin 97% atau lebih bahwa itu bukan jalan. Pada skor 50% sampai 97%, foto tetap diterima dan ditandai untuk ditinjau.

**Kelas yang ditampilkan:** lubang, retak kulit buaya, retak memanjang, dan retak melintang. Satu kelas lagi ("kerusakan lain": tambalan, marka pudar, tutup selokan) ikut dilatih tetapi sengaja tidak pernah ditampilkan.

**Keparahan dan bahaya** dihitung dari deteksi dengan keyakinan 0,35 ke atas:

- **Berat:** 2 lubang atau lebih, atau 1 lubang yang menutup 12% luas foto atau lebih.
- **Sedang:** 1 lubang, atau retak kulit buaya yang menutup 20% luas foto atau lebih.
- **Ringan:** selain itu.
- Tingkat bahaya rendah, sedang, dan tinggi mengikuti keparahan. Bahaya naik satu tingkat kalau warga menandai pernah ada kecelakaan, atau kalau ada lubang di tempat tanpa penerangan.

Keparahan dihitung dari luas di foto, bukan dari kedalaman, jadi lubang di foto jarak dekat bisa tampak lebih parah dari aslinya.

**Kapan laporan ditinjau manusia:** kalau CLIP ragu, kalau tidak ada deteksi sama sekali, atau kalau ada deteksi dengan keyakinan 0,35 sampai 0,60. Satu deteksi dengan keyakinan 0,80 atau lebih sudah cukup untuk meyakinkan foto, jadi deteksi lemah di sebelahnya tidak lagi memicu peninjauan.

### Data pelatihan

Detektor v2 dilatih dengan **32.145 gambar**, hasil gabungan empat sumber setelah dipisah untuk validasi dan uji lalu disaring (bukan penjumlahan mentah). Label kelas diselaraskan ke format kotak YOLO. CLIP tidak memakai data ini.

| Sumber | Isi | Kegunaan |
|---|---|---|
| RDD2022 | Jalan dari Jepang, India, Norwegia, Ceko, AS, dan Tiongkok | Dasar pelatihan, dan pembanding agar kemampuan lama tidak hilang |
| RDDC2024-ID | 9.048 gambar jalan Indonesia, kebanyakan dari sudut pandang motor | Menyesuaikan model dengan kondisi Indonesia |
| PothRGBD | 1.000 foto lubang jarak dekat | Menambah contoh lubang yang difoto dari dekat, seperti foto warga |
| IDANBARU | 717 foto lubang jarak dekat (minor, medium, major) | Sama, dan sebagian fotonya dipakai sebagai data uji |

Lisensi tiap sumber ada di [`ml/README.md`](ml/README.md).

### Hasil pengujian

Angka berikut dari [`ml/detector-v2-report.md`](ml/detector-v2-report.md), memakai data uji yang tidak pernah dipakai untuk melatih. **mAP@0.5 bukan persentase akurasi biasa**: kotak baru dianggap benar kalau menimpa kotak label manusia minimal 50%, dan lubang yang terlewat maupun kotak palsu sama-sama menurunkan nilai (skala 0 sampai 1).

| Data uji | Metrik | v1 | v2 |
|---|---|---|---|
| Jalan Indonesia (1.374 foto) | mAP@0.5 semua kelas | 0,094 | **0,216** |
| Jalan Indonesia | mAP@0.5 lubang | 0,088 | **0,201** |
| Lubang jarak dekat (215 foto) | mAP@0.5 lubang | 0,392 | **0,732** |
| RDD2022 (5.381 foto) | mAP@0.5 semua kelas | 0,627 | 0,622 |
| RDD2022 | mAP@0.5 lubang | 0,545 | 0,536 |

Ukuran yang lebih mudah dibayangkan adalah berapa persen foto berlubang yang berhasil dikenali (minimal satu lubang dengan keyakinan 0,35 ke atas):

| Data uji | v1 | v2 |
|---|---|---|
| Lubang jarak dekat | 43% | **93%** |
| RDD2022 | 54,5% | 61,2% |
| Jalan Indonesia | 17,2% | 16,8% (tidak membaik) |

Hal yang perlu diperhatikan saat membaca angka ini:

- **Hasil jarak dekat cenderung optimis.** Foto uji IDANBARU berasal dari sumber yang sama dengan sebagian foto latihnya (adegan berbeda), dan label tingkatnya sebagian besar diberi oleh skrip.
- **Foto jalan Indonesia masih sulit.** Pada 184 dari 464 foto uji Indonesia yang berlubang, lubang terbesar kurang dari 1% luas gambar (video dari motor), dan label dataset itu kadang menyebut aspal rapuh, tambalan, atau tepi jalan rusak sebagai lubang.
- **Keparahan tidak diprediksi model.** Kotak yang lebih baik membuat keparahan lebih baik, tetapi ambang 12% dan 20% adalah keputusan tim dan belum dikalibrasi dengan penilaian petugas lapangan.

**Penyaring CLIP:** dari 5.381 foto jalan RDD2022, tidak ada yang salah ditolak. Dari 213 foto bukan jalan yang dikumpulkan sendiri (swafoto, makanan, ruangan, tangkapan layar, hewan, dokumen, dan sejenisnya), 93,9% ditolak. Jumlah 213 itu kecil, jadi angka ini perkiraan kasar.

**Kecepatan dan memori:** sekitar 60 ms per foto untuk detektor dan sekitar 51 ms untuk CLIP di CPU laptop, dengan pemakaian memori sekitar 1,35 GB (sebagian besar oleh CLIP).

## Status

Masih dikembangkan dan **belum siap dipakai publik**. Yang masih kurang antara lain pengaburan wajah dan pelat nomor pada foto (sedang dikembangkan, belum terpasang di alur laporan), penyimpanan foto di produksi, data batas wilayah, serta server untuk model dan rute.

## Teknologi

Next.js 16, React 19, TypeScript, Tailwind CSS 4, MapLibre, PostgreSQL + PostGIS dengan Drizzle, OSRM untuk rute, serta Python (FastAPI, YOLO26s, CLIP ViT-B/32, ONNX Runtime) untuk analisis foto. Model dilatih dengan PyTorch dan Ultralytics.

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
- Detektor: [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) (AGPL-3.0). Karena lisensi ini, kode layanan ML harus tetap publik.
- Penyaring jalan: CLIP ViT-B/32 lewat [OpenCLIP](https://github.com/mlfoundations/open_clip), bobot LAION-2B, dipakai tanpa pelatihan ulang.
- Blur privasi: deteksi wajah dengan [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) dari OpenCV Zoo (MIT). Detektor pelat dilatih dengan foto jalan Indonesia yang dilabeli sendiri dan beberapa dataset pelat nomor publik.
- Foto contoh blur: detikcom.
- Peta: [OpenStreetMap](https://www.openstreetmap.org/copyright) lewat [OpenFreeMap](https://openfreemap.org).
