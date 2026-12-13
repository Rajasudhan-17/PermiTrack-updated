# PermiTrack — Final Pre-Production Release Review (`audit/FINAL_RELEASE_REVIEW.md`)

**Review Date:** 2026-12-13  
**Reviewed Branch:** `hardening/permitrack-audit-remediation` (`7ca12e0`)  
**Audited Baseline Commit:** `5f4518f` (`5f4518f798a7d03bd6c83e7d9f8823d8767f8921`)  
**Commits Reviewed:** `f0185c6`, `f20d9da`, `25dc220`, `2753f3a`, `7e841b9`, `7ca12e0`  
**Review Mode:** Read-only code inspection, Git diff/secret/Redis scan, parity verification, and automated test/build execution (zero source edits, zero commits, zero migrations, zero deployments).

---

## 1. Final Release Decision

### **VERDICT: `READY FOR STAGING`** *(Not yet unconditional `READY FOR PRODUCTION APPROVAL` until the staging & pre-production gates below are completed)*

**Rationale:**
1. All **Critical (`P0`)** authentication bypasses (`SEC-001`, `SEC-004`, `SEC-005`, `SEC-006`), proof/student/attendance IDOR vulnerabilities (`SEC-002`, `SEC-003`), production runtime boot checks (`SEC-007`), OD schema truncation (`DB-001` via `f1a2b3c4d5e6`), and missing non-admin OD review REST endpoint (`BE-001`) are **verifiably fixed in the implementation** and backed by clean mirrored tests (`58/58` backend pytest, `58/58` root pytest, `tsc --noEmit` exit `0`, `4/4` Vitest, `vite build` `5.68s`).
2. Zero hardcoded secrets, `.env` files, or Redis dependencies exist anywhere on the branch, and mirrored `backend/` + root Python + `frontend/src/` + root `src/` parity is `100%` intact.
3. **Why Staging Gate Comes First:** Independent code inspection identified operational deployment blockers (`STORAGE_BACKEND=local` still accepted in production `validate_runtime` and S3 presigned 302 redirects interacting with browser `fetchProtectedBlob` CORS) plus several remaining Medium/Low code defects discovered directly in the source (`api_change_password` not revoking active `APIToken` sessions, `api_admin_create_user` empty-string `register_number`, `App.tsx` missing `'event_coordinator'` landing dashboard, `api_notifications` `applied_on` vs `reviewed_on` unread check, and Supabase `od.status` migration sequencing).

---

## 2. Verification Summary Across Review Requirements

| Area | Inspection Result | Verified Evidence |
| :--- | :--- | :--- |
| **Git History & Diff (`5f4518f..HEAD`)** | **Verified Clean** | Linear 6 commits on `hardening/permitrack-audit-remediation`; `5f4518f` untouched; zero `.env` files tracked; only `backend/.env.example` & `frontend/.env.example`. |
| **Redis Removal** | **Verified Absent** | Zero `redis` packages in `requirements.txt` (`15` packages); zero runtime Redis imports/URLs (`test_app_runs_without_redis_and_returns_fresh_data_across_mutations`). |
| **Authentication (`SEC-001, 004, 005, 006, 007, 009`)** | **Resolved (with 1 Medium gap)** | Hash-as-password removed (`models.py:155-162`), legacy `User.api_token` read fallback removed (`api.py:104-122`), header-only `@token_required` (`api.py:125-137`), wildcard credentialed CORS rejected (`__init__.py:60-78`, `config.py:260-269`), POST-only `/logout` (`auth.py:72`), OTP + recovery throttling & uniform HTTP 200 `/forgot-password` (`api.py:222-332`, `auth_security.py`), blocked-user login & `load_user` rejection (`api.py:158`, `auth.py:48`, `extensions.py:22`), `validate_runtime(app)` wired into production boot (`__init__.py:67-69`), `api/index.py` tracebacks stripped (`L23-35`). **Remaining gap:** `api_change_password` (`api.py:1325-1351`) does not revoke active `APIToken` rows. |
| **Authorization (`SEC-002, 003`)** | **Resolved** | `leave_app/services/authz.py` enforces strict student/mentor/faculty/HOD/Event Coordinator/Admin cohort boundaries on OD/leave proof downloads (`api.py:991-1084`, `ods.py`, `leaves.py`), `/students`, `/students/<id>/detail`, `/attendance*`, SSR `attendance.py` (`mark_attendance`, `history`), and `main.py` (`students_list`, `block_student`, `unblock_student`). All global student fallbacks removed. |
| **OD Workflow (`DB-001`, `BE-001`)** | **Resolved (migration unapplied)** | `POST /api/v1/ods/<id>/review` (`api.py:1138-1178`) delegates to `apply_od_review()` with role/scope/stage guards and atomic attendance sync; `api_create_od` (`api.py:904-988`) enforces student role, validates optional coordinator, logs audit event, and queues email; `OD.status` set to `db.String(30)`. |
| **Migration (`f1a2b3c4d5e6`)** | **Verified Safe & Unapplied** | `down_revision = "e1f2a3b4c5d6"`, emits `ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30);`, guarded downgrade checks `LENGTH(status) > 20` before shrinking (`f1a2b3c4d5e6_widen_od_status_varchar30.py:29-46`). Live Supabase remains untouched at `e1f2a3b4c5d6`. |
| **Pagination & Frontend (`BE-002`, `FE-*`, `SEC-008`)** | **Resolved (with 2 Low UI gaps)** | Flat-list backward compatibility without `?page`; paginated envelope + `X-Total-Count` with `per_page` default `25`, cap `100` (`api.py:63-101`); `NotificationsContext` deduplicates `/notifications`; `StudentsListPage` double `getStudentDetail` removed + 300ms debounced search; `AdminPage` lazy tabs + targeted refreshes + authenticated `/api/v1/admin/reports` CSV/PDF (`_csv_safe`); `?token=` replaced by `openProtectedFile` (`client.ts:137-142`); `React.lazy` initial JS `363.93 kB -> 213.62 kB` (`62.39 kB` gzip). **Remaining gaps:** `App.tsx:31, 207-227` lacks `'event_coordinator'` landing case; `FacultyDashboard.tsx:172` renders literal `$\ge$`; `Navbar.tsx:218` hides Attendance nav link for `hod`. |
| **Reliability & Parity (`BE-003`..`007`, `DB-002`)** | **Substantially Resolved** | `MAIL_USE_TLS` typo fixed (`config.py:209`); orphan `SENDING` lease recovery & `attempts < max_retries` enforced (`emailing.py:135-178`); Faculty daily summary queries `MENTOR_APPROVED` (`scheduler.py:144-165`); expired token/OTP cleanup added (`scheduler.py:213-249`); staff deletion preserves student `Leave`/`OD`/`AttendanceRecord` via `fallback_marker_id` (`admin.py:82-123`); invalid proof returns `400` (`api.py:884-888`); `ErrorBoundary`, ref-stabilized listeners/timers (`Modal`, `Toast`, `MobileDrawer`), `AbortController` (`StudentDetailModal`, `FacultyAttendancePage`, `StudentsListPage`); dead `AppLayout`/`AttendancePage`/`@vercel/analytics` removed; `.github/workflows/ci.yml` + Vitest active. |

---

## 3. Remaining Risks & Code Findings Table

| Severity | ID / Area | Exact File & Function / Route | Evidence & Impact | Recommended Action |
| :---: | :--- | :--- | :--- | :--- |
| **HIGH** | **Ephemeral Proof Storage & Presigned S3 CORS** (`OPS-002` / `BE-005`) | [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L222,L276,L331) (`validate_runtime`), [uploads.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/uploads.py#L184-L193) (`build_file_response`), [client.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/api/client.ts#L121-L142) (`fetchProtectedBlob`) | `ProductionConfig.STORAGE_BACKEND` defaults to `"local"`, and `validate_runtime` permits `"local"` in production (`uploads` vanish across Render deploys/sleeps). Conversely, if `STORAGE_BACKEND` is set to `s3`/`oci`/`supabase`, `build_file_response` issues an HTTP `302` redirect to a presigned URL — browser `fetchProtectedBlob()` (`client.ts:122`) follows cross-origin redirects subject to bucket CORS (`AllowedOrigins` must allow Vercel origin, or Flask must stream bytes directly). | Configure Render object storage (`STORAGE_BACKEND=supabase` or `s3`) with bucket CORS allowing `GET` from `https://permitackfrontend.vercel.app` (or stream objects through Flask) **and test proof upload + download in staging**. |
| **HIGH** | **Cross-Region Render <-> Supabase RTT** (`OPS-001` / `OPS-005`) | [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml#L1-L46), Render US vs Supabase `ap-southeast-1` | Live audit observed `+689 ms` WAN RTT per DB query (`/healthz` `p50=976.7 ms`), adding `2.5–4.5s` latency to `4–6` query endpoints until Render services are co-located in Render Singapore (`singapore`). | Provision new Web Service + Email Worker in Render **Singapore (`singapore`)** and update Vercel `VITE_API_BASE_URL` before production cutover. |
| **HIGH** | **Pre-Deploy Migration & Password Format Order** (`DB-001`, `SEC-001`) | [f1a2b3c4d5e6_widen_od_status_varchar30.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py), [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L155-L162) (`User.check_password`) | Deploying `25dc220`+ before upgrading `od.status` to `VARCHAR(30)` crashes Event Coordinator approvals on PostgreSQL; deploying `f0185c6`+ blocks any historical DB user whose `password_hash` lacks `scrypt:`/`pbkdf2:` prefix. | Run `SELECT COUNT(*) FROM "user" WHERE password_hash NOT LIKE 'scrypt:%' AND password_hash NOT LIKE 'pbkdf2:%'` and run `flask db upgrade` over `:5432` **before** backend deploy. |
| **MEDIUM** | **Password Change Does Not Revoke Existing `APIToken` Sessions** | [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1325-L1351) (`api_change_password`) | `api_verify_otp` (`api.py:324`) revokes all active `APIToken` rows, whereas `api_change_password` commits the new password without invalidating existing device tokens. An attacker holding a stolen token retains access after a voluntary password change. | In a follow-up patch after review approval, revoke existing active `APIToken` rows (`is_revoked=True`) inside `api_change_password` (and issue/retain current token or require fresh sign-in). |
| **MEDIUM** | **Event Coordinator Default Route Falls Back to `StudentDashboard`** | [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx#L31,L207-L227) (`RoleType`, `renderContent`) | `RoleType` omits `'event_coordinator'`, so logging in as Event Coordinator lands on `/` rendering `<StudentDashboard />` (and fires student requests) instead of `<PendingApprovalsPage initialTab="ods" />`, though Navbar links (`Navbar.tsx:188`) work. | Add `'event_coordinator'` landing case in `App.tsx:renderContent()` (e.g., `<PendingApprovalsPage initialTab="ods" />`). |
| **MEDIUM** | **Blank `register_number` Stored as `""` Triggers UniqueConstraint `500`** | [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1606-L1608) (`api_admin_create_user`) | Creating a second student without `register_number` inserts `""` instead of `None`, violating `UNIQUE (register_number)`. | Normalize `register_number = data.get("register_number", "").strip() or None` in a small post-review bugfix. |
| **MEDIUM** | **`api_notifications` Unread State & Conflict Snapshot Lag** | [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L2077,L2092) (`api_notifications`), [workflows.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L206-L231) (`build_leave_conflict_snapshot`) | Student notification unread status checks `applied_on > read_at` instead of `reviewed_on or applied_on`, so approvals/rejections on older applications won't highlight unread; `build_leave_conflict_snapshot` omits `MENTOR_APPROVED` leaves/ODs from watchlist counts. | Update `api_notifications` to check `l.reviewed_on or l.applied_on` and include `MENTOR_APPROVED` in `build_leave_conflict_snapshot`. |
| **LOW** | **Legacy Column Write on Login, Unmapped `od.proof_uploaded_on`, Uncanceled Submit Timer, HOD Nav Link & Literal `$\ge$`** | [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L176-L177,L1113,L1980-L2029), [Navbar.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/Navbar.tsx#L218), [FacultyDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/FacultyDashboard.tsx#L32-L33,L172), [ApplyLeavePage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/ApplyLeavePage.tsx#L73) | `api_login` still writes `user.api_token` (unnecessary `version_id` bump); `api_upload_od_proof` sets unmapped `od.proof_uploaded_on` (not persisted to DB); `api_admin_review_*` bypass attendance sync/audit/email; `FacultyDashboard` shows literal `$\ge$` text and still calls unpaginated `getStudents()`+`/pending`; `Navbar` hides `/attendance` link for `hod`; `ApplyLeavePage`/`ApplyOdPage` leave 1500ms redirect timer uncleaned on unmount; `backend/static/` absent (Render `GET /` serves Jinja login instead of SPA). | Address alongside routine UI/API maintenance; none block staging release. |

---

## 4. Migration Compatibility Assessment (`f1a2b3c4d5e6`)

- **File:** [backend/migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py) (mirrored in root `migrations/versions/`).
- **Revision Link:** `revision = "f1a2b3c4d5e6"`, `down_revision = "e1f2a3b4c5d6"`. Matches reported live Supabase head (`e1f2a3b4c5d6`) cleanly with single head (`alembic heads` verified via `ScriptDirectory.get_current_head()`).
- **Upgrade DDL Compatibility:** Generates `ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30);`. In PostgreSQL 17.6, increasing `VARCHAR(20)` -> `VARCHAR(30)` is metadata-only without rewriting heap/indexes (`ix_od_event_coordinator_status`, `ix_od_status_event_date`, `ck_od_status_valid` preserved; `"EVENT_COORDINATOR_APPROVED"` (`26` chars) is already permitted by `REQUEST_STATUS_SQL` check constraint).
- **Downgrade Safety:** Pre-checks `SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20;` and raises `RuntimeError` if any 26-char `EVENT_COORDINATOR_APPROVED` row exists, preventing silent truncation errors.
- **Execution Status:** Confirmed **NOT executed** against Supabase production. Must run over Direct PostgreSQL `:5432`, **not** PgBouncer transaction pooler `:6543`.

---

## 5. Role-by-Role Authorization Assessment

Verified directly across [authz.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/authz.py), [workflows.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py), [attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/attendance.py), [ods.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/ods.py), [leaves.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py), and [main.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py):

- **Student:** Restricted strictly to own profile, own leaves/ODs (`POST /api/v1/leaves`, `POST /api/v1/ods`), and own proofs (`can_view_*_proof`). Cross-student proof URLs, `/students`, `/students/<id>/detail`, `/attendance*`, `/ods/<id>/review`, and `/admin/*` return `403`. Blocked students (`is_blocked=True`) fail at login (`403`), REST token resolution (`401`), and SSR session load (`None`).
- **Mentor:** Can inspect directory/detail/proofs/attendance-history ONLY for students where `student.mentor_id == user.id`. Zero global student fallback when unassigned (`0` students returned). Can review only `PENDING` leaves and `PENDING`/`EVENT_COORDINATOR_APPROVED` ODs of their own mentees. Cannot mark attendance (`403`) or switch outside `faculty`/`mentor` (`X-Active-Role` / `api_switch_role` restricted to `db_role in {faculty, mentor}`).
- **Class Faculty:** Can inspect/mark attendance ONLY for `ClassGroup` rows matching `class_group.faculty_id == user.id` or `user.class_group_id` (`can_access_class_group`); can inspect directory/detail/proofs ONLY for students where `student.faculty_id == user.id` or `student.class_group.faculty_id == user.id` (plus `od.faculty_id == user.id` for OD proofs). Can review only `MENTOR_APPROVED` requests for assigned cohort.
- **Event Coordinator:** Can view proofs and review only `PENDING` ODs assigned to them (`od.event_coordinator_id == user.id`) or unassigned (`event_coordinator_id IS NULL`); another coordinator's assigned OD returns `403`. Denied `/students`, `/students/<id>/detail`, `/attendance*`, and leave proofs (`403`). **UI gap:** `/` landing dashboard falls back to `StudentDashboard` (`App.tsx:220`).
- **HOD:** Scoped strictly via `hod_department_ids()` / `hod_department_subquery()` (`Department.hod_id == user.id` union `user.department_id`) across students, classes, attendance marking/history, proof downloads, and `FACULTY_APPROVED` reviews. Cross-department access returns `403`.
- **Admin:** `@admin_token_required` enforces `X-API-Token` header + `user.role == 'admin'` across all `/api/v1/admin/*` routes. Admin cannot self-block or delete the last remaining admin; deleting staff now preserves student `Leave`/`OD`/`AttendanceRecord` rows cleanly (`_delete_user_related_records(..., fallback_marker_id=current_user.id)`).

---

## 6. Frontend / Backend Compatibility Assessment

- **API Contract Parity:** Pagination on `/students`, `/admin/users`, `/admin/all-leaves`, `/admin/all-ods` is **100% opt-in/backward-compatible** (`_parse_pagination_params`): requests omitting `page`/`per_page` still receive raw JSON arrays + `X-Total-Count`, while paginated callers receive `{items, pagination: {page, per_page, total, pages}}`. All URLs preserved (`/api/v1/*`).
- **Proof Previews & Report Exports:** Removing `?token=` query authentication (`SEC-005`/`SEC-008`) was paired simultaneously in `2753f3a` with `openProtectedFile()` and `downloadProtectedFile()` (`client.ts:137-154`) using `X-API-Token` headers + Blob URLs + `noopener,noreferrer`. Both `AdminPage.tsx` CSV/PDF downloads and modal/table proof previews work seamlessly **when proofs live locally** (`STORAGE_BACKEND=local`), **provided external object storage redirects include matching CORS headers if enabled later**.
- **Existing User Session / Client Compatibility Impact:**
  - Any user carrying an **old pre-`f0185c6` legacy token** stored solely in `"user".api_token` (without an `APIToken` row) or attempting SSR cookie auth against `/api/v1/*` will get `401` and must sign in once via `/login` (normal React SPA logins already store `APIToken` rows!).
  - Any bookmark/script calling `GET /logout` or `/api/v1/.../proof?token=...` now receives `405` / `401` by security design.

---

## 7. Production Environment-Variable Checklist

### Render Web Service (`permitrack-backend`) & Dedicated Worker (`permitrack-email-worker`)
- [ ] `APP_ENV=production` *(triggers strict `Config.validate_runtime(app)`)*
- [ ] `SECRET_KEY=<random >=16 chars, non-default>`
- [ ] `DATABASE_URL=postgresql://postgres.wilbjxwwoituormvslxj:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require`
- [ ] `CORS_ALLOWED_ORIGINS=https://permitackfrontend.vercel.app` *(wildcard `*` now rejected at boot)*
- [ ] `AUTO_CREATE_TABLES=false`
- [ ] `ENABLE_EMBEDDED_EMAIL_WORKER=false` *(exact 1 dedicated worker instance `permitrack-email-worker` runs `flask --app app run-email-worker`)*
- [ ] `MAIL_DELIVERY_MODE=queue` *(recommended once worker is healthy) or `sync`*
- [ ] `MAIL_BACKEND=brevo_api` + `BREVO_API_KEY` + verified `MAIL_DEFAULT_SENDER` *(or `MAIL_BACKEND=smtp` + `MAIL_USERNAME` + `MAIL_PASSWORD`)*
- [ ] `STORAGE_BACKEND=s3` (or `supabase`/`oci`) + bucket credentials + bucket CORS allowing Vercel origin *(critical to avoid Render ephemeral disk proof loss)*
- [ ] Confirm `REDIS_URL` is **absent/unset**.

### Vercel Frontend (`permitackfrontend`)
- [ ] `VITE_API_BASE_URL=https://<render-service>.onrender.com/api/v1` *(verify no `/api/vi` typo!)*

---

## 8. Staging Test Plan (Before Production Approval)

1. **Staging Database & Migration Dry-Run:** Clone anonymized schema/data into staging Postgres, confirm `flask --app app db current` == `e1f2a3b4c5d6`, check `"user"` password hash prefixes, then execute `flask --app app db upgrade` (`-> f1a2b3c4d5e6`) over direct `:5432` and verify `od.status` length `30` + downgrade guard.
2. **Staging Auth & Security Smoke Tests:** Verify login by username/email/register_number (`POST /api/v1/auth/login`), confirm hash-as-password -> `401`, legacy token -> `401`, cookie without header -> `401`, `?token=` proof -> `401`, 6th failed OTP -> `429`, `/forgot-password` omits `"email"`, blocked user -> `403`, CORS preflight denies `https://evil.example` credentials.
3. **Full 4-Stage OD Workflow & Attendance Sync:** Submit OD selecting Event Coordinator -> upload real PDF proof (`STORAGE_BACKEND` bucket + CORS test) -> preview proof as Student/Coordinator/Mentor/Faculty/HOD (`200`) and peer student (`403`) -> Event Coordinator approves (`EVENT_COORDINATOR_APPROVED`, `26` chars) -> Mentor approves -> Faculty approves -> HOD approves (`APPROVED`) -> verify attendance sheet pre-fills `OD`.
4. **Pagination, Reports & Worker Tests:** Verify `/students`, `/admin/users`, `/admin/all-leaves`, `/admin/all-ods` page navigation + search filtering; export Admin CSV/PDF via blob download (`=cmd` formula cell prefixed `'`); queue test email, verify single-worker delivery without duplicates; delete a test Faculty user and verify student attendance/leave history persists under `fallback_marker_id`.

---

## 9. Deployment Sequence (Only After Owner Approval)

1. **Pre-Flight DB Audit (Direct `:5432`):**
   - Confirm PITR/snapshot backup exists on Supabase.
   - Verify all `"user".password_hash` values start with `scrypt:` or `pbkdf2:` (`SEC-001` safety).
2. **Apply Migration FIRST (Direct `:5432`):**
   - Run `flask --app app db upgrade` inside `backend/` against Supabase direct `:5432`.
   - Confirm `alembic_version.version_num == 'f1a2b3c4d5e6'` and `od.status` max length `30`.
3. **Provision / Deploy Backend (`render.yaml`):**
   - Merge `hardening/permitrack-audit-remediation` into `main` (or trigger approved branch deploy) on Render **Singapore (`singapore`)** Web + Email Worker (`ENABLE_EMBEDDED_EMAIL_WORKER=false`, `AUTO_CREATE_TABLES=false`, `STORAGE_BACKEND` configured).
   - Confirm `GET /healthz` returns `200 {"status":"ok"}` and Render logs show clean startup without `validate_runtime()` errors.
4. **Deploy Frontend (Vercel):**
   - Verify `VITE_API_BASE_URL` ends with `/api/v1` pointing to the deployed Render URL, trigger Vercel production build (`frontend/`), and verify `Cache-Control: public, max-age=31536000, immutable` on `/assets/*.js` and `no-store` on `/index.html`.
5. **Post-Deploy Live Smoke Verification:** Run read-only login, profile, OD review, blob proof download, and admin report export checks cleanly.

---

## 10. Rollback Sequence

1. **Frontend / Backend Instant Rollback:** In Vercel Dashboard ("Instant Rollback") and Render Dashboard ("Manual Deploy -> Previous Commit"), revert both web + worker services immediately to the previous `main` build (`5f4518f`), taking `< 60` seconds. (`OD.status VARCHAR(30)` is backward-compatible with pre-remediation backend code.)
2. **Git Revert (If Reverting Source on `main`):** Revert commits in reverse order (`git revert 7ca12e0 7e841b9 2753f3a 25dc220 f20d9da f0185c6`) without rewriting history.
3. **Database Migration Downgrade (`f1a2b3c4d5e6` -> `e1f2a3b4c5d6`, Direct `:5432`):**
   - First check `SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20;`.
   - If `0`, run `flask --app app db downgrade e1f2a3b4c5d6` over direct `:5432`. If `> 0`, leave `od.status` at `VARCHAR(30)` (backward-compatible) or transition those rows before downgrading.

---

## 11. Verification Checks Executed During This Read-Only Review

| Check Command / Scope | Observed Result |
| :--- | :--- |
| `cd backend && python -m pytest tests -q` | **58 passed**, 14 warnings in `42.55s` (`exit code 0`) |
| `python -m pytest tests -q` (root mirror + source-tree parity assertion) | **58 passed**, 14 warnings in `76.01s` (`exit code 0`) |
| `Compare-Object` (`config.py`, `requirements.txt`, `app.py`, `migrations/env.py`, `script.py.mako`) | **0 differences** across all mirrored top-level backend files |
| `npm run lint` (`tsc --noEmit`) | **Passed** (`exit code 0`) |
| `npm test` (`cd frontend && npx vitest run`) | **4 passed** (`1` file, `src/tests/app.smoke.test.tsx`, `6.25s`) |
| `npm run build` (`tsc && vite build --outDir dist`) | **Passed** in `5.68s` (`dist/assets/index-CWH5h_4x.js` `213.62 kB` / `62.39 kB` gzip) |
