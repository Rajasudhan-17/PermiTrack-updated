# PermiTrack — Five-Phase Remediation Implementation Plan

**Branch:** `hardening/permitrack-audit-remediation`  
**Baseline Commit:** `5f4518f`  
**Constraint:** Do NOT execute Alembic migrations against any database (`upgrade`/`downgrade`) and do NOT deploy to Render or Vercel until explicit separate approval is received. Preserve PostgreSQL-only architecture (no Redis), existing URLs, business workflows, and source tree parity between `backend/` + root Python mirror and `frontend/src/` + root `src/` mirror.

## Implementation Groups & Commit Sequence

1. **Commit 1 — Phase 1A: Authentication Security (`SEC-001`, `SEC-004`, `SEC-005`, `SEC-006`, `SEC-007`)**
   - `SEC-001`: Remove plaintext / password-hash-equals fallback (`if self.password_hash == password: return True`) in `User.check_password`. Keep `werkzeug.security.check_password_hash` verification.
   - `SEC-004`: Remove legacy `User.api_token` fallback in `_resolve_user_from_token`; require non-revoked, unexpired `APIToken` rows linked to an unblocked `User`. Check `is_blocked` during REST and SSR login and `extensions.load_user`.
   - `SEC-005`: Remove Flask-Login cookie fallback (`current_user.is_authenticated`) from `token_required` REST routes. Restrict credentialed CORS (`supports_credentials=True`) to explicit trusted HTTPS origins in production and reject `"*"` wildcard with credentials. Restrict SSR `/logout` to `POST` with CSRF protection enabled. Ensure logout JSON helper works cleanly without leaking GET logout.
   - `SEC-006`: Apply `otp_allowed`, `register_failed_otp`, and `clear_failed_otps` plus recovery request throttling to REST `/api/v1/auth/forgot-password` and `/api/v1/auth/verify-otp`; return uniform generic HTTP 200 responses on `/forgot-password` without exposing `"email"` or existence; revoke active `APIToken` rows upon password reset.
   - `SEC-007`: Call `BaseConfig.validate_runtime(app)` on non-testing production startup, require explicit strong `SECRET_KEY` and explicit non-wildcard `CORS_ALLOWED_ORIGINS` in production, remove `traceback.format_exc()` from `api/index.py` HTTP 500 JSON responses while preserving server-side error logging.
   - Tests: `backend/tests/test_security_auth.py` (mirrored to `tests/test_security_auth.py`).

2. **Commit 2 — Phase 1B: Authorization Security (`SEC-002`, `SEC-003`)**
   - Extract reusable cohort/ownership helpers in `backend/leave_app/services/authz.py` (and exported cleanly): `can_access_student`, `can_access_class_group`, `scoped_students_query`, `can_view_od_proof`, `can_view_leave_proof`, `can_access_department`.
   - Protect `GET /api/v1/ods/<od_id>/proof`, `GET /api/v1/leaves/<leave_id>/proof`, `GET /api/v1/students/<student_id>/detail`, `GET /api/v1/students`, `GET /api/v1/profile`, SSR `attendance.mark_attendance`, SSR `attendance.history`, SSR leave/OD proof downloads, and department/class scoped endpoints.
   - Remove unsafe system-wide all-student fallbacks (`else: base_query = User.query.filter_by(role=Role.STUDENT.value)`) when faculty/mentor/HOD assignments are empty.
   - Tests: `backend/tests/test_authorization_matrix.py` (mirrored to `tests/test_authorization_matrix.py`) covering cross-student, cross-mentor, cross-faculty, cross-department HOD, Event Coordinator, unassigned staff, and Admin access boundaries.

3. **Commit 3 — Phase 2: OD Workflow & Database Integrity (`DB-001`, `BE-001`)**
   - `DB-001`: Update `OD.status` column length to `db.String(30)` in `models.py` and author reversible Alembic migration `f1a2b3c4d5e6_widen_od_status_varchar30.py` (`down_revision = "e1f2a3b4c5d6"`, widening `od.status` from `VARCHAR(20)` to `VARCHAR(30)`, with guarded downgrade). **Do not run `alembic upgrade`/`downgrade` on any DB.** Verify via offline SQL generation (`--sql`) and model metadata checks.
   - `BE-001`: Add `POST /api/v1/ods/<int:od_id>/review` delegating to `apply_od_review()` with role/ownership validation, transition validation, and atomic status updates. Fix Event Coordinator validation and audit/email notifications on OD submission/review parity.
   - Document migration-first deployment order in `audit/MIGRATION_REVIEW.md`.
   - Tests: `backend/tests/test_od_workflow_api.py` (mirrored to `tests/test_od_workflow_api.py`).

4. **Commit 4 — Phase 3: Performance Optimization (`FE-001`..`FE-009`, `BE-002`)**
   - Backend (`BE-002`, `FE-006`, `SEC-008`): Add backward-compatible server-side pagination + search filtering (`page`, `per_page`, `search`, `X-Total-Count`, `pagination` metadata when paginated) to `/api/v1/students`, `/api/v1/admin/users`, `/api/v1/admin/all-leaves`, `/api/v1/admin/all-ods`; add authenticated `/api/v1/admin/reports` (CSV/PDF with formula injection protection); prepare blob-based proof access so `?token=` URL exposure can be removed cleanly without breaking proof previews.
   - Frontend (`FE-001`..`FE-009`): Shared Notification context/store preventing duplicate polling (`FE-001`), remove `StudentsListPage` double `getStudentDetail` call (`FE-002`), avoid `StudentDashboard` unmount refetch & pass `userProfile` (`FE-003`), `AdminPage` lazy per-tab loading + targeted invalidation (`FE-004`), `React.lazy` + `Suspense` route code-splitting (`FE-005`), pagination UI on Admin/Students lists (`FE-006`), fix `StudentDashboard` modal `FileUpload` `onFileSelect` (`FE-007`), fix `AdminPage` report download to authenticated `/api/v1/admin/reports` blob (`FE-009`), configure immutable caching for `/assets/*` and security headers in `frontend/vercel.json` + document `VITE_API_BASE_URL` (`FE-008`), replace `?token=` proof links with authenticated blob fetchers (`SEC-008`).
   - Infrastructure: Measure Singapore vs Oregon/US latency characteristics from audit data and document exact Render region migration steps without touching live infrastructure.

5. **Commit 5 — Phase 4: Reliability, Architecture & Verification (`BE-003`..`BE-007`, `OPS-*`, Frontend Hygiene & Tests)**
   - Fix `MAIL_USE_TL` typo (`config.py`), add orphan `SENDING` email recovery + non-silent production email config check (`emailing.py`), fix Faculty daily summary filter `MENTOR_APPROVED` + expired token/OTP cleanup (`scheduler.py`), add `MENTOR_APPROVED` to leave overlap checks (`workflows.py`), make staff user deletion safe without deleting student academic records (`admin.py` / `api.py`), harden upload error reporting so invalid proofs are not silently dropped (`BE-005`).
   - Frontend: Add `ErrorBoundary`, `AbortController` request cancellation, timer/listener cleanups (`Modal`, `Toast`, `MobileDrawer`), remove verified unused files after dependency checks, enforce `backend/` <-> root Python and `frontend/src/` <-> root `src/` parity, add Vitest + React Testing Library smoke tests, add `.github/workflows/ci.yml` parity + test pipeline.

6. **Commit 6 — Documentation & Post-Remediation Measurement Deliverables**
   - Generate fresh pre/post PG18 and SQLite query-count/latency measurements (`PERFORMANCE_AFTER.md`), complete `IMPLEMENTATION_PROGRESS.md`, `SECURITY_REGRESSION_RESULTS.md`, `WORKFLOW_REGRESSION_RESULTS.md`, `MIGRATION_REVIEW.md`, `DEPLOYMENT_READINESS.md`, and `ROLLBACK_PLAN.md`.
