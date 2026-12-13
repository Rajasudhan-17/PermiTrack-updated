# PermiTrack — Cloud Staging Provisioning, Deployment & Validation Report (`audit/CLOUD_STAGING_DEPLOYMENT_REPORT.md`)

**Report Date:** `2026-12-13`  
**Branch:** `hardening/permitrack-audit-remediation`  
**HEAD Commit:** `4931e0b` (`docs(audit): record staging migration, validation, performance, cutover, and rollback deliverables`) *(plus uncommitted verified remediations `STG-001`, `STG-002`, `STG-004` in working tree)*  
**Final Staging Acceptance Status:** **`BLOCKED — CLOUD STAGING INFRASTRUCTURE MISSING`**

---

## 1. Executive Summary

All offline Phase 0 and Phase 1 pre-deployment validations pass cleanly (`66` root pytest, `66` backend pytest, `npx tsc --noEmit`, `npm run lint`, `5/5` Vitest, `vite build`, verified source parity, and zero tracked secrets). However, **cloud staging provisioning and live deployment are `BLOCKED`** because no staging accounts, cloud CLIs, plugin sign-ins, or staging environment credentials are available in this workspace:

- **Connected Plugins (`list_plugin_accounts`):** None (`No installed plugins declare account sign-ins.`)
- **Cloud CLIs Installed:** `supabase=False`, `vercel=False`, `render=False`, `aws=False`, `oci=False` (`flask=True`)
- **Shell Staging Environment Variables:** None (`STAG*`, `RENDER*`, `VERCEL*`, `SUPA*`, `DATABASE*`, `BREVO*`, `STORAGE*`, `AWS*`, `OCI*`, `MAIL*`, `SECRET*`, `CORS*` all unset)
- **Workspace `.env` Files:**
  - `.env` (gitignored) points strictly to the **production** Supabase database host (`db.wilbjxwwoituormvslxj.supabase.co:5432`) and production Supabase storage endpoint (`wilbjxwwoituormvslxj.storage.supabase.co/storage/v1/s3`) and was **not** accessed or modified per strict production isolation rules.
  - `frontend/.env`, `frontend/.env.staging`, `frontend/.env.production` do **not** exist.
  - Only `backend/.env.example` and `frontend/.env.example` are tracked in Git.

Per strict safety rules, zero production resources were touched, no credentials or infrastructure were fabricated, and no changes were committed, pushed, merged, or tagged.

---

## 2. Cloud Staging Validation Matrix

| Category | Status | Evidence |
| :--- | :---: | :--- |
| **Git baseline** | **PASS** | Branch `hardening/permitrack-audit-remediation`, `HEAD` `4931e0b` (preserving `5f4518f`..`767a7cc`), working tree carries reviewed `STG-001`, `STG-002`, `STG-004`, and `audit/` updates cleanly (`git diff --check` exit `0`); identical SHA-256 parity across `config.py` <-> `backend/config.py` (`2812e475cabf8ddf`), `leave_app/services/uploads.py` <-> `backend/leave_app/services/uploads.py` (`f581cdbd8c7c264c`), and `tests/test_staging_blockers.py` <-> `backend/tests/test_staging_blockers.py` (`993fa4e4305f9fb4`); `66 passed` (root), `66 passed` (backend), `tsc`, `lint`, `5/5` Vitest, and `vite build` (`dist/assets/index-BZTW_vLc.js` `213.67 kB` / `62.39 kB` gzip) all passed. |
| **PostgreSQL staging** | **BLOCKED** | No separate Supabase staging project or staging `DATABASE_URL` exists (`supabase` CLI absent; local `.env` points to production `wilbjxwwoituormvslxj`, which was strictly avoided). |
| **Migration** | **BLOCKED** | Cannot execute `flask --app app db current` / `db upgrade` (`e1f2a3b4c5d6` -> `f1a2b3c4d5e6`) without a staging PostgreSQL `:5432` database. Offline inspection confirmed [f1a2b3c4d5e6_widen_od_status_varchar30.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py) targets `down_revision = "e1f2a3b4c5d6"`, alters `od.status` from `VARCHAR(20)` to `VARCHAR(30)`, and blocks unsafe `downgrade()` if any row exceeds 20 chars. |
| **Render backend** | **BLOCKED** | No Render CLI, plugin account, API key, or live staging URL exists. Offline inspection confirmed [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml) configures `permitrack-backend` (`region: singapore`, `rootDir: backend`, `healthCheckPath: /healthz`, Gunicorn `--workers 2 --threads 4 app:app`, `APP_ENV=production`, `AUTO_CREATE_TABLES=false`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`, `MAIL_DELIVERY_MODE=queue`, `MAIL_BACKEND=brevo_api`, `STORAGE_BACKEND=s3`, zero Redis, and `sync: false` secret declarations); [main.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L260-L263) `/healthz` executes `SELECT 1` and returns HTTP `200 {"status": "ok"}`. |
| **Email worker** | **BLOCKED** | No Render background worker is provisioned. Offline inspection confirmed [commands.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/commands.py#L18-L21) registers CLI command `run-email-worker` calling `run_email_worker_loop(..., once=False)`, and [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml#L46-L87) declares dedicated worker `permitrack-email-worker` with `flask --app app run-email-worker` in `singapore`. |
| **Brevo delivery** | **BLOCKED** | No staging Brevo API key, verified staging sender, or designated test recipients configured for live queue/retry/provider verification. Offline [config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L303-L312) runtime checks enforce `BREVO_API_KEY`, valid `MAIL_DEFAULT_SENDER`, and valid HTTP(S) `BREVO_API_URL`. |
| **Object storage** | **BLOCKED** | No private staging S3-compatible bucket or staging storage credentials provisioned. Offline [uploads.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/uploads.py#L184-L246) implements **Option A (Backend Streaming Proxy)** (`65536`-byte `_iter_storage_body` chunks via `stream_with_context`, `finally: body.close()`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`) and [config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L280-L295) rejects `local` storage in `production`. |
| **Vercel preview** | **BLOCKED** | No Vercel CLI, plugin account, or staging preview project/URL exists. Offline [vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json) defines `"outputDirectory": "dist"`, immutable `/assets/(.*)` cache headers, `no-store` on `/index.html`, and SPA fallback rewrite; all 35 built JS files under `frontend/dist` contain `0` `localhost:5000` or `wilbjxwwoituormvslxj` references. |
| **Authentication** | **BLOCKED** | Live cloud staging authentication, OTP rate limiting, and token revocation tests could not run without live staging services. Offline security regression suites passed inside the `66`-test pytest runs. |
| **Authorization** | **BLOCKED** | Live 6-role (`admin`, `hod`, `faculty`, `student`, `mentor`, `event_coordinator`) cloud staging checks could not run without live staging services. Offline authorization matrix tests passed inside the `66`-test pytest runs. |
| **Leave workflow** | **BLOCKED** | Live cloud staging leave submission/approval/notification E2E could not run without staging PostgreSQL/Render/Brevo. Offline leave tests passed inside the `66`-test pytest runs. |
| **OD workflow** | **BLOCKED** | Live cloud staging OD proof upload/download/`MENTOR_APPROVED`/`EVENT_COORDINATOR_APPROVED` E2E could not run without staging DB/Render/S3. Offline OD workflow and `test_stg_002_*` streaming tests passed inside the `66`-test pytest runs. |
| **Browser E2E** | **BLOCKED** | No Vercel staging preview URL or live staging backend exists for real browser console/network/E2E verification (`5/5` Vitest unit/smoke checks passed offline). |
| **Performance** | **BLOCKED** | Zero cloud staging latency, concurrency, pool, or queue throughput metrics collected; local metrics excluded per audit rules. |

---

## 3. Offline Staging Architecture & Pre-Deployment Findings

### Intended Cloud Staging Architecture (Not Yet Provisioned)
1. **Frontend (Vercel Preview):** React + TypeScript + Vite SPA built from `Root Directory = frontend` (`dist/`), configured with `VITE_API_BASE_URL=https://<staging-render-host>/api/v1`.
2. **Backend Web (Render `singapore`):** Python `3.12.3` (`rootDir: backend`) running `gunicorn -b 0.0.0.0:$PORT --workers 2 --threads 4 app:app`, health check `GET /healthz`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`, `AUTO_CREATE_TABLES=false`, `MAIL_DELIVERY_MODE=queue`, `STORAGE_BACKEND=s3`, zero Redis.
3. **Email Worker (Render `singapore`):** Single dedicated worker (`rootDir: backend`) running `flask --app app run-email-worker` consuming PostgreSQL `email_queue` via `worker_lease` + `FOR UPDATE SKIP LOCKED` and delivering via Brevo API.
4. **Database (Supabase Staging PostgreSQL):** Dedicated non-production project (`ap-southeast-1` recommended), PgBouncer Transaction Pooler `:6543` (`sslmode=require`) for runtime web/worker connections, Direct `:5432` for Alembic migrations (`e1f2a3b4c5d6` -> `f1a2b3c4d5e6`).
5. **Object Storage:** Private S3-compatible bucket accessed server-side only; Flask streams protected leave/OD proofs after authn/authz so credentials and `X-API-Token` never leave the backend boundary.

### Staging Service & Resource Inventory
- **Staging Frontend URL:** *Not provisioned*
- **Staging Backend URL:** *Not provisioned*
- **Staging Worker Service:** *Not provisioned*
- **Staging Database Project / Host:** *Not provisioned*
- **Staging Migration Revision (Before -> After):** *Not run (target file `e1f2a3b4c5d6` -> `f1a2b3c4d5e6` verified offline)*
- **Staging Object Storage Bucket:** *Not provisioned*

---

## 4. Pre-Deployment Verification Metrics (Offline Local Suite)

| Check | Command | Latest Observed Result |
| :--- | :--- | :--- |
| Root `pytest` | `python -m pytest -q` | **66 passed**, 14 warnings (`85.37s`, exit `0`) |
| Backend `pytest` | `cd backend && python -m pytest -q` | **66 passed**, 14 warnings (`64.89s`, exit `0`) |
| TypeScript | `cd frontend && npx tsc --noEmit` | Passed (exit `0`) |
| Frontend lint | `cd frontend && npm run lint` | Passed (exit `0`) |
| Frontend Vitest | `cd frontend && npm run test -- --run` | **5 passed** (`6.35s`, exit `0`) |
| Frontend build | `cd frontend && npm run build` | Built in `9.34s` (`dist/assets/index-BZTW_vLc.js` `213.67 kB` / `62.39 kB` gzip) |

*(Note: Source files, tests, and config files were not modified after these runs.)*

---

## 5. Remaining Defects & Configuration Notes Observed During Audit

1. **Staging CORS Origin Override Needed for `render.yaml` (`render.yaml` L20, L63):** `render.yaml` currently hardcodes `CORS_ALLOWED_ORIGINS: "https://permitackfrontend.vercel.app"` (the production Vercel origin). When deploying a staging Render instance using `render.yaml`, override `CORS_ALLOWED_ORIGINS` in the Render Staging environment to include the exact `https://<staging-preview>.vercel.app` origin; otherwise credentialed requests from Vercel Staging Preview will fail CORS.
2. **Production Reference Comment in `backend/.env.example` (`backend/.env.example` L11–L13):** Commented example `DATABASE_URL` lines reference `wilbjxwwoituormvslxj` with `${SUPABASE_DB_PASSWORD}` placeholder (no secret exposed). Do not copy these example comments when authoring staging `.env` / Render staging variables.
3. **Previously Recorded Non-Blocking Items:** `STG-003` (Vercel project must set Root Directory = `frontend`) and `STG-005` (non-blocking UI/admin polish items in [STAGING_VALIDATION_REPORT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/STAGING_VALIDATION_REPORT.md#L79-L83)).

---

## 6. Production Blockers (Must Complete Before Production Approval)

1. Provision dedicated **Supabase Staging PostgreSQL** (`ap-southeast-1`, separate from `wilbjxwwoituormvslxj`), seed synthetic 6-role staging data at baseline `e1f2a3b4c5d6`, and execute/verify `flask --app app db upgrade` to `f1a2b3c4d5e6` (`od.status` = `VARCHAR(30)`) plus safe `downgrade` test on a disposable snapshot.
2. Provision dedicated **Private Staging S3/Supabase Object Storage Bucket** (`STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT_URL`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`) and verify streamed PDF/JPG/PNG uploads/downloads, authz rejections, and disconnect handling.
3. Provision **Staging Render Web (`permitrack-backend-staging`) + Dedicated Worker (`permitrack-email-worker-staging`)** in `singapore` with staging `DATABASE_URL` (`:6543`), staging `SECRET_KEY`, staging `CORS_ALLOWED_ORIGINS`, staging Brevo API key + verified sender, and verify `/healthz` + queued email delivery/retries/lease behavior.
4. Provision **Vercel Staging Preview** (`Root Directory = frontend`, `VITE_API_BASE_URL=https://<staging-render-host>/api/v1`) and execute full 6-role browser E2E, security/IDOR, leave/OD workflow, and cloud latency/load benchmarks.

**Final Staging Acceptance Status:** **`BLOCKED — CLOUD STAGING INFRASTRUCTURE MISSING`**
