# PermiTrack — Complete Cloud Staging Validation & Readiness Report (`audit/STAGING_VALIDATION_REPORT.md`)

---

## 1. Executive Summary

- **Branch:** `hardening/permitrack-audit-remediation`
- **Actual HEAD Commit:** `4931e0b` (`docs(audit): record staging migration, validation, performance, cutover, and rollback deliverables`; code HEAD `767a7cc`)
- **Validation Date:** `2026-12-13`
- **Frontend Staging URL:** *Not available — no Vercel staging preview project or CLI credentials present locally*
- **Backend Staging URL:** *Not available — no Render staging web/worker service or CLI credentials present locally*
- **Staging Database Identity:** *Not available — local `.env` points to the production Supabase host (`wilbjxwwoituormvslxj`) and no `backend/.env`, `frontend/.env`, or `STAGING_*` database credentials exist; production DB access was strictly avoided*
- **Overall Result:** **`BLOCKED — STAGING CREDENTIALS OR INFRASTRUCTURE MISSING`**

Offline code, configuration, parity, TypeScript, Vitest, Vite bundle, and SQLite backend/root suites pass cleanly (`62/62` backend pytest, `62/62` root mirror pytest, `5/5` Vitest, clean `tsc --noEmit` & Vite build), but **cloud staging infrastructure and credentials do not exist in this environment** and static/deployment inspection identified **5 concrete staging/production readiness defects** (`STG-001`..`STG-005`) requiring configuration fixes and real cloud verification before production migration review.

---

## 2. Test Summary

| Category | Status | Evidence |
| :--- | :---: | :--- |
| **Git/source baseline** | **PASS** | Branch `hardening/permitrack-audit-remediation`, HEAD `4931e0b` (preserving `5f4518f`..`767a7cc`), clean tree before creating this report; `0` diffs across mirrored `backend/leave_app` <-> `leave_app`, `backend/tests` <-> `tests`, `backend/migrations/versions` <-> `migrations/versions`, `frontend/src` <-> `src`, `config.py`, `requirements.txt`, `app.py`, `migrations/env.py`. |
| **Backend tests** | **PASS** *(scoped)* | `cd backend && python -m pytest -q`: **`62 passed`**, 14 warnings (`61.81s`). Root mirror `python -m pytest tests -q`: **`62 passed`**, 14 warnings (`62.24s`). *(Note: bare root `python -m pytest -q` without `tests` fails collection `exit 2` due to dual-tree filename collision — see `STG-004`.)* |
| **Frontend tests** | **PASS** | Executed inside `frontend/`: `npx tsc --noEmit` exit `0`, `npm run lint` exit `0`, `npm run test -- --run` **`5 passed`** (`5.76s`), `npm run build` **`4.78s`** (`dist/assets/index-BZTW_vLc.js` `213.67 kB` / `62.39 kB` gzip). Zero `localhost` URLs in built bundle (`client.ts:3` uses `VITE_API_BASE_URL` or `'/api/v1'`). |
| **Database migration** | **BLOCKED** | Dedicated staging PostgreSQL host/credentials unavailable (only production `.env` present, which was not accessed). Offline chain `e1f2a3b4c5d6` -> `f1a2b3c4d5e6_widen_od_status_varchar30.py` passes offline SQLite/Alembic checks (`test_db_001_od_status_column_and_offline_migration_sql`). |
| **Authentication** | **BLOCKED** *(Cloud)* / **PASS** *(Offline)* | No Render staging deployment/accounts to run live cloud tests; offline `pytest` passes (`test_security_auth.py`, `test_staging_findings.py::test_api_change_password_revokes_all_active_api_tokens`, OTP `429` rate limit, legacy token rejection). |
| **Authorization** | **BLOCKED** *(Cloud)* / **PASS** *(Offline)* | Live 6-role cloud staging checks not run; offline `pytest` passes cross-role/cross-cohort IDOR matrix (`test_authorization_matrix.py`). |
| **Leave workflow** | **BLOCKED** *(Cloud)* / **PASS** *(Offline)* | Live cloud DB workflow not run; offline `pytest` passes 4-stage leave transitions, `MENTOR_APPROVED` overlap + conflict snapshot, notifications unread timestamps, and balance/audit logic. |
| **OD workflow** | **BLOCKED** *(Cloud)* / **PASS** *(Offline)* | Live cloud PG workflow not run; offline `pytest` passes 4-stage OD reviews (`POST /api/v1/ods/<id>/review`), `EVENT_COORDINATOR_APPROVED`, and attendance sync (`test_od_workflow_api.py`). |
| **Object storage** | **BLOCKED** *(No Bucket)* + **DEFECT (`STG-002`)** | No staging S3 bucket/credentials exist locally. Static audit revealed cross-origin `302` presigned redirect conflict with browser `fetchProtectedBlob()` (`Origin: null`) and `validate_runtime` allowing `STORAGE_BACKEND=local` in production. |
| **Email worker** | **BLOCKED** *(No Staging Worker/Brevo)* + **PASS** *(Offline)* | No live staging Render worker or Brevo staging key/sender available. Offline `pytest` passes `worker_lease`, `run-email-worker` CLI signature, `recover_orphaned_sending_emails()`, retry caps, and `FOR UPDATE SKIP LOCKED` query paths. |
| **Frontend E2E** | **BLOCKED** | Zero real browser validation executed because no Vercel staging preview or live staging backend URL exists. Vitest jsdom unit/smoke tests passed `5/5`. |
| **Performance** | **BLOCKED** | Zero cloud performance metrics collected (no Render/Vercel/Supabase staging targets exist; local loopback timings excluded per audit rules). |
| **Deployment configuration** | **FAIL** *(Gaps Identified)* | See [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py), and [frontend/vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json) defects `STG-001`, `STG-002`, `STG-003`, and `STG-005` below. |

---

## 3. Defects & Configuration Findings

### `STG-001` (High — Blocks Production): `render.yaml` Misconfigured for Queue Mode, Health Check, Region & S3/Brevo Vars
- **File / Component:** [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml#L1-L46)
- **Reproduction Steps:** Inspect `render.yaml` lines 1–46 against production/staging architecture (`Brevo API + MAIL_DELIVERY_MODE=queue + STORAGE_BACKEND=s3 + /healthz`).
- **Actual Result:**
  - `MAIL_DELIVERY_MODE` is hardcoded to `"sync"` (`lines 24, 46`) on both web and worker services instead of `"queue"`.
  - No `healthCheckPath: /healthz` is declared on `permitrack-backend` (default `/` renders Jinja HTML rather than `/healthz` DB check).
  - No `region` (e.g. `singapore`) is specified.
  - `MAIL_BACKEND`, `BREVO_API_KEY`, `MAIL_DEFAULT_SENDER`, `STORAGE_BACKEND`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT_URL`, `STORAGE_ACCESS_KEY_ID`, and `STORAGE_SECRET_ACCESS_KEY` are missing from `render.yaml` `envVars` declarations.
- **Expected Result:** Blueprint declares `MAIL_DELIVERY_MODE=queue`, `MAIL_BACKEND=brevo_api`, `STORAGE_BACKEND=s3` (plus non-secret bucket/region vars and `sync: false` placeholders for secrets), `healthCheckPath: /healthz`, and `region: singapore`.
- **Recommended Fix:** Update `render.yaml` before using Render Blueprint sync, and verify all required secrets in Render dashboard.
- **Blocks Production:** **Yes** (unless configured manually per-service in Render Dashboard).

### `STG-002` (High — Blocks Production): Object Storage Presigned `302` Redirect CORS Trap (`Origin: null`) & Permissive `local` Storage Validation
- **File / Component:** [uploads.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/uploads.py#L184-L193) (`build_file_response`), [client.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/api/client.ts#L121-L142) (`fetchProtectedBlob`), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L276-L284) (`BaseConfig.validate_runtime`)
- **Reproduction Steps:** Enable `STORAGE_BACKEND=s3`, upload an OD/Leave proof, then click "View Proof" in React SPA (`openProtectedFile` -> `fetchProtectedBlob` sending `X-API-Token` across Vercel -> Render -> S3).
- **Actual Result:**
  1. `build_file_response` returns `redirect(presigned_url)` (`302 Found`). Because `fetchProtectedBlob()` sends custom headers (`X-API-Token`), following a cross-origin redirect from Render to S3 causes browsers (per Fetch spec) to send `Origin: null` on the redirected request, failing strict single-origin bucket CORS (`AllowedOrigins: ["https://<vercel-host>"]`).
  2. `validate_runtime()` (`config.py:276`) still accepts `STORAGE_BACKEND="local"` in `production`, and does NOT verify `STORAGE_ACCESS_KEY_ID`/`STORAGE_SECRET_ACCESS_KEY` when `STORAGE_BACKEND == "s3"` (`L280-284` checks `"oci"` only!).
- **Expected Result:** Proof downloads work reliably without exposing credentials or breaking browser CORS (either Flask streams object bytes via `boto3.get_object` with `Cache-Control: private` / `X-Content-Type-Options: nosniff` or returns a short-lived presigned URL cleanly fetched without custom auth headers / `Origin: null` traps), and production boot rejects `"local"` storage or missing S3 keys.
- **Recommended Fix:** Stream object-storage bytes through `build_file_response` (keeping authentication/authorization cleanly in Flask without exposing signed bucket URLs or `Origin: null` CORS failures) OR test live S3 CORS `AllowedOrigins` carefully in cloud staging; tighten `validate_runtime()` for `s3`/`supabase` credentials.
- **Blocks Production:** **Yes** (proof uploads/previews fail across Render ephemeral restarts or cross-origin S3 fetches).

### `STG-003` (Medium — Manual Risk): `frontend/vercel.json` Requires Exact `frontend` Root Directory & `.env.example` Missing Storage Endpoint Keys
- **File / Component:** [frontend/vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json), [backend/.env.example](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/.env.example#L32-L43)
- **Reproduction Steps:** Check `Test-Path vercel.json` at repo root (`False`) and inspect `backend/.env.example`.
- **Actual Result:** Only `frontend/vercel.json` exists; if a staging Vercel project omits **Root Directory = `frontend`**, SPA fallback rewrites (`/(.*) -> /index.html`) and immutable `/assets/*` headers are ignored. Additionally, `backend/.env.example` documents `AWS_S3_BUCKET`/`AWS_REGION` while `uploads.py` also relies on `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT_URL`, and `MAIL_DELIVERY_MODE=queue`.
- **Expected Result:** Clear Vercel Root Directory setup (`frontend`) and aligned `.env.example` keys matching [config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L125-L166).
- **Recommended Fix:** Set Vercel Staging Project Root Directory to `frontend`; optionally add `MAIL_DELIVERY_MODE=queue` and `STORAGE_*` commented templates to `backend/.env.example`.
- **Blocks Production:** **No** *(if Vercel Root Directory is properly configured to `frontend`, which matches current production checklist).*

### `STG-004` (Low — Test Ergonomics): Bare `python -m pytest` at Repo Root Fails Collection Across Mirrored Directories
- **File / Component:** Repo root vs [backend/tests](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/tests) + [tests](file:///c:/Users/LEN/Desktop/leave_flask_app/tests)
- **Reproduction Steps:** Run `python -m pytest -q` at repository root without specifying `tests`.
- **Actual Result:** Pytest collects both `backend/tests/test_api.py` and `tests/test_api.py`, aborting with `exit code 2` (`import file mismatch`). Passing `python -m pytest tests -q` (as configured in [.github/workflows/ci.yml](file:///c:/Users/LEN/Desktop/leave_flask_app/.github/workflows/ci.yml#L23)) passes cleanly (`62 passed`).
- **Expected Result:** Root test runs shouldn't collide across `backend/` and root mirrors.
- **Recommended Fix:** Keep running `python -m pytest tests -q` at root and `cd backend && python -m pytest -q`, or add `norecursedirs = backend frontend node_modules` cleanly at root `pytest.ini`/`pyproject.toml`.
- **Blocks Production:** **No.**

### `STG-005` (Low — Deferred UI/API Hygiene): Minor Non-Blocking Items Previously Noted
- **Files / Components:** [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx) vs [Navbar.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/Navbar.tsx#L218), [FacultyDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/FacultyDashboard.tsx#L172), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L176-L177,L1113,L1980-L2029)
- **Actual Result:** `Navbar.tsx:218` hides `/attendance` link for `hod` (URL itself is allowed), `FacultyDashboard.tsx:172` displays literal `$\ge$`, `api_upload_od_proof` assigns unmapped `od.proof_uploaded_on`, and `api_admin_review_leave`/`od` bypass attendance sync/audit/email.
- **Recommended Fix:** Batch cleanup cleanly in a future UI/admin maintenance commit.
- **Blocks Production:** **No.**

---

## 4. Performance Measurements

**Cloud staging measurements:** *Not collected — no Render staging web/worker service, no Vercel staging preview, no Supabase staging project, and no staging S3 bucket exist in this environment.*  
*(Note: Earlier isolated loopback PG18 benchmarks exist in [STAGING_PERFORMANCE_RESULTS.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/STAGING_PERFORMANCE_RESULTS.md) for development reference only and are explicitly excluded as cloud performance evidence.)*

---

## 5. Production Blockers

1. **Missing Real Cloud Staging Verification:** Cloud Render backend/worker, Vercel preview SPA, staging Supabase PostgreSQL migration (`e1f2a3b4c5d6` -> `f1a2b3c4d5e6`), real S3 bucket upload/download, real Brevo API queue delivery, and real browser E2E testing have not yet been executed against actual cloud infrastructure.
2. **Object Storage Presigned Redirect vs Browser Fetch CORS (`STG-002`):** `build_file_response` HTTP `302` redirect combined with `fetchProtectedBlob()` custom `X-API-Token` header risks `Origin: null` CORS failures on real S3/Supabase buckets and `validate_runtime` still allows `STORAGE_BACKEND=local` + omits `s3` key checks.
3. **Deployment Manifest Gaps (`STG-001`):** `render.yaml` still sets `MAIL_DELIVERY_MODE=sync` and omits `/healthz` healthCheckPath, Singapore `region`, `MAIL_BACKEND=brevo_api`, and `STORAGE_*` variables.

---

## 6. Production Cutover Recommendation

### **`BLOCKED — STAGING CREDENTIALS OR INFRASTRUCTURE MISSING`**

**Prerequisites to unblock Cloud Staging Validation (then re-evaluate for Production Migration Review):**
1. Provision a dedicated **Staging Supabase PostgreSQL** project (cloned schema at `e1f2a3b4c5d6`), separate from `wilbjxwwoituormvslxj`.
2. Provision dedicated **Staging S3/Supabase Object Storage bucket** + credentials + CORS configuration (or update `build_file_response` to stream objects cleanly).
3. Provision **Staging Render Web + `run-email-worker` Background Worker** (Singapore region, `APP_ENV=production`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`, `MAIL_DELIVERY_MODE=queue`, `MAIL_BACKEND=brevo_api` + staging Brevo key/verified sender).
4. Provision **Vercel Staging Preview** (`Root Directory: frontend`, `VITE_API_BASE_URL=https://<staging-render-host>/api/v1`) and execute Phase 3–10 live staging tests in a real browser.

---

## 7. Staging Blocker Remediation — STG-001 / STG-002 / STG-004

All three targeted implementation blockers identified in Sections 2–3 above (`STG-001`, `STG-002`, `STG-004`) have now been resolved cleanly in the working tree (uncommitted, preserving `HEAD` `4931e0b` per instructions) with mirrored source parity and full offline regression tests.

### 7.1 `STG-001` — Render Blueprint Configuration
- **Original Finding:** `render.yaml` set `MAIL_DELIVERY_MODE: "sync"` instead of `"queue"`, omitted `healthCheckPath: /healthz`, omitted Singapore `region`, and lacked `MAIL_BACKEND`, `BREVO_API_KEY`, `MAIL_DEFAULT_SENDER`, `STORAGE_BACKEND`, and `STORAGE_*` variable declarations on `permitrack-backend` and `permitrack-email-worker`.
- **Root Cause:** Early `render.yaml` focused only on basic PostgreSQL + Gunicorn + worker commands before Brevo API, Singapore co-location, and object-storage startup requirements were standardized.
- **Files Modified:** [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml), mirrored summary in [PRODUCTION_CUTOVER_CHECKLIST.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PRODUCTION_CUTOVER_CHECKLIST.md).
- **Chosen Implementation:** Updated both `permitrack-backend` (`type: web`) and `permitrack-email-worker` (`type: worker`, `startCommand: flask --app app run-email-worker`) in `render.yaml` to set `region: singapore`, `healthCheckPath: /healthz` on the web service, `MAIL_DELIVERY_MODE=queue`, `MAIL_BACKEND=brevo_api`, `STORAGE_BACKEND=s3`, `AUTO_CREATE_TABLES=false`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`, explicit `CORS_ALLOWED_ORIGINS="https://permitackfrontend.vercel.app"`, and `sync: false` secret placeholders for `DATABASE_URL`, `BREVO_API_KEY`, `MAIL_DEFAULT_SENDER`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT_URL`, `STORAGE_ACCESS_KEY_ID`, and `STORAGE_SECRET_ACCESS_KEY` (zero Redis vars, zero hardcoded secrets).
- **Security Considerations:** Secret values remain managed exclusively via Render dashboard `sync: false` / `generateValue: true`; both web and worker share identical non-wildcard CORS and storage declarations because `flask --app app run-email-worker` invokes `create_app()` under `APP_ENV=production`.
- **Regression Tests:** `test_stg_001_render_blueprint_configuration_and_cli_worker` in `backend/tests/test_staging_blockers.py` & `tests/test_staging_blockers.py` (parses `render.yaml` via `yaml.safe_load`, validates web & worker config, `/healthz`, `queue`, `brevo_api`, `s3`, `run-email-worker` CLI registration, zero hardcoded secrets, zero Redis).
- **Actual Test Results:** Passed cleanly in both backend (`66 passed`, `67.94s`) and root (`66 passed`, `64.92s`) suites.
- **Remaining Manual Configuration:** Set actual staging/production secret values in Render Dashboard before Blueprint sync/deploy and supply dedicated cloud staging environment URLs.

### 7.2 `STG-002` — Object Storage Protected Downloads & Production Runtime Validation
- **Original Finding:** `build_file_response()` issued an HTTP `302` redirect to presigned S3 URLs while `fetchProtectedBlob()` transmitted `X-API-Token`, causing browser cross-origin redirects (`Origin: null`) that fail strict S3 bucket CORS; meanwhile `BaseConfig.validate_runtime()` allowed `STORAGE_BACKEND=local` in production and omitted `s3`/`supabase` key checks.
- **Root Cause:** Download path leaked an external signed redirect instead of proxying/streaming private objects behind backend authorization, and runtime validation only checked OCI credentials.
- **Files Modified:** [backend/leave_app/services/uploads.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/uploads.py) (mirrored to `leave_app/services/uploads.py`), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py) (mirrored to `config.py`), [PRODUCTION_CUTOVER_CHECKLIST.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PRODUCTION_CUTOVER_CHECKLIST.md).
- **Chosen Implementation:**
  1. **Option A — Backend Streaming Proxy (`uploads.py`):** Replaced the `302` presigned redirect in `build_file_response()` with chunked streaming via `client.get_object(...)` and `_iter_storage_body(body, chunk_size=65536)` wrapped in `stream_with_context(...)` (`try ... finally: body.close()`). Sets validated `mimetype`, safe `Content-Disposition` (`inline` for safe image/PDF previews, `attachment` otherwise), `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, and `Content-Length`.
  2. **Strict Production Storage Validation (`config.py`):** Added `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` fallback resolution alongside `STORAGE_*` in `refresh_runtime_config_values`, rejected `STORAGE_BACKEND=local` (and unknown backends) in `BaseConfig.validate_runtime()` when `ENV_NAME == "production"`, and enforced `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` (plus `STORAGE_ENDPOINT_URL` for `oci`/`supabase`) without logging credential values. Preserved `STORAGE_BACKEND=local` cleanly in `development` and `testing`.
- **Security Considerations:** API bearer tokens stay strictly between browser and PermiTrack backend; storage buckets remain 100% private without requiring bucket CORS or exposing presigned URLs to clients; existing resource-level authorization (`can_view_leave_proof`, `can_view_od_proof`) executes prior to any S3 `get_object` call; chunks (`64 KiB`) avoid full-file memory buffering and always close the S3 stream handle.
- **Regression Tests:** `test_stg_002_streaming_protected_proof_download_and_authz` (multi-chunk `>140 KB` PDF upload + `403` cross-student rejection before `get_object` + `200` direct stream, headers, `Location` absence, `iter_chunks >= 3`, `closed == True`) and `test_stg_002_production_storage_runtime_validation` (8 cases: prod+local fail, prod+S3/Supabase pass, missing bucket/access-key/secret-key/region/endpoint fail without secret leakage, dev+local passes).
- **Actual Test Results:** Passed cleanly in both backend (`66 passed`) and root (`66 passed`) suites.
- **Remaining Manual Configuration:** Provision dedicated cloud staging/production private S3/Supabase bucket credentials in Render environment variables and run live cloud proof upload/download verification once cloud staging exists.

### 7.3 `STG-004` — Canonical Root Pytest Discovery Strategy
- **Original Finding:** Running `python -m pytest -q` at repo root exited with `2` (`import file mismatch`) by recursively collecting both `backend/tests/` and `tests/`.
- **Root Cause:** Repository maintains intentional mirrored test trees (`backend/tests/` and root `tests/`) without a root `pytest.ini` scoping `testpaths`.
- **Files Modified / Added:** [pytest.ini](file:///c:/Users/LEN/Desktop/leave_flask_app/pytest.ini), [backend/pytest.ini](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/pytest.ini).
- **Chosen Implementation:** Added `pytest.ini` at repository root (`testpaths = tests`, `norecursedirs = backend frontend node_modules .git .tmp venv uploads`) and inside `backend/` (`testpaths = tests`, `norecursedirs = .git .tmp __pycache__ uploads`). Root pytest cleanly runs only canonical root `tests/`, while `cd backend && pytest` cleanly runs `backend/tests/`, preserving full independence and zero deleted/renamed tests.
- **Regression Tests:** `test_stg_004_pytest_discovery_root_and_backend_no_collision` asserts both root and `backend/` `pytest --collect-only -q` exit `0` with no import mismatch.
- **Actual Test Results:** Bare root `python -m pytest -q` now passes (`66 passed, 14 warnings in 64.92s`), and `cd backend && python -m pytest -q` passes (`66 passed, 14 warnings in 67.94s`).
- **Remaining Manual Configuration:** None.

