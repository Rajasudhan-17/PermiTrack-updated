# PermiTrack — Staging Validation Results (`audit/STAGING_VALIDATION_RESULTS.md`)

**Branch Verified:** `hardening/permitrack-audit-remediation` (`767a7cc`)  
**Environment Scope:**
- **Executed Live Locally:** Isolated temporary PostgreSQL 18 (`127.0.0.1:55442`), multi-threaded Werkzeug WSGI server booted with `APP_ENV=production` (exercising real `Config.validate_runtime(app)`), local HTTP mock S3 server (real `boto3` S3 SigV4 `PUT`/`HEAD`/`generate_presigned_url` `302` redirect + `Access-Control-Allow-Origin` verification), and local HTTP mock Brevo API endpoint + `run_email_worker_loop(once=True)`.
- **Not Available Locally (External Cloud Staging):** Hosted Render staging web/worker instances, hosted Vercel preview frontend deploy, real AWS S3 / Supabase Object Storage bucket, and live external Brevo/SMTP delivery. Those remain pre-cutover cloud checks in [PRODUCTION_CUTOVER_CHECKLIST.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PRODUCTION_CUTOVER_CHECKLIST.md).

---

## 1. Automated Mirrored Test Suites (`767a7cc`)

| Suite | Scope & Assertions | Observed Result |
| :--- | :--- | :--- |
| Backend `pytest` (`cd backend && python -m pytest tests -v`) | `14` modules (`62` tests: Auth, Authz matrix, OD 4-stage workflow, Pagination/CSV, SQL optimizations/leases/Alembic, Reliability/parity, Risk, Role switching, Staging Part A findings) | **`62 passed`**, 14 warnings (`179.61s`, exit `0`) |
| Root Mirror `pytest` (`python -m pytest tests -v`) | Full mirrored Flask suite + strict `backend/` <-> root & `frontend/src/` <-> `src/` byte-for-byte parity test | **`62 passed`**, 14 warnings (`144.83s`, exit `0`) |
| TypeScript (`npm run lint` / `tsc --noEmit`) | Complete React TypeScript static check | **Passed** (exit `0`) |
| Vitest + React Testing Library (`npm test`) | `5` tests (`NotificationsContext` deduplication, `StudentsListPage` single detail call + pagination, `ErrorBoundary`, `LoginPage` error handling, `App` Event Coordinator `/` routing) | **`5 passed`** (`9.68s`, exit `0`) |
| Production Frontend Bundle (`npm run build`) | `tsc && vite build --outDir dist` (`React.lazy` chunks + Vite assets) | **Passed** (`5.33s`, `index-BZTW_vLc.js` `213.67 kB` / `62.39 kB` gzip) |

---

## 2. Isolated HTTP + PG18 6-Role End-to-End Matrix (Passed)

All workflows below executed over real HTTP (`urllib` -> Werkzeug WSGI -> PostgreSQL 18 `55442` -> `boto3` mock S3 / mock Brevo):

1. **Runtime & Environment Validation (`PART B`):** Booted under `APP_ENV=production` cleanly with `REDIS_URL` absent, strong `SECRET_KEY`, explicit `CORS_ALLOWED_ORIGINS=https://staging-permitrack.example`, `AUTO_CREATE_TABLES=false`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`, `MAIL_DELIVERY_MODE=queue`, `MAIL_BACKEND=brevo_api`, `STORAGE_BACKEND=s3`, and `SQLALCHEMY_ENGINE_OPTIONS` (`pool_pre_ping=True`, `pool_size=5`, `max_overflow=10`).
2. **CORS & Auth (`Student`, `Faculty`, `Mentor`, `HOD`, `Event Coordinator`, `Admin`):**
   - Verified login for all 6 roles across username, email, and register_number (`200`).
   - Verified `Origin: https://staging-permitrack.example` receives matching `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true`, while `Origin: https://evil.example` receives no ACAO header.
   - Verified `POST /api/v1/auth/logout` revokes active `APIToken` (`401` afterward).
   - Verified `POST /api/v1/auth/change-password` immediately revokes all active tokens across devices (`401` on both `t1` and `t2`; fresh login with new password `200`).
   - Verified `POST /api/v1/auth/forgot-password` returns generic `200` without `"email"`, and 6th wrong OTP attempt on `/api/v1/auth/verify-otp` locks with `429`.
3. **Cohort, Attendance & Proof Access Boundaries:**
   - Out-of-cohort `/students/<id>/detail` denied (`403`) for Faculty; cross-department denied (`403`) for HOD; unassigned Faculty receives `[]` on `/students`.
   - Cross-class and cross-department `/attendance/sheet` denied (`403`) for Faculty/HOD; student denied (`403`).
4. **Leave & OD 4-Stage Workflows + S3 Proof + Notifications:**
   - Leave submission -> Mentor approve -> `MENTOR_APPROVED` duplicate overlap attempt rejected (`400`) -> Faculty approve -> HOD final `APPROVED`.
   - OD submission (`event_coordinator_id` set) + PDF proof uploaded via `boto3` S3 `PUT` -> unassigned student `403`, wrong Coordinator `ec2` `403`, assigned `ec1` receives `302` presigned redirect -> S3 `200` returning exact PDF bytes + CORS `Access-Control-Allow-Origin` header -> Event Coordinator review persists `EVENT_COORDINATOR_APPROVED` (`26` chars in PG18) -> Mentor -> Faculty -> HOD -> `APPROVED`.
   - Student notifications reflect post-`mark_read` reviewed Leave & OD items as `unread: True`.
5. **Admin, Pagination, Staff Deletion & Email Recovery:**
   - Filtered pagination `?page=1&per_page=10&search=000` returns `10` items + `X-Total-Count`.
   - Admin report CSV (`/api/v1/admin/reports?format=csv`) returns `200` `text/csv`.
   - Admin creates two students with blank `register_number: ""` (`201`, stored `NULL`).
   - Deleting Faculty `fac1` succeeds (`200`) while preserving student `AttendanceRecord` history (`>= 5` rows).
   - `run_email_worker_loop(once=True)` recovers an expired-lease orphaned `SENDING` row and delivers queued mail via mock Brevo HTTP `201`.
