# Security Policy: SPJT

## Principles
1. **No secrets in the repository.** Server URLs, API keys, tokens and passwords are never committed. Configuration is set at deploy time (`frontend/js/00-config.js` or Script Properties), and `.env` files are ignored by git.
2. **The frontend is only a display layer.** The browser holds no special privileges; access rules are enforced on the server and in the database.
3. **Least privilege.** Visitors without login cannot read data; each role gets only the permissions it needs.
4. **Demo data only in public.** Real agency data is never uploaded to GitHub.

## How this app applies them
- Writes are allowed only for signed-in users (`spjt_insert_auth`, `spjt_update_auth`); other visitors are read-only.
- For non-public data, run `backend/supabase/02_pengetatan_opsional.sql` so anonymous visitors cannot read at all.
- The admin account is created manually in the Supabase dashboard; self sign-up is disabled.

## Supabase keys: anon vs service_role
| Key | In the browser? | Notes |
|---|---|---|
| `anon` / publishable | Yes | Public by design; without login it only gets what RLS policies allow. |
| `service_role` / secret | **Never** | Bypasses RLS. Server-side scripts only, stored as a secret. |

## Other measures
- Every text value from data is HTML-escaped before rendering (XSS protection); no `eval` on user input.
- Excel imports are validated column by column before being sent to the server; anomalous rows are set aside, not saved.
- Logout clears the local session.

## Reporting a vulnerability
Please do not open a public issue. Contact the repository owner through GitHub or LinkedIn.
