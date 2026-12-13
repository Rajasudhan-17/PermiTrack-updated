# PermiTrack — Security Regression Results

**Branch:** `hardening/permitrack-audit-remediation`  
**Commits Covered:** `f0185c6` (Phase 1A), `f20d9da` (Phase 1B), `2753f3a` (Phase 3 — `SEC-008`), `7e841b9` (Phase 4)  
**Test Environment:** SQLite in-memory/temp file (`pytest`) + source-parity & offline PG18 checks.

---

## 1. Security Finding Resolution Matrix

| Finding ID | Severity | Status | Root Cause Addressed | Modified Files (Mirrored `backend/` + Root & `frontend/` + `src/`) | Automated Regression Verification |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **`SEC-001`** | Critical | **Resolved** | `User.check_password()` accepted `self.password_hash == password`, letting stored scrypt hashes or plaintext act as valid passwords. | `leave_app/models.py` | `test_sec_001_password_hash_cannot_be_used_as_password` |
| **`SEC-002`** | Critical | **Resolved** | `GET /api/v1/ods/<id>/proof` had zero ownership/role check (institution-wide proof IDOR). | `leave_app/services/authz.py`, `leave_app/blueprints/api.py`, `leave_app/blueprints/ods.py` | `test_sec_002_od_and_leave_proof_authorization_matrix` |
| **`SEC-003`** | Critical | **Resolved** | `api_student_detail` and SSR `attendance.py` (`mark_attendance`, `history`) lacked cohort/department boundaries; `api_students`/`api_profile` fell back to all students system-wide when staff assignments were empty; SSR `main.students_list`, `block_student`, `unblock_student` bypassed cohort checks. | `leave_app/services/authz.py`, `leave_app/services/workflows.py`, `leave_app/blueprints/{api,attendance,main}.py` | `test_sec_003_student_directory_detail_and_profile_no_global_fallback`, `test_sec_003_attendance_api_and_ssr_cohort_boundaries` |
| **`SEC-004`** | Critical | **Resolved** | `_resolve_user_from_token` fell back to legacy `User.api_token` (matching raw hashes) and allowed `NULL` expiration; `api_login`/`auth.login`/`extensions.load_user` did not deny blocked accounts consistently. | `leave_app/blueprints/{api,auth}.py`, `leave_app/extensions.py` | `test_sec_004_legacy_user_api_token_column_rejected_and_blocked_user_denied` |
| **`SEC-005`** | Critical | **Resolved** | `@token_required` accepted Flask-Login session cookies (`current_user`) alongside CSRF-exempt `/api/*`; credentialed CORS allowed wildcard `*`; SSR `/logout` accepted `GET`. | `leave_app/blueprints/{api,auth,main}.py`, `config.py`, `render.yaml` | `test_sec_005_rest_rejects_session_cookie_and_query_token_and_logout_requires_post`, `test_sec_005_cors_wildcard_never_credentialed` |
| **`SEC-006`** | Critical | **Resolved** | `/api/v1/auth/verify-otp` lacked OTP brute-force throttling; `/forgot-password` exposed `"email"` unmasked and returned `404` on unknown accounts; password reset left existing `APIToken` sessions active. | `leave_app/services/auth_security.py`, `leave_app/blueprints/{api,auth}.py` | `test_sec_006_otp_rate_limiting_enumeration_and_token_revocation`, `test_api_forgot_password_and_verify_otp` |
| **`SEC-007`** | High | **Resolved** | `Config.validate_runtime()` was never called on non-testing production boot; `api/index.py` printed tracebacks in HTTP `500` responses. | `leave_app/__init__.py`, `config.py`, `api/index.py` | `test_sec_007_production_startup_validates_secret_cors_and_hides_tracebacks` |
| **`SEC-008`** | High | **Resolved** (Proof URLs & `noopener`) | `?token=` bearer tokens were accepted in REST query strings and exposed in proof links; `window.open(..., '_blank')` omitted `'noopener,noreferrer'`. *Residual risk:* SPA token still resides in browser `localStorage` until an HttpOnly SameSite cookie or short-lived token refresh architecture is introduced. | `leave_app/blueprints/api.py`, `frontend/src/api/client.ts` (`openProtectedFile`, `downloadProtectedFile`), `PendingApprovalsPage.tsx`, `StudentDetailModal.tsx`, `MyLeavesPage.tsx`, `MyOdsPage.tsx`, `AdminPage.tsx` | `test_sec_005_rest_rejects_session_cookie_and_query_token_and_logout_requires_post` + React `openProtectedFile` blob headers |
| **`SEC-010`** (CSV Formula Neutralization) | Medium | **Resolved** | CSV report cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` were written unescaped into downloadable reports. | `leave_app/services/reports.py` (`_csv_safe`), `leave_app/blueprints/api.py` (`/admin/reports`) | `test_fe_009_authenticated_admin_reports_api_and_csv_sanitization` |

---

## 2. Executed Security Test Node Results

All security test functions in `backend/tests/test_security_auth.py` (`6` tests), `backend/tests/test_authorization_matrix.py` (`3` tests), and `backend/tests/test_pagination_and_reports.py` (`2` tests) passed across both `backend/tests` and mirrored root `tests` (`58 passed` total per tree):

1. `test_sec_001_password_hash_cannot_be_used_as_password`: Confirms logging in with `user.password_hash` returns `401`.
2. `test_sec_004_legacy_user_api_token_column_rejected_and_blocked_user_denied`: Confirms legacy `User.api_token` hash-as-bearer returns `401`, and `is_blocked=True` returns `403` on login and `401` on subsequent authenticated calls.
3. `test_sec_005_rest_rejects_session_cookie_and_query_token_and_logout_requires_post`: Confirms Flask-Login session cookies without `X-API-Token` get `401`, `?token=<raw>` query parameters get `401`, and `GET /logout` is rejected with `405 Method Not Allowed`.
4. `test_sec_005_cors_wildcard_never_credentialed`: Confirms `parse_cors_origins` refuses `*` with credentials and untrusted `Origin: https://evil.example` receives no `Access-Control-Allow-Credentials: true` or permissive `Access-Control-Allow-Origin`.
5. `test_sec_006_otp_rate_limiting_enumeration_and_token_revocation`: Confirms `/api/v1/auth/forgot-password` returns uniform HTTP `200` without `"email"` for both known and unknown accounts, returns `429` on repeated recovery throttling, blocks 6th wrong OTP with `429`, and invalidates previously active `APIToken` rows upon OTP password reset.
6. `test_sec_007_production_startup_validates_secret_cors_and_hides_tracebacks`: Confirms production boot with weak default `SECRET_KEY` or wildcard CORS raises `RuntimeError` via `validate_runtime()`, and `api/index.py` hides tracebacks in HTTP `500` JSON responses.
7. `test_sec_002_od_and_leave_proof_authorization_matrix`: Tests owner, assigned mentor, assigned faculty, assigned department HOD, Event Coordinator, unassigned faculty, peer student, and out-of-department HOD across OD & leave proof downloads (`200` vs `403`).
8. `test_sec_003_student_directory_detail_and_profile_no_global_fallback`: Confirms unassigned mentors/faculty get `0` students (no system-wide fallback), out-of-cohort `/api/v1/students/<id>/detail` returns `403`, and cross-department HOD access is denied (`403`).
9. `test_sec_003_attendance_api_and_ssr_cohort_boundaries`: Confirms unassigned faculty receive `403` on both `/api/v1/attendance/sheet`, `/api/v1/attendance/mark`, SSR `attendance.mark_attendance`, and SSR `attendance.history`.

---

## 3. Residual Security Limitations

- **Token Storage in Browser (`SEC-008`):** API tokens remain stored in browser `localStorage` so the cross-origin Vercel -> Render SPA can transmit `X-API-Token` cleanly without third-party cookie restrictions. Strictly enforced CSP, output escaping, React DOM auto-escaping, and `rel="noopener,noreferrer"` mitigate XSS/tabnabbing risk; migrating to SameSite HttpOnly cookies on a shared top-level domain remains a future optional hardening step.
- **CPU Cost of `scrypt` Login (`BE-004`):** Login per-request CPU (~`120–230 ms` depending on host) remains protected by DB-backed `login_attempt` rate limiting, while burst login concurrency limits under 2 Gunicorn workers remain gated by Render instance vCPU allocation.
