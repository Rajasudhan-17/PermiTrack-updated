# OPTIMIZATION ROADMAP — Prioritized Remediation Plan

*(All fixes require explicit approval before code changes or Alembic migrations.)*

---

## Phase 1 — Critical Security & Broken Production Workflow Fixes (Immediate)

| Priority | Finding ID | Target Area | Action & Validation |
| :---: | :--- | :--- | :--- |
| **P0** | `SEC-001` | `backend/leave_app/models.py:158-159` | Verify all live `"user".password_hash` rows use scrypt/pbkdf2 hashes, then delete `if self.password_hash == password: return True`. **Risk:** Low. **Validate:** Test hash-as-password login fails with `401`. |
| **P0** | `DB-001` | `backend/leave_app/models.py:225` + new Alembic migration | Create reversible Alembic migration widening `od.status` from `VARCHAR(20)` to `VARCHAR(30)` so `"EVENT_COORDINATOR_APPROVED"` (`26` chars) never truncates in PostgreSQL. **Risk:** Very low. **Validate:** Execute Event Coordinator OD approval on PG18. |
| **P0** | `WF-001` / `BE-001` | `backend/leave_app/blueprints/api.py` | Add `POST /api/v1/ods/<int:od_id>/review` (`@token_required`) delegating to `apply_od_review()` (matching `api_review_leave`). **Risk:** Low. **Validate:** Full REST Event Coordinator -> Mentor -> Faculty -> HOD OD workflow tests. |
| **P0** | `SEC-002`, `SEC-003` | `backend/leave_app/blueprints/api.py`, `attendance.py` | Add `od_proof_access_allowed()` to `api_od_proof`; enforce cohort/department ownership on `api_student_detail`, `attendance.py`, and remove system-wide student fallbacks in `api_students`/`api_profile`. **Risk:** Medium. **Validate:** Cross-class & cross-student `403` IDOR pytest matrix. |
| **P0** | `SEC-004`, `SEC-006` | `backend/leave_app/blueprints/api.py`, `auth_security.py` | Remove legacy `User.api_token` hash/raw/NULL-expiry fallback; wire `otp_allowed`/`register_failed_otp`/`clear_failed_otps` into `api_verify_otp`; stop leaking `"email": user.email` and `404` user existence on `api_forgot_password`; reuse `find_user_for_login()` (`DB-003`). **Risk:** Low. **Validate:** 6th failed OTP triggers `429`; forgot-password hides unmasked email. |
| **P0** | `SEC-005`, `SEC-007` | `backend/leave_app/blueprints/api.py`, `__init__.py`, `config.py`, `api/index.py` | Remove `current_user` cookie fallback from `token_required` (eliminates `/api/*` CSRF gap); forbid wildcard `*` CORS with `supports_credentials=True`; invoke `validate_runtime()` cleanly on startup; strip tracebacks from `api/index.py` HTTP 500s; restrict `/logout` to `POST`. **Risk:** Low–Medium. **Validate:** Cookie-without-token request to `/api/v1/leaves` returns `401`. |

---

## Phase 2 — Deployment Region, Render Storage & Frontend Request Storms (High Priority)

| Priority | Finding ID | Target Area | Action & Validation |
| :---: | :--- | :--- | :--- |
| **P1** | `OPS-005`, `OPS-006` | Render service region & object storage | Migrate/deploy Render Web Service in **Singapore** (adjacent to Supabase `aws-0-ap-southeast-1`, eliminating the observed `+689 ms` single-query WAN RTT penalty). Configure Supabase Storage / S3 / OCI bucket for `STORAGE_BACKEND` instead of ephemeral Render local disk, and fix `MAIL_USE_TL` -> `MAIL_USE_TLS` typo (`config.py:190`). **Risk:** Medium. **Validate:** `GET /healthz` `p50` drops below `~100 ms`; proof files survive Render redeploy. |
| **P1** | `FE-001`, `FE-002`, `FE-003` | `Navbar.tsx`, `StudentsListPage.tsx`, `StudentDashboard.tsx`, `App.tsx` | Share notification state across single/synced `<NotificationMenu>`; delete duplicate `studentsApi.getStudentDetail()` call in `StudentsListPage.openStudentDetail()`; pass `userProfile` from `App.tsx` to `StudentDashboard`/`ProfilePage`; remove redundant `loadDashboardData()` before route redirect on Leave/OD submit; fix `StudentDashboard.tsx:620, 658` modal `<FileUpload>` missing `onFileSelect`. **Risk:** Low. **Validate:** Student login requests drop from `9` to `4–5`; clicking student details fires `1` request. |
| **P1** | `FE-004`, `BE-002` | `AdminPage.tsx`, `api.py` (`/admin/*`, `/students`, `/leaves`, `/ods`) | Add server-side pagination + filtered search to bulk list APIs and `AdminPage` tabs; reload only the mutated slice + `stats` instead of all 7 endpoints; fix `<a href="/admin/reports">` SPA download links to use authenticated `/api/v1/admin/reports` blob fetch; sanitize CSV cells (`reports.py`) against formula injection. **Risk:** Medium. **Validate:** `1,000`-row admin payloads drop from `~176 KB` (`68 ms` py) to `< 20 KB` (`< 10 ms`). |
| **P1** | `SEC-008`, `SEC-009` | `client.ts`, `PendingApprovalsPage.tsx`, `extensions.py`, `api_login` | Replace `?token=` query proof URLs with authenticated `fetch` Blob previews; add `'noopener,noreferrer'` to `window.open`; block `is_blocked` users inside `api_login`, `auth.login`, and `extensions.load_user`; revoke tokens on password reset/change. **Risk:** Low–Medium. **Validate:** Access logs contain zero bearer tokens in query strings; blocked users rejected at login. |

---

## Phase 3 — Frontend Performance, Code Consolidation & Background Reliability (Medium Priority)

| Priority | Finding ID | Target Area | Action & Validation |
| :---: | :--- | :--- | :--- |
| **P2** | `FE-005`, `FE-008` | `App.tsx`, `frontend/vercel.json`, `frontend/public/` | Add `React.lazy()` + `<Suspense>` per role/page (`AdminPage` split out of initial bundle); configure `Cache-Control: public, max-age=31536000, immutable` on `/assets/(.*)` + security headers in `vercel.json`; remove unused `AttendancePage`, `Skeleton` dead exports, `@vercel/analytics`, duplicate `public/static/` images (`~1.25 MB`), and double `fixed` background paint; fix Vercel `VITE_API_BASE_URL` `/api/vi` -> `/api/v1`. **Risk:** Low. **Validate:** Initial gzip bundle drops by `35–45%`; hashed JS returns immutable cache header. |
| **P2** | `FE-006`, `FE-007`, `FE-009` | Dashboards, `Modal.tsx`, `Toast.tsx`, `FacultyAttendancePage.tsx` | Switch `Faculty`/`Mentor`/`Hod` dashboard pending counts to `leavesApi.getDashboard()` (saving `17+ KB` per dashboard load); fix `loading` empty-state flashes using `Skeleton.tsx`; add React `ErrorBoundary`, `useMemo`/`useRef` callback refs, `AbortController`, and unmount timer cleanup; add `'event_coordinator'` dashboard view & fix `FacultyDashboard.tsx:172` `$\ge$`. **Risk:** Low. |
| **P2** | `BE-006`, `BE-007`, `DB-002` | `workflows.py`, `admin.py`, `emailing.py`, `scheduler.py` | Add `MENTOR_APPROVED` to leave overlap checks; stop `_delete_user_related_records` from deleting student `AttendanceRecord`/`Leave`/`OD` when removing Faculty/HOD (use `NULL`/block); recover stale `SENDING` email rows after timeout + terminal dead-letter status; fix `queue_daily_summary_emails()` Faculty filter (`MENTOR_APPROVED`); add expired `api_token` / `otp_token` pruning inside worker loop; migrate duplicate root `src/` & root Flask mirror cleanly or enforce single canonical source + CI sync check. **Risk:** Medium. **Validate:** Full pytest + PG18 + live smoke suite. |
| **P2** | Testing Gap | `frontend/` & `backend/tests/` | Add Vitest + React Testing Library smoke tests (zero frontend tests today) and backend tests for `api_create_od`, `api_od_proof` IDOR, `api_review_od`, OTP rate-limit, CSRF cookie rejection, `SENDING` crash recovery, and invalid uploads. **Risk:** Low. |
