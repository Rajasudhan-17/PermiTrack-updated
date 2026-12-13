# DEPLOYMENT AUDIT — Vercel, Render & Supabase PostgreSQL Configuration

**Audited Stack:** React/Vite on Vercel (`https://permitackfrontend.vercel.app`) + Flask/Gunicorn on Render (`https://permitrack-backend-zqyz.onrender.com`) + Supabase PostgreSQL `17.6` (`wilbjxwwoituormvslxj`).

---

## 1. Vercel Deployment Audit (`frontend/`)

- **Configuration Checked:** [frontend/vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json), [frontend/package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/package.json), live headers (`task-5417`).
- **Findings:**
  - **`OPS-001` (Medium — Caching):** Live Vercel serves `/assets/index-yZbXaNvP.js` (`89,172 B` gzip wire size) with **`cache-control: public, max-age=0, must-revalidate`**. Because Vite outputs content-hashed filenames in `/assets/`, omitting `"headers"` in `frontend/vercel.json` disables immutable browser caching on repeat visits.
  - **`OPS-002` (Medium — Config Typo):** Live Vercel bundle has `VITE_API_BASE_URL` compiled as `https://permitrack-backend-zqyz.onrender.com/api/vi` (typo `/api/vi` instead of `/api/v1`). Works only because `client.ts:4` normalizes `/api/vi` -> `/api/v1`.
  - **`OPS-003` (Medium — Security Headers):** Live Vercel responses return `Strict-Transport-Security`, but omit `X-Content-Type-Options`, `X-Frame-Options` / CSP `frame-ancestors`, and `Referrer-Policy` (whereas Flask sets them only on Flask responses).
  - **`OPS-004` (Low — Build Parity):** Root [package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/package.json) runs `vite` against root `src/` while `"build"` executes `cd frontend && npm run build`; `api/index.py` at repo root exposes Python stack traces if ever routed by Vercel.

---

## 2. Render Deployment Audit (`backend/` & `render.yaml`)

- **Configuration Checked:** [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml), live HTTP checks (`task-5417`, `task-5394`), live Supabase `worker_lease` state.
- **Verified Working:**
  - `render.yaml` specifies `rootDir: backend`, `buildCommand: pip install -r requirements.txt`, `startCommand: gunicorn -b 0.0.0.0:$PORT --workers 2 --threads 4 app:app` (correctly omits `--preload`), `AUTO_CREATE_TABLES="false"`, `ENABLE_EMBEDDED_EMAIL_WORKER="false"`, `REDIS_URL` completely absent, plus dedicated `permitrack-email-worker` (`flask --app app run-email-worker`).
  - Live `permitrack-backend-zqyz.onrender.com` serves commit `5f4518f` (`OPTIONS` returns `max_age=86400`, `/healthz` returns `200 {"status":"ok"}`, `worker_lease` active in Supabase).
- **Findings:**
  - **`OPS-005` (High — Latency / Geography):** Live Render `GET /` (`0` DB queries) averaged `p50 = 287.6 ms`, whereas `GET /healthz` (`1` trivial `SELECT 1` query) averaged **`p50 = 976.7 ms` (`p95 = 2186.3 ms`)** — a **`~689 ms` single-query round-trip penalty**, confirming Render is likely deployed in a different region (e.g., US) than Supabase (`aws-0-ap-southeast-1`, Singapore). Every endpoint making `4–6` sequential DB round-trips pays `~2.5–4.0s` network overhead across continents!
  - **`OPS-006` (High — Cold Start & Ephemeral Files):** Live container hostname `srv-dao1pvg473hc73b4f8sg-hibernate-...` runs on Render Free tier, hibernating after inactivity (`3095.2 ms` first `/healthz` wake-up observed; cold boot from full sleep can take `10–25s`, matching `client.ts:124`). Meanwhile `ProductionConfig.STORAGE_BACKEND` defaults to `"local"`, so uploaded proof documents vanish on container hibernation/redeploy unless Supabase Storage/S3/OCI is configured.
  - **`OPS-007` (Medium — Worker Topology Drift & Sync Mail):** Live Supabase `worker_lease` owner (`srv-dao1pvg473hc73b4f8sg-hibernate-...`) proves the Render web service itself is running the embedded email worker (`ENABLE_EMBEDDED_EMAIL_WORKER` not set to `"false"` on the dashboard, because Render Blueprint `type: worker` requires a paid plan). While safe locally/multi-worker via `worker_lease` + file lock, embedded worker wakes/hibernates with the web dyno and `MAIL_DELIVERY_MODE="sync"` performs 15s-timeout Brevo calls inside web request threads.
  - **`OPS-008` (Medium — Missing `backend/static/`):** [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml) sets `rootDir: backend`, where `static/` does not exist (`serve_assets()` unavailable, `/` renders legacy Jinja `index.html`).

---

## 3. Supabase PostgreSQL Deployment Audit

- **Verified Healthy via Pooler (`aws-0-ap-southeast-1.pooler.supabase.com:6543`) & Direct (`port 5432`):**
  - **PostgreSQL `17.6`**, `alembic_version = e1f2a3b4c5d6`, `8 / 8` optimization indexes present, redundant duplicates removed, `worker_lease` table active.
  - **TLS Encryption:** Client-to-pooler verified on `TLSv1.3` (`TLS_AES_256_GCM_SHA384`, `256`-bit) with `sslmode=require`.
  - **Transaction Pooler Compatibility:** Verified `SELECT`, `INSERT`/rollback, `FOR UPDATE SKIP LOCKED`, concurrent `8`-thread access (`checkedout = 0`, `checkedin = 5` afterward), and live `acquire_distributed_lease` / `release_distributed_lease` over `:6543`.
  - **Connection Footprint Safety:** `max_connections = 60` (`shared_buffers = 224 MB`, `work_mem = 2184 kB`). Per-process pool (`pool_size=5, max_overflow=10, pool_recycle=300, pool_timeout=30`) yields `10–30` max connections across `2` Gunicorn web workers (+ up to `15` for dedicated worker = max `45`, well within PgBouncer pooler limits; steady state ~`10–15`).
- **Remaining Database Deployment Risks:**
  - Verify Render's dashboard `DATABASE_URL` env var is set to the `:6543` pooler URI (not direct `:5432`, which risks IPv6/connection exhaustion from external hosts).
  - Run future Alembic migrations exclusively over Direct `:5432` (never `:6543`).
  - Configure scheduled/worker cleanup of expired `api_token` (`100` rows for `67` users) and `otp_token` rows, and keep `REDIS_URL` absent from Render dashboard.
