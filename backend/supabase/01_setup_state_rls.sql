-- ============================================================
--  SETUP SUPABASE untuk SPJT (jalankan di Supabase -> SQL Editor)
--  Konsep: seluruh perubahan aplikasi disimpan dalam SATU baris
--  (id = 'main') berisi kolom JSON. Master 35 ribu kendaraan
--  tetap tertanam di file HTML, jadi baris ini kecil.
-- ============================================================

-- 1) Tabel state bersama
create table if not exists public.spjt_state (
  id         text primary key,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- 2) Aktifkan Row Level Security
alter table public.spjt_state enable row level security;

-- 3) SEMUA orang (anon + login) boleh MEMBACA  -> tampilan realtime untuk semua perangkat
drop policy if exists spjt_read_all on public.spjt_state;
create policy spjt_read_all on public.spjt_state
  for select using (true);

-- 4) Hanya user yang LOGIN (admin) boleh MENULIS
drop policy if exists spjt_insert_auth on public.spjt_state;
create policy spjt_insert_auth on public.spjt_state
  for insert to authenticated with check (true);

drop policy if exists spjt_update_auth on public.spjt_state;
create policy spjt_update_auth on public.spjt_state
  for update to authenticated using (true) with check (true);

-- 5) Aktifkan Realtime pada tabel (agar perubahan admin langsung muncul di semua layar)
alter publication supabase_realtime add table public.spjt_state;

-- 6) (Opsional) baris awal kosong; aplikasi juga akan membuatnya otomatis
insert into public.spjt_state (id, data) values ('main', '{}'::jsonb)
  on conflict (id) do nothing;

-- ============================================================
--  MEMBUAT AKUN ADMIN
--  Buka Supabase -> Authentication -> Users -> "Add user"
--  Isi email + password. Akun itulah yang bisa MENGUBAH data.
--  (Semua pengunjung lain otomatis "mode lihat".)
-- ============================================================
