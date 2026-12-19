# Architecture: SPJT

```mermaid
flowchart LR
  P[Officer] --> FE[Static frontend<br/>Bootstrap · DataTables · Chart.js<br/>.docx generator in browser]
  FE -->|Auth JWT| SB[Supabase Auth]
  FE <-->|read/write state + Realtime| DB[(PostgreSQL<br/>spjt_state JSONB)]
  FE -->|download| DOCX[SPJT / STPD letter .docx]
  X[Excel: vehicle master & payments] -->|import| FE
  FE -. demo mode .-> D[data/*.js synthetic]
```

- **Frontend** calculates the SPJT period (tomorrow to two months ahead) and builds Word letters in the browser (JSZip + template).
- **Supabase** stores the shared work state; only signed-in users can write (RLS), and changes spread in realtime.
- **Demo mode**: with no server configured, everything is stored in the visitor's localStorage.

## Folder structure
```
frontend/          # display layer (HTML + CSS + JavaScript modules), static hosting
  index.html
  css/             # styles and themes
  js/              # app modules, loaded in numbered order (00-config first)
  vendor/          # bundled third-party libraries (if any)
  data/            # SYNTHETIC demo data for serverless mode
backend/           # database schema / server-side service
docs/              # documentation and screenshots
```
