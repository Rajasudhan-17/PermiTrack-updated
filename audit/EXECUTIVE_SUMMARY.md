# EXECUTIVE SUMMARY — PermiTrack Architecture, Performance & Production Audit

**Audit Date:** 2026-12-13  
**Repository Commit Audited:** `5f4518f` (`main`)  
**Live Deployment Audited:** React/Vercel (`https://permitackfrontend.vercel.app`), Flask/Render (`https://permitrack-backend-zqyz.onrender.com`), Supabase PostgreSQL (`17.6`, project `wilbjxwwoituormvslxj`, Alembic `e1f2a3b4c5d6`)  
**Audit Scope:** Read-only code audit, local test/typecheck verification, temporary PostgreSQL 18 (`500`-student) benchmark, and read-only live Render + Supabase diagnostics. Zero source code or production data was modified.

---

## 1. Overall Health & Production-Readiness Assessment

PermiTrack has a **solid SQL-optimized REST core and reliable PostgreSQL persistence/lease foundation**, **but it is NOT yet ready for unattended multi-role production use** until **Critical security vulnerabilities, a broken Event Coordinator OD schema constraint, a missing non-admin OD review REST route, and multi-tree deployment drift** are resolved.

| Dimension | Score (/100) | Rationale |
| :--- | :---: | :--- |
| **Frontend Architecture** | **62** | Clean Tailwind/UI component library and typed API layer (`tsc --noEmit` passes cleanly), but uses manual `pushState` routing without `React.lazy`, no global auth/data context, duplicate mounted trees (`src/` vs `frontend/src/`, diverging at `MobileDrawer.tsx:107`), no `ErrorBoundary`, and dead modules (`AttendancePage.tsx`, `AppLayout.tsx`, `Skeleton.tsx`). |
| **Frontend Performance** | **54** | Zero code splitting (`363,896 B` single JS bundle), `0` uses of `useMemo`/`useCallback`/`React.memo`, double `<NotificationMenu>` mount in `Navbar.tsx`, double `getStudentDetail` call in `StudentsListPage.tsx`, post-submit 5-request reload before unmount in `StudentDashboard.tsx`, full 7-endpoint reload after every admin mutation in `AdminPage.tsx`, unpaginated tables, and Vercel `Cache-Control: max-age=0, must-revalidate` on hashed JS assets. |
| **Backend Architecture** | **68** | Clear separation of `blueprints/`, `services/`, `models.py`, and `worker_lease` coordination; however, dual REST + legacy SSR stacks have diverged significantly (`api.py` lacks `/ods/<id>/review`, `api_create_od` omits `event_coordinator_id`, `api_admin_create_user` skips SSR validations), `backend/static` is missing on Render (`serve_spa()` fails over to Jinja `index.html`), and `BaseConfig.validate_runtime()` is never called. |
| **Backend Performance** | **76** | Core `/api/v1/*` endpoints were heavily optimized (`2–6` SQL queries per request: grouped counts, conditional aggregates, `joinedload` eager loading, sargable date ranges, and `pg18` SQL execution `< 21 ms` even at `500` students). Remaining hotspots are CPU `scrypt` login (`229.55 ms` `py_p50`), synchronous `MAIL_DELIVERY_MODE=sync` HTTP I/O on user requests, SSR N+1 queries in `leaves.py`/`ods.py`/`admin.py`, and unpaginated admin/student JSON payloads (`155–176 KB` at 500–1k rows). |
| **Database Design** | **78** | Clean normalized relational schema (`12` tables incl. `worker_lease`), strict foreign keys, unique/check constraints, optimistic concurrency (`version_id`), and `SELECT ... FOR UPDATE` / `SKIP LOCKED`. Critical flaw: `OD.status` is `VARCHAR(20)` while `EVENT_COORDINATOR_APPROVED` is `26` characters (PostgreSQL truncation crash). Legacy `api_token` and `email_queue` lack TTL pruning (`100` accumulated `api_token` rows on live DB). |
| **Database Performance** | **88** | Live Supabase (`PostgreSQL 17.6`) is cleanly synced at `e1f2a3b4c5d6` with all `8` optimization indexes (`ix_user_lower_*`, `ix_user_mentor_id`, `ix_leave_status_start_end`, `ix_od_*`, `ix_attendance_student_status`) verified via `pg_indexes`, redundant duplicate indexes removed, `db_p50 <= 20.6 ms` locally on 500 students, and Transaction Pooler (`port 6543`) pooling verified (`pool_size=5`, `max_overflow=10`, `pool_recycle=300`). |
| **Security** | **38** | Strong magic-byte upload sniffing, parameterized SQLAlchemy queries, HSTS, and token SHA-256 storage in `APIToken` are undermined by **Critical** flaws: plaintext/hash-equals `User.check_password` (`models.py:158`), legacy `User.api_token` hash-as-bearer fallback (`api.py:67`), unauthenticated/unrestricted OD proof download IDOR (`api.py:970`), institution-wide student PII IDOR (`api.py:577`), unauthenticated unmasked email disclosure & missing OTP brute-force limit on `/api/v1/auth/verify-otp`, CSRF-exempt cookie auth fallback on `/api/*`, wildcard credentialed CORS (`*`), hardcoded `SECRET_KEY` fallback, and traceback disclosure in `api/index.py`. |
| **Reliability** | **64** | `worker_lease` distributed locking and `FOR UPDATE SKIP LOCKED` prevent duplicate email worker execution cleanly without Redis (`verified live`). Gaps: orphaned `SENDING` rows in `EmailQueue` never recover after mid-send worker crash, `run_scheduled_daily_summary` is unscheduled and queries `PENDING` for Faculty instead of `MENTOR_APPROVED`, silent local `.txt` email fallback when unconfigured, ephemeral local file uploads on Render, and missing global `/api/v1` JSON error handlers. |
| **Deployment Quality** | **66** | Clean `render.yaml` Blueprint (`web` + `worker`, `AUTO_CREATE_TABLES=false`) and Supabase Transaction Pooler (`:6543`) support with `sslmode=require`. Weaknesses: cross-region latency (~`689 ms` extra DB hop observed on live Render `/healthz` `p50=976.7 ms` vs `/` `287.6 ms`), Vercel `Cache-Control: max-age=0` on hashed bundles, Vercel `VITE_API_BASE_URL` `/api/vi` typo, duplicate root vs `backend/`/`frontend/` trees requiring manual sync, and live Render free tier still running embedded worker with hibernation (`cold /healthz` `3095 ms`). |
| **Maintainability** | **55** | Every file must be maintained twice (`backend/` + root mirror for Flask, `frontend/src/` + root `src/` for React) and already drifted (`MobileDrawer.tsx`, `backend/static/` missing); business rules differ between REST (`api.py`) and SSR (`main.py`/`leaves.py`/`ods.py`); dead code (`AttendancePage`, `validate_runtime`, unused `leave_balance` column) creates confusion. |
| **Testing** | **74** | `37/37` backend tests (`36.89s`) and `37/37` root tests (`33.35s`) pass plus PostgreSQL 18 benchmark & Alembic `upgrade/downgrade` tests pass. However, **zero frontend tests** (Vitest/Playwright) exist, `api_create_od`/OD proof authorization/OTP brute-force/CSRF/CORS/upload rejection are untested, and all unit tests run against SQLite (requiring separate manual PG18 scripts for Postgres behavior). |

**Weighted Overall Production Readiness:** **66 / 100 — Conditionally Functional for Controlled Pilot; Remediation Required Before Open Multi-Role Production.**

---

## 2. Classification of Findings

### Critical Issues (Immediate Attention)
1. **`SEC-001` — Password-Hash-as-Password Auth Bypass** (`backend/leave_app/models.py:158-159`): `self.password_hash == password` accepts stored scrypt hashes or plaintext passwords directly at login.
2. **`SEC-002` — Unauthenticated / Unrestricted OD Proof Download IDOR** (`backend/leave_app/blueprints/api.py:970-985`): `api_od_proof` has zero ownership or role authorization check; any user can read any student's uploaded OD document by iterating `od_id`.
3. **`SEC-003` — Cross-Tenant Student PII & Academic History IDOR** (`backend/leave_app/blueprints/api.py:577-687`, `482-495`, `1109-1131`; `attendance.py:19-135`): `api_student_detail` & SSR attendance routes lack cohort/department ownership verification, and `api_students`/`api_profile` silently fall back to all students system-wide.
4. **`SEC-004` — Legacy `User.api_token` Hash-as-Token & Non-Expiring Auth Bypass** (`backend/leave_app/blueprints/api.py:67-69`): Accepts the SHA-256 hash stored in `user.api_token` directly as a valid bearer token and accepts `NULL` expiration.
5. **`SEC-005` — CSRF Bypass on Session-Cookie API Fallback + Credentialed Wildcard CORS** (`security.py:33`, `api.py:80-81`, `__init__.py:60-73`): `@token_required` authenticates Flask-Login session cookies while `/api/*` bypasses CSRF and `CORS_ALLOWED_ORIGINS="*"` enables `Access-Control-Allow-Credentials: true` for all origins.
6. **`SEC-006` — Missing OTP Brute-Force Protection & Unmasked Email Disclosure** (`api.py:232, 237-279`): `POST /api/v1/auth/forgot-password` returns `"email": user.email` unmasked to unauthenticated callers; `api_verify_otp` lacks `otp_allowed()` / `register_failed_otp()`.
7. **`DB-001` / `WF-001` — `OD.status VARCHAR(20)` Truncation Crash + Missing Non-Admin OD Review REST Endpoint** (`models.py:225`, `workflows.py:523`, `api.py`): `EVENT_COORDINATOR_APPROVED` (`26` chars) overflows `OD.status` (`20` chars) on PostgreSQL, and `api.py` lacks `POST /api/v1/ods/<id>/review` (returning `404` when Faculty/Mentor/HOD/EC reviews an OD from the React SPA).

### High-Priority Improvements
- **`OPS-001` — Cross-Region Render <-> Supabase RTT** (~`689 ms` DB ping overhead on live Render `/healthz`, `p50=976.7 ms` vs `/` `287.6 ms`).
- **`OPS-002` — Local Ephemeral Upload Storage on Render** (`STORAGE_BACKEND` defaults to `"local"`, losing proof files across deploys/hibernation; `validate_runtime()` is never invoked and `MAIL_USE_TL` typo at `config.py:190` breaks SMTP TLS flag).
- **`FE-001` / `FE-002` — Duplicate API Storms on Mount & Interaction** (Double `<NotificationMenu>` mount in `Navbar.tsx:299, 312`, double `/students/{id}/detail` fetch in `StudentsListPage.tsx:66` + `StudentDetailModal.tsx:40`, `StudentDashboard` 5-call reload immediately before unmount, `AdminPage` 7-endpoint reload after every single mutation).
- **`BE-001` / `FE-003` — Unbounded Queries & Unpaginated Admin/Student Lists** (`155–176 KB` JSON payloads at 500–1k rows; `62–68 ms` pure Python serialization overhead).
- **`SEC-007` / `SEC-008` — Secrets, Traceback Exposure, & Token Leakage** (`SECRET_KEY` fallback `"local-dev-secret"`, `api/index.py` full stack traces on HTTP 500, `?token=` in proof URLs + `window.open(..., '_blank')` without `noopener,noreferrer`, `localStorage` tokens, SSR `load_user` not checking `is_blocked`, SSR inline JS broken by CSP `script-src`).

### Medium-Priority Improvements
- Frontend code splitting (`React.lazy`), Vercel `Cache-Control: immutable` on `/assets/*`, `useMemo`/`useCallback`, `AbortController`, loading state flashes, React `ErrorBoundary`.
- Consolidate duplicate `src/` vs `frontend/src/` and root Flask vs `backend/` trees (`MobileDrawer.tsx` already drifted; `backend/static/` missing).
- Backend workflow parity: fix `MENTOR_APPROVED` missing from leave overlap checks (`workflows.py:343-349`), recover stuck `SENDING` email queue rows (`emailing.py:134`), fix `queue_daily_summary_emails()` Faculty status filter (`scheduler.py:154, 162`), add `api_token` TTL pruning, fix `profile_user.assigned_classes` list bug (`api.py:1098`), fix `StudentDashboard.tsx:620, 658` modal `<FileUpload>` missing `onFileSelect`, and fix broken `<a href="/admin/reports">` SPA links (`AdminPage.tsx:844, 852`).

### Areas Already Implemented Correctly (Preserve As-Is)
- **PostgreSQL-Only Runtime & `worker_lease` Coordination** (`models.py:374-383`, `scheduler.py:57-141`, migration `e1f2a3b4c5d6`): Row-level `worker_lease` + `FOR UPDATE SKIP LOCKED` batch claim commits before external SMTP/Brevo network I/O; verified working live via Supabase Transaction Pooler (`:6543`).
- **Core REST Query Optimization** (`api_students`, `api_dashboard`, `api_profile`, `api_pending`, `services/attendance.py`, `services/risk_scoring.py`, `services/reports.py`): Grouped `COUNT`/`CASE` aggregations, bulk attendance maps, `joinedload`s, sargable date ranges (`>= month_start AND < next_month_start`), reducing endpoint SQL calls to `1–6` queries.
- **Alembic Index Set & Pool Config** (`d4e5f6a7b8c9`, `config.py:99-115`): All 8 PostgreSQL performance indexes active (`pg_indexes` verified), duplicates removed cleanly, and `pool_pre_ping=True, pool_size=5, max_overflow=10, pool_timeout=30, pool_recycle=300` safely tuned for Supabase PgBouncer `:6543`.
- **SQL Parameterization & File Magic-Byte Sniffing**: Parameterized ORM statements throughout (`0` SQL injection vectors found) and strict extension-to-header validation in `uploads.py:100-146`.

---

## 3. Deliverable Index

- [ARCHITECTURE_MAP.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/ARCHITECTURE_MAP.md)
- [FRONTEND_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/FRONTEND_AUDIT.md)
- [BACKEND_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/BACKEND_AUDIT.md)
- [DATABASE_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/DATABASE_AUDIT.md)
- [SECURITY_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/SECURITY_AUDIT.md)
- [DEPLOYMENT_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/DEPLOYMENT_AUDIT.md)
- [WORKFLOW_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/WORKFLOW_AUDIT.md)
- [PERFORMANCE_BASELINE.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PERFORMANCE_BASELINE.md)
- [OPTIMIZATION_ROADMAP.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/OPTIMIZATION_ROADMAP.md)
