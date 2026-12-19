# SPJT backend: Supabase

| File | Contents |
|---|---|
| `supabase/01_setup_state_rls.sql` | `spjt_state` table (shared work state per entity, stored as JSONB), RLS so only signed-in users can write, Realtime enabled. |
| `supabase/02_pengetatan_opsional.sql` | Optional hardening: restricts reads to signed-in users as well. |

Every officer change (letter status, notes, sale reports) is saved to `spjt_state` and broadcast through **Supabase Realtime** to every open device. Put the project URL and **anon key** in `frontend/js/00-config.js`.
