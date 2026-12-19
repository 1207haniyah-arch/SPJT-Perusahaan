# SPJT — Surat Peringatan Jatuh Tempo Pajak Kendaraan (Versi Demo)

> **Demo portofolio.** Semua perusahaan, nomor polisi, dan nominal di repositori ini **fiktif**. Data tersimpan hanya di browser pengunjung (localStorage).

**English summary:** SPJT is a web app that automatically finds companies whose vehicles' tax due date falls between tomorrow and two months ahead, then generates ready-to-print warning letters (Word .docx) with a vehicle attachment table. It replaced a manual spreadsheet process at a regional tax office and tracks whether letters lead to payment.

## Masalah yang diselesaikan
Sebelumnya petugas menyaring puluhan ribu baris Excel setiap hari untuk mencari perusahaan yang kendaraannya akan jatuh tempo, lalu mengetik surat satu per satu. SPJT menghitungnya otomatis setiap kali dibuka dan membuat surat dalam satu klik.

## Fitur utama
- **Periode SPJT dinamis**: kendaraan dengan jatuh tempo besok s.d. 2 bulan ke depan, dihitung dari tanggal hari ini.
- **Dashboard**: perusahaan yang harus disurati hari ini, kendaraan lewat jatuh tempo, sudah bayar periode berjalan.
- **Generate surat Word (.docx)** dari template: surat halaman 1 + lampiran daftar kendaraan; juga mode **STPD** untuk kendaraan yang sudah lewat jatuh tempo.
- **Efektivitas SPJT**: membandingkan tanggal surat terbit dengan tanggal bayar (berhasil < 1 bulan, 1–3 bulan, > 3 bulan).
- **Statistik & estimasi potensi PKB** (tarif lama/baru, bobot jenis kendaraan), **profiling** perusahaan, **peta** sebaran.
- **Import/Export Excel**: master kendaraan, transaksi bulanan, perubahan status (dijual/mutasi/ganti nopol), riwayat dan log perubahan.
- **Mode online (versi produksi)**: Supabase Auth + sinkronisasi realtime per entitas antar petugas.

## Teknologi
JavaScript, Bootstrap 5, DataTables, Chart.js, Leaflet, JSZip (pembuatan .docx di browser), SheetJS, Supabase.

## Cara mencoba
Buka `index.html` di browser (butuh internet untuk memuat pustaka CDN), atau aktifkan **GitHub Pages**. Data demo dibuat relatif terhadap tanggal hari ini, jadi selalu ada perusahaan yang masuk periode SPJT.

## Tangkapan layar
| Dashboard | SPJT Hari Ini |
|---|---|
| ![](docs/01-dashboard.png) | ![](docs/02-spjt-hari-ini.png) |
| **Statistik** | **Contoh surat yang dihasilkan** |
| ![](docs/03-statistik.png) | ![](docs/04-contoh-surat-spjt.png) |

## Catatan privasi
Data kendaraan dan perusahaan asli, kop surat resmi, nomor kontak, serta kredensial server telah dihapus dan diganti data sintetis.

---
Dibuat oleh **Hani** · UPTD PPRD Wilayah Samarinda, Bapenda Provinsi Kalimantan Timur.
