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

## Prinsip

- **Warga tetap anonim.** Tidak ada akun warga. Perangkat hanya dikenali lewat penanda acak, yang di server disimpan dalam bentuk hash.
- **Foto diambil di tempat.** Foto hanya bisa diambil lewat kamera di dalam aplikasi, bukan dari galeri. Lokasi GPS dan waktu tercatat otomatis. Ini mempersulit foto lama atau lokasi yang salah, walau GPS palsu tetap mungkin.
- **Klaim saja tidak cukup.** Laporan baru berstatus "Diperbaiki" setelah dua warga berbeda mengirim foto dari lokasi.
- **Lebih baik ditinjau daripada ditolak.** Hanya foto yang jelas bukan jalan yang ditolak. Hasil yang ragu diterima dan ditinjau manusia.

## Analisis foto

Model di folder [`ml/`](ml/) memeriksa apakah foto memang jalan, mendeteksi lubang dan retakan, lalu memperkirakan keparahannya. Model ini belum sempurna: lubang yang kecil atau jauh sering terlewat, dan belum diuji pada foto malam atau jalan basah. Tanpa layanan model, aplikasi memakai classifier tiruan untuk pengembangan. Hasil pengujian ada di [`ml/detector-v2-report.md`](ml/detector-v2-report.md).

## Status

Masih dikembangkan dan **belum siap dipakai publik**. Yang masih kurang antara lain pengaburan wajah dan pelat nomor pada foto, penyimpanan foto di produksi, data batas wilayah, serta server untuk model dan rute.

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
- Peta: [OpenStreetMap](https://www.openstreetmap.org/copyright) lewat [OpenFreeMap](https://openfreemap.org).
