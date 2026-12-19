# Backend SPJT — Supabase

| Berkas | Isi |
|---|---|
| `supabase/01_setup_state_rls.sql` | Tabel `spjt_state` (status kerja tersinkron per entitas dalam JSONB), RLS: tulis hanya untuk pengguna login, Realtime aktif. |
| `supabase/02_pengetatan_opsional.sql` | Mengubah akses baca menjadi khusus pengguna login (untuk data yang tidak boleh dilihat publik). |

Alur: setiap perubahan petugas (status surat, catatan, lapor jual) disimpan ke `spjt_state` dan disiarkan lewat **Supabase Realtime** ke semua perangkat yang terbuka. Isi `frontend/js/00-config.js` dengan URL proyek + **anon key**.
