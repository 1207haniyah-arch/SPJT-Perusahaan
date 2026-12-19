# Arsitektur — SPJT Perusahaan

```mermaid
flowchart LR
  P[Petugas] --> FE[Frontend statis<br/>Bootstrap · DataTables · Chart.js<br/>generator .docx di browser]
  FE -->|Auth JWT| SB[Supabase Auth]
  FE <-->|baca/tulis state + Realtime| DB[(PostgreSQL<br/>spjt_state JSONB)]
  FE -->|unduh| DOCX[Surat SPJT / STPD .docx]
  X[Excel master & transaksi] -->|impor| FE
  FE -. mode demo .-> D[data/*.js sintetis]
```

- **Frontend** menghitung periode SPJT (besok s.d. 2 bulan ke depan) dan membuat surat Word langsung di browser (JSZip + template).
- **Supabase** menyimpan status kerja bersama; hanya pengguna login yang bisa menulis (RLS), perubahan tersebar realtime.
- **Mode demo**: tanpa konfigurasi, semua tersimpan di localStorage pengunjung.

## Struktur folder
```
frontend/          # tampilan (HTML + CSS + modul JavaScript), bisa di-host statis
  index.html
  css/             # gaya & tema
  js/              # modul aplikasi, urut sesuai nomor (00-config dimuat pertama)
  vendor/          # pustaka pihak ketiga yang di-bundle (bila ada)
  data/            # DATA DEMO sintetis untuk mode tanpa server
backend/           # skema database / layanan server
docs/              # dokumentasi & tangkapan layar
```
