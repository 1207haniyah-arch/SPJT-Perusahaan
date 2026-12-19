/* Konfigurasi koneksi backend.
 * - Versi demo ini SENGAJA kosong: aplikasi berjalan dengan data dummy.
 * - Untuk produksi isi URL proyek Supabase + ANON key (kunci publik, aman di browser
 *   karena akses data dibatasi Row Level Security di database).
 * - JANGAN PERNAH menaruh service_role key / password di sini. Lihat SECURITY.md. */
window.SPJT_SUPABASE_URL  = "";   /* demo: tanpa server */
window.SPJT_SUPABASE_ANON = "";
window.SPJT_STATE_ID      = "main";                          // 1 dokumen bersama untuk semua perangkat
