# SECURITY AUDIT — Authentication, Authorization, Input Validation & Infrastructure Controls

**Overall Security Score:** `38 / 100` (Several **Critical** authentication, IDOR, CSRF, and OTP flaws must be fixed immediately; SQL parameterization and upload magic-byte sniffing are solid.)

---

## 1. Critical Findings

### SEC-001 (Critical): `User.check_password()` Accepts Stored `password_hash` Directly as a Valid Password
- **Category:** Authentication Bypass
- **Exact File & Function:** [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L155-L164) (`User.check_password`)
- **Evidence:** Lines `158-159`: `if self.password_hash == password: return True` runs before `check_password_hash(self.password_hash, password)`.
- **Root Cause:** Legacy compatibility fallback for plaintext development passwords left active in production `User` model.
- **User Impact:** Anyone possessing a database backup, read-only SQL exposure, or hash string can log in as any user (including Admin/HOD) without cracking the scrypt hash, and allows plaintext stored passwords.
- **Proposed Solution:** Remove lines `158-159` so verification exclusively calls `werkzeug.security.check_password_hash()`. Run a one-time migration check confirming zero non-hashed rows exist in live `"user"`.
- **Expected Benefit:** Eliminates direct hash-as-password authentication bypass.
- **Implementation Risk:** Low (verify all existing DB rows start with `scrypt:` / `pbkdf2:` first).
- **Validation Method:** Unit test confirming submitting `user.password_hash` returns `401`.

### SEC-002 (Critical): Zero Authorization Check on `GET /api/v1/ods/<int:od_id>/proof` (Unrestricted IDOR)
- **Category:** Broken Object Level Authorization (IDOR)
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L970-L985) (`api_od_proof`)
- **Evidence:** `api_leave_proof` (`api.py:915-934`) checks `leave_proof_access_allowed(current_user, leave)`, whereas `api_od_proof` (`api.py:970-985`) looks up `OD` by ID and immediately calls `build_file_response(...)` with **zero ownership, role, class, mentor, or department check**.
- **Root Cause:** Omitted authorization helper call when implementing REST OD proof endpoint.
- **User Impact:** Any authenticated user (including any student) can enumerate `od_id=1, 2, 3...` and download private medical/event certificates belonging to any other student.
- **Proposed Solution:** Implement `od_proof_access_allowed(current_user, od)` (allowing only requester, assigned mentor, assigned class faculty, department HOD, assigned event coordinator, or admin) and enforce `403` when denied.
- **Expected Benefit:** Closes institution-wide proof document disclosure.
- **Implementation Risk:** Low.
- **Validation Method:** Pytest asserting Student B gets `403` downloading Student A's OD proof.

### SEC-003 (Critical): Cross-Tenant Student PII & Attendance History IDOR Across REST & SSR Endpoints
- **Category:** Broken Access Control / IDOR
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L482-L495,L577-L687,L1109-L1131), [attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/attendance.py#L19-L135) (`mark_attendance`, `history`)
- **Evidence:**
  1. `api_student_detail` (`api.py:577-687`): only checks `current_user.role in ('faculty','mentor','hod','admin')`; any Faculty/Mentor/HOD can read any student's email, register number, father name, attendance, leaves, and ODs regardless of assignment/department.
  2. `api_students` (`api.py:482-495`) & `api_profile` (`api.py:1109-1131`): if a Faculty/Mentor has 0 directly assigned students, queries fall back to department-wide and then **system-wide student roster**.
  3. SSR `attendance.mark_attendance` (`19-93`): never checks whether `class_id` belongs to the Faculty's `ClassGroup` or HOD's `Department`; SSR `attendance.history` (`96-135`) lets any non-student query `?student_id=<any>` across the system.
- **Root Cause:** Cohort/department ownership helper not shared consistently across detail, directory, and SSR attendance routes.
- **User Impact:** Cross-department PII exposure and unauthorized SSR attendance modification.
- **Proposed Solution:** Enforce explicit cohort/department ownership checks matching `api_attendance_sheet` (`api.py:1286-1297`), remove global student fallback in `api_students`, and restrict SSR routes with identical helpers.
- **Expected Benefit:** Strict tenant/cohort isolation across roles.
- **Implementation Risk:** Medium (test faculty/mentor accounts with zero assigned students to ensure empty list rather than unauthorized data).
- **Validation Method:** Pytest confirming Faculty A gets `403` on Student B in Faculty B's class.

### SEC-004 (Critical): Legacy `User.api_token` Accepts Raw Hash-as-Token & Non-Expiring `NULL` Tokens
- **Category:** Authentication Bypass
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L67-L70) (`_resolve_user_from_token`)
- **Evidence:** Line `67`: `User.query.filter((User.api_token == hashed) | (User.api_token == token)).first()` checks OR `User.api_token == token`, meaning an attacker with DB read access to `user.api_token` (SHA-256 hash) can authenticate by sending that hash directly as `X-API-Token`. Line `68` (`not u.token_expires_at or ...`) also honors `NULL` expiry forever.
- **Root Cause:** Transitional backwards compatibility when migrating tokens from `User.api_token` to `APIToken`.
- **User Impact:** Compromised `user` rows yield working bearer credentials; legacy tokens never expire.
- **Proposed Solution:** Remove the legacy `User.api_token` fallback completely (all logins write to `APIToken`), and require non-null `expires_at` on all tokens.
- **Expected Benefit:** Eliminates hash-as-bearer authentication and eternal tokens.
- **Implementation Risk:** Low (existing active logins use `APIToken` 24h rows; 1-time re-login only for pre-migration legacy callers).
- **Validation Method:** Test sending DB `hashed_token` as `X-API-Token` fails with `401`.

### SEC-005 (Critical): CSRF Exemption on `/api/*` Combined With Session-Cookie Auth Fallback & Wildcard Credentialed CORS
- **Category:** CSRF / CORS Misconfiguration
- **Exact File & Function:** [security.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/security.py#L29-L42), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L73-L88), [__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L60-L73), [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml#L18)
- **Evidence:**
  1. `validate_csrf()` (`security.py:33`) bypasses CSRF on `request.path.startswith("/api/")` and `"/initdb" in request.path`.
  2. `token_required` (`api.py:80-81`) falls back to Flask-Login cookie session (`if not user and current_user.is_authenticated: user = current_user`).
  3. `__init__.py:61-62, 69` maps `CORS_ALLOWED_ORIGINS == "*"` (the default in `config.py:168` and `render.yaml:18`) into regex `r".*"` with `supports_credentials=True` (`Access-Control-Allow-Credentials: true` for any origin!).
  4. `auth.logout` (`auth.py:66`) accepts `GET` requests (GET-based logout CSRF).
- **Root Cause:** Supporting legacy cookie auth inside REST endpoints while exempting `/api/*` from CSRF and allowing wildcard credentialed CORS.
- **User Impact:** Malicious third-party origins can make credentialed `POST` requests to `/api/v1/leaves`, `/ods`, etc. for users holding an SSR session cookie if `CORS_ALLOWED_ORIGINS` defaults to `*`.
- **Proposed Solution:** Remove cookie-session fallback from `token_required` (strictly require `X-API-Token` header on `/api/v1/*` except proof streaming via short-lived signed URLs), restrict `CORS_ALLOWED_ORIGINS` strictly to explicit HTTPS origins (`https://permitackfrontend.vercel.app`) rejecting `*` when `supports_credentials=True`, and restrict `/logout` to `POST`.
- **Expected Benefit:** Eliminates cross-origin credentialed CSRF and origin-reflection exposure.
- **Implementation Risk:** Low (React SPA exclusively uses `X-API-Token`; verify SSR vs REST tests).
- **Validation Method:** Automated tests verifying session cookie without `X-API-Token` gets `401` on `/api/v1/leaves`, and untrusted `Origin` receives no `Access-Control-Allow-Credentials: true`.

### SEC-006 (Critical): Missing OTP Brute-Force Rate Limiting & Unmasked Email Leakage on Forgot-Password API
- **Category:** Authentication / Account Recovery Abuse / PII Disclosure
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L172-L279) (`api_forgot_password`, `api_verify_otp`), [auth_security.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/auth_security.py#L136-L220)
- **Evidence:**
  1. `api_verify_otp` (`api.py:237-279`) never calls `otp_allowed()` or `register_failed_otp()` (which exist in `auth_security.py:136-199`!), allowing unlimited brute-force attempts against 6-digit OTPs (`10^6` space, 10-minute TTL).
  2. `api_forgot_password` (`api.py:186-187, 232`) distinguishes non-existent users (`404`) and returns **`"email": user.email` unmasked** alongside `"masked_email"` (`L232`) to any unauthenticated caller passing a `username` or `register_number`. Neither `/forgot-password` endpoint rate-limits OTP email generation.
- **Root Cause:** Rate limiting was wired into SSR `auth.verify_otp` only, omitted from `api_verify_otp`, and raw `user.email` leaked in JSON response.
- **User Impact:** Full PII email harvesting by enumerating `register_number`, OTP flooding, and unthrottled 6-digit password reset brute-forcing.
- **Proposed Solution:** Enforce `otp_allowed`/`register_failed_otp`/`clear_failed_otps` + resend cooldown in `api_verify_otp` and `api_forgot_password`, return generic `200` message on forgot-password, and remove `"email": user.email` from the unauthenticated JSON payload.
- **Expected Benefit:** Prevents unauthenticated PII leakage and OTP brute-force takeover.
- **Implementation Risk:** Low (check `LoginPage.tsx` uses `masked_email` or message text rather than raw `email`).
- **Validation Method:** Pytest asserting 6th failed API OTP attempt returns `429` and `"email"` key is absent from forgot-password JSON.

---

## 2. High & Medium Security Findings

### SEC-007 (High): Uninvoked `validate_runtime()`, Hardcoded `SECRET_KEY` Fallback & `api/index.py` Traceback Disclosure
- **Exact File & Function:** [config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L163,L233-L275), [api/index.py](file:///c:/Users/LEN/Desktop/leave_flask_app/api/index.py#L24-L35)
- **Evidence:** `SECRET_KEY` falls back to `"local-dev-secret"` (`config.py:163`), and `validate_runtime()` is never called in `create_app()`. `api/index.py` prints `traceback.format_exc()` directly in HTTP `500` responses.
- **Proposed Solution:** Call `validate_runtime(app)` in `create_app()` for production, require env `SECRET_KEY`, and return generic JSON `500` errors without stack traces in `api/index.py`.

### SEC-008 (High): Bearer Token in URL Query String (`?token=`), `window.open` Tabnabbing & `localStorage` Storage
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L76), [client.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/api/client.ts#L19-L37), [PendingApprovalsPage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/PendingApprovalsPage.tsx#L239)
- **Evidence:** `getAuthenticatedUrl()` appends `?token=<raw_api_token>` to proof download links; `window.open(url, '_blank')` omits `'noopener,noreferrer'`. Token persists in `localStorage` (accessible to XSS) and isn't revoked across devices on password reset/change (`verify_otp`, `api_change_password`).
- **Proposed Solution:** Fetch proofs via `fetch()` + `X-API-Token` -> `Blob` URL (eliminating `?token=` query support from `api.py:76`), add `'noopener,noreferrer'`, and revoke active `APIToken` rows on password reset/change.

### SEC-009 (Medium): Unchecked Blocked Users on Login/Cookie Auth & Permissive `X-Active-Role` Switching
- **Exact File & Function:** [extensions.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/extensions.py#L14-L18), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L106-L141), [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L108-L118)
- **Evidence:** `api_login`, `auth.login`, and `extensions.load_user` do not check `user.is_blocked` (blocked users still mint tokens at login; SSR sessions remain active). Any `MENTOR` can send `X-Active-Role: faculty` header (`models.py:111-114`) without server-side dual-role entitlement verification.
- **Proposed Solution:** Reject `is_blocked` users inside `api_login` (`403`), `auth.login`, and `load_user`; log role switches cleanly and verify role assignments server-side.

### SEC-010 (Medium): SSR CSP Blocks Inline Scripts, Unescaped Upload Filename Preview, CSV Injection, & Plaintext OTP Disk Fallback
- **Exact File & Function:** [security.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/security.py#L54-L67), `templates/{apply_od,upload_leave_proof}.html`, [reports.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/reports.py#L92-L167), [uploads.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/uploads.py#L108,L158-L163,L198), [emailing.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/emailing.py#L50-L62)
- **Evidence:** CSP omits inline script allowance/nonces while SSR templates rely on inline `<script>` / `onclick`; `csv_response_content` writes unescaped `reason`/`full_name` cells (Excel formula injection `=cmd|...`); `.docx` check trusts generic ZIP magic bytes `PK\x03\x04` and PDFs serve `as_attachment=False`; unconfigured mail writes plaintext OTP files into `instance/sent_emails/*.txt` while reporting success.
- **Proposed Solution:** Neutralize CSV formula prefixes (`'`), serve downloads with `Content-Disposition: attachment` or validated ZIP OOXML entries, fail explicitly in production if mail isn't configured, and remove legacy SSR inline scripts (or retire SSR templates cleanly).

---

## 3. Security Controls Verified Working Correctly

- **SQL Injection Prevention:** Parameterized SQLAlchemy ORM queries used consistently across all routes and services (`0` unsafe raw SQL string interpolations).
- **Password Storage Hash Algorithm:** Active passwords hashed via Werkzeug `scrypt:32768:8:1` with unique per-user salts (`models.py:153`); `APIToken` stores `SHA-256` digests (`api.py:46, 119`).
- **Admin Endpoints Token Guard:** `@admin_token_required` (`api.py:1386`) strictly checks `X-API-Token` header (ignores `?token=` and cookies) and enforces `user.role == "admin"`.
- **Upload Magic-Byte & Extension Matching:** `validate_uploaded_proof` (`uploads.py:120-146`) enforces an explicit allowlist, reads binary signatures, requires extension-to-MIME match, generates random UUID filenames, and sets `X-Content-Type-Options: nosniff`.
- **Dependency Hygiene (`backend/requirements.txt`):** All `15` dependencies are explicitly pinned; Redis dependencies are absent.
