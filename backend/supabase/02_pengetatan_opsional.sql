-- Opsional (disarankan bila data tidak untuk publik):
-- ganti policy baca-semua menjadi hanya pengguna login.
drop policy if exists spjt_read_all on public.spjt_state;
create policy spjt_read_auth on public.spjt_state
  for select to authenticated using (true);
revoke all on public.spjt_state from anon;
