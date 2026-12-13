# PermiTrack — Production Cutover Checklist (`audit/PRODUCTION_CUTOVER_CHECKLIST.md`)

**Branch Ready for Merge Approval:** `hardening/permitrack-audit-remediation` (latest fix commit `767a7cc`)  
**Approval Gate Required:** Owner must approve (1) Production PostgreSQL migration execution and (2) Render + Vercel production deployment separately.

---

## Gate 1 — Pre-Flight Supabase Checks (Read-Only, Direct `:5432`)

- [ ] Confirm Supabase automated backup / PITR point is current.
- [ ] Verify current revision equals `e1f2a3b4c5d6`:
  ```bash
  cd backend
  DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
    python -m flask --app app db current
  ```
- [ ] Verify zero plaintext or invalid `"user".password_hash` entries exist (required before `SEC-001` cutover):
  ```sql
  SELECT COUNT(*) FROM "user"
  WHERE password_hash IS NULL
     OR (password_hash NOT LIKE 'scrypt:%' AND password_hash NOT LIKE 'pbkdf2:%');
  ```
- [ ] Verify zero long idle transactions hold locks on `od` (`pg_stat_activity`).

---

## Gate 2 — Execute Production Schema Migration (`e1f2a3b4c5d6` -> `f1a2b3c4d5e6`, Direct `:5432` FIRST)

> **CRITICAL:** Execute schema migration **before** deploying backend code so `od.status` is `VARCHAR(30)` prior to any Event Coordinator review request.

- [ ] Run Alembic upgrade over Direct `:5432`:
  ```bash
  cd backend
  DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
    python -m flask --app app db upgrade
  ```
- [ ] Verify:
  - `SELECT version_num FROM alembic_version;` -> **`f1a2b3c4d5e6`**
  - `SELECT character_maximum_length FROM information_schema.columns WHERE table_name='od' AND column_name='status';` -> **`30`**

---

## Gate 3 — Render Production Configuration & Deployment (`singapore` Recommended)

- [ ] Provision/deploy both `permitrack-backend` (Web) and `permitrack-email-worker` (Worker) in Render **Singapore (`singapore`)** from approved `main` merge (`rootDir: backend`).
- [ ] Verify **Render Web & Worker Environment Variables:**
  - `APP_ENV=production`
  - `SECRET_KEY` = strong random secret (`>= 16` chars, non-default)
  - `DATABASE_URL=postgresql://postgres.wilbjxwwoituormvslxj:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require`
  - `CORS_ALLOWED_ORIGINS=https://permitackfrontend.vercel.app` (no `*` wildcard)
  - `AUTO_CREATE_TABLES=false`
  - `ENABLE_EMBEDDED_EMAIL_WORKER=false` (exactly `1` worker instance running `flask --app app run-email-worker`)
  - `MAIL_DELIVERY_MODE=queue` + `MAIL_BACKEND=brevo_api`, `BREVO_API_KEY`, `MAIL_DEFAULT_SENDER` *(declared on both `permitrack-backend` and `permitrack-email-worker` in `render.yaml`)*
  - `STORAGE_BACKEND=s3` / `supabase` / `oci` *(production startup via `Config.validate_runtime()` strictly rejects `local`)* + `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, and `STORAGE_ENDPOINT_URL` *(required for `oci`/`supabase`, optional for native AWS `s3`)*
  - Private bucket access only: Flask streams proof downloads through central authorization (`build_file_response` Option A), so public bucket access and cross-origin S3 bucket CORS are **not** required for proof downloads
  - Confirm `REDIS_URL` is **NOT** set.

---

## Gate 4 — Vercel Frontend Deployment

- [ ] Verify `VITE_API_BASE_URL=https://<render-singapore-service>.onrender.com/api/v1` (confirm `/api/v1`, **not** `/api/vi`).
- [ ] Deploy `frontend/` build to Vercel; confirm `GET /assets/*.js` returns `Cache-Control: public, max-age=31536000, immutable` and `/index.html` returns `no-store`.

---

## Gate 5 — Live Post-Cutover Verification

- [ ] `GET /healthz` returns `200 {"status":"ok"}` (`< 100 ms` from Singapore Render).
- [ ] Test login (`student`, `event_coordinator`, `mentor`, `faculty`, `hod`, `admin`), Event Coordinator OD approval (`EVENT_COORDINATOR_APPROVED`), protected proof upload & blob download, admin paginated lists & CSV report download, and email worker delivery cleanly.
- [ ] Retire legacy Oregon Render services only after 24h healthy cutover.
