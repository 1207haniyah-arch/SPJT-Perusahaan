# SPJT — Surat Peringatan Jatuh Tempo Pajak Kendaraan Perusahaan

> **Versi demo portofolio.** Semua data di repositori ini fiktif. Lihat [Kenapa memakai data demo?](#kenapa-memakai-data-demo) · [Arsitektur](docs/ARCHITECTURE.md) · [Keamanan](SECURITY.md)

Mendeteksi otomatis perusahaan yang kendaraannya akan jatuh tempo PKB dan membuat surat peringatan siap cetak.

**English summary:** SPJT automatically finds companies whose vehicle tax falls due between tomorrow and two months ahead, then generates ready-to-print Word warning letters with a vehicle attachment table. It replaced a manual spreadsheet process and measures whether letters lead to payment. State is shared across officers through Supabase with realtime sync and row-level security. This public version uses synthetic data.

## Masalah yang diselesaikan
Sebelumnya petugas menyaring puluhan ribu baris Excel setiap hari untuk mencari perusahaan yang kendaraannya akan jatuh tempo, lalu mengetik surat satu per satu. SPJT menghitungnya otomatis dan membuat surat dalam satu klik.

## Fitur utama
- **Periode SPJT dinamis** dihitung dari tanggal hari ini.
- **Generate surat Word (.docx)** dari template: surat + lampiran daftar kendaraan; mode **STPD** untuk yang sudah lewat jatuh tempo.
- **Efektivitas SPJT**: tanggal surat vs tanggal bayar.
- **Statistik & estimasi potensi PKB**, profiling perusahaan, peta sebaran.
- **Impor/Ekspor Excel**, riwayat & log perubahan, sinkronisasi realtime antar petugas.

## Arsitektur singkat
| Lapisan | Isi | Folder |
|---|---|---|
| Frontend | JavaScript modular, Bootstrap 5, DataTables, Chart.js, Leaflet, JSZip | `frontend/` |
| Backend | Supabase: Auth, PostgreSQL (JSONB state), Realtime, RLS | `backend/supabase/` |
| Data demo | 2.179 kendaraan & 220 perusahaan fiktif | `frontend/data/` |

Detail alur data ada di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Kenapa memakai data demo?
Aplikasi ini dipakai untuk pekerjaan nyata di instansi pemerintah dan mengolah data wajib pajak yang **bersifat rahasia** (UU Perpajakan & UU Pelindungan Data Pribadi). Karena itu repositori publik ini adalah **versi demo**:
- Seluruh nama, alamat, nomor telepon, nomor polisi, NIP, dan nominal adalah **data sintetis** yang dibangkitkan program, bukan data asli yang disamarkan.
- Angka agregat diacak/diskalakan sehingga tidak mencerminkan penerimaan pajak sebenarnya.
- URL server, API key, token, kop surat resmi, logo instansi, dan kontak petugas **dihapus**.
- Kode program, logika bisnis, struktur basis data, dan alur kerja **sama dengan versi produksi**.

## Cara mencoba
- **Online:** buka halaman GitHub Pages repositori ini (Settings → Pages → branch `main`, folder `/`).
- **Lokal:** buka `frontend/index.html` di browser. Tidak perlu instalasi; data demo langsung termuat.

## Tangkapan layar
| Dashboard | SPJT Hari Ini |
|---|---|
| ![](docs/screenshots/01-dashboard.png) | ![](docs/screenshots/02-spjt-hari-ini.png) |
| **Statistik** | **Contoh surat yang dihasilkan** |
| ![](docs/screenshots/03-statistik.png) | ![](docs/screenshots/04-contoh-surat-spjt.png) |

---
Dibuat oleh **Hani** · UPTD PPRD Wilayah Samarinda, Bapenda Provinsi Kalimantan Timur.
