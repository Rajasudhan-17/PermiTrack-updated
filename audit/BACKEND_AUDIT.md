# BACKEND AUDIT — Flask Blueprints, SQLAlchemy ORM, Background Jobs & Reliability

**Audited Codebase:** [backend/leave_app/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py), [backend/requirements.txt](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/requirements.txt)  
**Verified Query Efficiency (Core REST API):** `1–6` SQL queries per request on both PG18 (`500` students) and live Supabase (`port 6543`).

---

## 1. Complete Route Inventory Summary

`register_blueprints` ([backend/leave_app/blueprints/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/__init__.py)) mounts 7 blueprints:
- **`api_bp` (`/api/v1`)** ([api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py)): `39` REST endpoints serving the React SPA (Auth `6`, Dashboard/Profile/Notifications `4`, Leaves/ODs `7`, Students/Pending `3`, Attendance `3`, Admin `16`).
- **Legacy / SSR Blueprints** (`main.py`, `auth.py`, `leaves.py`, `ods.py`, `attendance.py`, `admin.py` + legacy `__init__.py:135-137` `/initdb`, `/admin_all_ods`): `43` SSR/mixed routes rendering Jinja templates or falling back to `serve_spa()` when `TESTING=False`.

---

## 2. Backend Performance, Correctness & Reliability Findings

### BE-001 (Critical — Workflow / Missing Endpoint): Missing Non-Admin OD Review REST Endpoint in `api.py`
- **Category:** API Completeness / Functional Defect
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py) vs `frontend/src/api/od.ts`
- **Evidence:** `api.py:1021` defines `POST /api/v1/leaves/<int:leave_id>/review`, and `api.py:1828` defines `POST /api/v1/admin/ods/<int:od_id>/review` (`@admin_token_required`). **No `POST /api/v1/ods/<int:od_id>/review` route exists**, yet the frontend `odApi.reviewOd()` calls `/api/v1/ods/${odId}/review`.
- **Root Cause:** Route was implemented only under `/admin/ods/.../review` and SSR `/review_od/<int:od_id>` (`ods.py:141`), never added to `api_bp` for Faculty/Mentor/HOD/Event Coordinator.
- **User Impact:** Every non-admin OD approval/rejection from the React SPA returns `404 Not Found`.
- **Proposed Solution:** Add `@bp.route("/ods/<int:od_id>/review", methods=["POST"])` decorated with `@token_required` delegating to `apply_od_review(od_id, current_user.id, action, comment)` (mirroring `api_review_leave`).
- **Expected Benefit:** Unblocks the entire non-admin OD approval pipeline in the SPA.
- **Implementation Risk:** Low (and depends on `DB-001` increasing `OD.status` length beyond 20 chars for Event Coordinators).
- **Validation Method:** Integration tests across Event Coordinator -> Mentor -> Faculty -> HOD OD approvals via REST API.

### BE-002 (High — Serialization / Scale): Unbounded Admin & Student List Endpoints Without Pagination
- **Category:** Performance / Payload Size / CPU Serialization
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L378-L448,L451-L574,L690-L810,L1433-L1471,L1573-L1665,L1731-L1785)
- **Evidence:** On PG18 with `500` students / `1,000` leaves / `1,000` ODs, SQL execution was `< 21 ms` (`5` queries max), **but Python object hydration + JSON serialization dominated latency (`62–68 ms` CPU)** and inflated payloads: `/students` `165,400 B`, `/admin/users` `155,753 B`, `/admin/all-leaves` `176,383 B`, `/admin/all-ods` `131,383 B`. Every endpoint except `/admin/audit-logs` (`limit(100)`) and `/notifications` calls `.all()` unbounded.
- **Root Cause:** Missing `page` / `per_page` (or keyset cursor) pagination parameters and server-side search/filter support on bulk endpoints.
- **User Impact:** Linearly degrading latency, memory pressure on Render's 512MB container, and bloated mobile downloads as multi-semester records accumulate.
- **Proposed Solution:** Introduce opt-in/default pagination (`?page=1&per_page=50`, `max_per_page=200`) with backward-compatible envelope or `X-Total-Count` headers and server-side `search` filtering.
- **Expected Benefit:** Caps per-request Python serialization time (`< 10 ms`) and payload size (`< 20 KB`) regardless of database growth.
- **Implementation Risk:** Medium (requires coordinated React table pagination updates to keep existing API contract compatible).
- **Validation Method:** PG18 benchmark comparing 1,000-row full fetch vs 50-row paginated slice.

### BE-003 (High — Deployment / Architecture): Missing `backend/static/` Directory Breaks `serve_spa()` on Render
- **Category:** Deployment / Runtime Architecture
- **Exact File & Function:** [backend/leave_app/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L27-L28) & [main.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L13-L25) (`serve_spa`, `serve_assets`)
- **Evidence:** `create_app()` sets `static_folder="../static"`, which resolves to `backend/static` when running from Render's `rootDir: backend`. Repository discovery confirmed `backend/static` does **not** exist (`0` files vs `17` in root `static/`). Live `GET /` on Render returns Jinja `templates/index.html` (`<title>Permitrack Login</title>`) instead of `static/dist/index.html`, and `/assets/*` would 404 on Render.
- **Root Cause:** Split deployment to Vercel frontend left `serve_spa()`/`static/` only at repo root while `render.yaml` points at `rootDir: backend`.
- **User Impact:** Confusion between legacy Jinja fallback login and Vercel SPA; `serve_assets()` cannot function on Render.
- **Proposed Solution:** Remove dead SPA static serving from Flask backend if Vercel exclusively hosts UI (returning explicit JSON API metadata on `/`), or ensure `backend/` cleanly owns API-only routes while removing legacy template/asset drift.
- **Expected Benefit:** Clear API boundary, smaller container footprint, and zero accidental Jinja fallback rendering.
- **Implementation Risk:** Low (ensure SSR test fixtures stay explicit if legacy SSR tests are kept or retired).
- **Validation Method:** `GET /` and `curl` checks on Render.

### BE-004 (High — Authentication CPU & Sync I/O): Password Hashing Latency (`scrypt`) & Synchronous Mail I/O During HTTP Requests
- **Category:** Performance / Timeout Risk
- **Exact File & Function:** [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L150-L164), [emailing.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/emailing.py#L100,L111-L125), [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml#L23-L24)
- **Evidence:**
  1. `POST /api/v1/auth/login` spends **`229.55 ms` `py_p50`** (of `233.72 ms` total on PG18) inside Werkzeug `scrypt:32768:8:1` password verification (`db_p50` is only `4.42 ms`). Under concurrent logins (e.g., 500 students signing in before 9:00 AM class) across 2 Gunicorn workers (with 4 threads sharing 1 GIL per worker), scrypt CPU consumption (`32 MiB` memory + heavy CPU per call) can saturate Render Free CPU.
  2. `render.yaml:24` configures `MAIL_DELIVERY_MODE: "sync"`, executing external Brevo API HTTP requests (`timeout=15s` at `emailing.py:100`) **synchronously inside leave/OD submission, review, and OTP HTTP handlers**.
- **Root Cause:** Synchronous email delivery chosen before `permitrack-email-worker` deployment, and default `scrypt:32768:8:1` parameters unbenchmarked against multi-user bursts on shared CPU.
- **User Impact:** Every leave approval/submission stalls `200–15,000 ms` waiting on external mail APIs; burst logins risk CPU queueing.
- **Proposed Solution:** Switch `MAIL_DELIVERY_MODE="queue"` once `permitrack-email-worker` runs reliably (keeping `sync` only if standalone worker is unavailable), and evaluate `pbkdf2:sha256` / tuned `scrypt` vs Render CPU quota if 500-user simultaneous login bursts occur.
- **Expected Benefit:** Drops request tail latency on leave/OD/OTP mutations to `< 50 ms` locally (`< 150 ms` WAN) and decouples app uptime from Brevo HTTP slowness.
- **Implementation Risk:** Medium (queued mail requires active background worker lease monitoring).
- **Validation Method:** Burst login & concurrent leave submission latency test under `locust` / thread pool.

### BE-005 (High — Config / Startup / Storage): `validate_runtime()` Never Called, `MAIL_USE_TL` Typo & Ephemeral Local Storage
- **Category:** Reliability / Configuration Bug
- **Exact File & Function:** [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L190,L233-L275,L301), [backend/leave_app/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L21-L109)
- **Evidence:**
  1. `BaseConfig.validate_runtime(app)` (`config.py:233`) is never invoked in `create_app()`.
  2. Line `190` reads `MAIL_USE_TL = env_flag("MAIL_USE_TLS", True)` — missing final `S`! `MAIL_USE_TLS` is never configured on Flask-Mail.
  3. `ProductionConfig.STORAGE_BACKEND` defaults to `"local"` (`config.py:301`), storing proof uploads on Render's ephemeral container filesystem.
- **Root Cause:** Refactor left typo and validation helper unwired.
- **User Impact:** Production app silently runs with local ephemeral proof storage (files vanish on redeploy/hibernation), insecure defaults if env vars are missing, or broken SMTP TLS.
- **Proposed Solution:** Fix `MAIL_USE_TLS`, wire `validate_runtime(app)` inside `create_app()` for non-testing production boots (after logging/fixing existing validation string checks), and configure Supabase Storage / S3 / OCI bucket for production proofs.
- **Expected Benefit:** Prevents silent misconfiguration and permanent proof file loss on Render restarts.
- **Implementation Risk:** Medium (must ensure all Render env vars satisfy `validate_runtime` before enabling strict startup failure).
- **Validation Method:** Unit tests on `create_app()` with `ProductionConfig` + typo fix verification.

### BE-006 (Medium — API / Business Logic Bugs): Silent Failures & REST vs SSR Inconsistencies
- **Category:** Correctness / Data Integrity
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L851-L860,L901-L912,L1015,L1097-L1101,L1474-L1545,L1677,L1696,L1802-L1851,L1900,L1915), [workflows.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L242-L264,L341-L355,L361), [admin.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/admin.py#L90-L116)
- **Evidence:**
  1. `api_profile` (`api.py:1097-1101`): accesses `ac.year` on `profile_user.assigned_classes` (which is a list `ClassGroup` collection, not single object), throwing `AttributeError` caught silently and returning `"class_group_name": "N/A"` for all faculty.
  2. `api_create_od` (`api.py:864-912`): lacks role gate, omits `event_coordinator_id` and `AuditLog`/`send_email`, silently skips invalid proof uploads (`L903`), and `api_upload_od_proof` (`L1015`) assigns nonexistent `od.proof_uploaded_on`. `api_create_leave` (`L852`) also silently discards invalid proof upload errors.
  3. `submit_leave_request` (`workflows.py:341-355`) & `build_leave_conflict_snapshot` (`242-264`): check `PENDING, FACULTY_APPROVED, APPROVED` but omit `MENTOR_APPROVED`, allowing duplicate overlapping leave submissions after mentor approval.
  4. `api_admin_create_user` (`api.py:1502`): stores `""` (empty string) instead of `None` for empty student `register_number`, hitting `UniqueConstraint` `IntegrityError` (`500`) on the 2nd student without register number; omits role validation on `assign-hod`/`assign-faculty` (`api.py:1677, 1696`).
  5. `api_admin_review_leave` (`1802`) / `api_admin_review_od` (`1828`): skip `sync_attendance_for_approved_*`, `AuditLog`, and notification emails.
  6. `api_notifications` (`1900, 1915`): determines unread status via `applied_on > read_at` rather than `reviewed_on`.
  7. `_delete_user_related_records` (`admin.py:90-116`): deleting a Faculty/HOD deletes student `AttendanceRecord`, `Leave`, and `OD` rows they approved/marked instead of setting `NULL`/reassigning.
  8. `User.leave_balance` (`models.py:134`) is computed in `workflows.py:361` but never deducted or restored (`restore_balance` parameter ignored at `admin.py:60`).
- **Root Cause:** Divergent evolution of SSR handlers, `workflows.py`, and REST `api.py`.
- **User Impact:** Silent errors, lost audit trail, `500` crashes on duplicate empty `register_number`, and accidental cascade deletion of student records when removing staff.
- **Proposed Solution:** Unify `api.py` mutations through `services/workflows.py`, fix `assigned_classes` iteration, add `MENTOR_APPROVED` to overlap filter, normalize empty strings to `None`, return `400` on invalid proofs, and nullify `approved_by`/`marked_by` (or block staff deletion) instead of deleting student records.
- **Expected Benefit:** Eliminates `500`s, silent drops, and staff-deletion data loss.
- **Implementation Risk:** Medium (ensure existing test assertions stay aligned with expected validations).
- **Validation Method:** Full REST + workflow pytest regression coverage.

### BE-007 (Medium — SSR Performance & Email Worker Edge Cases): SSR N+1 Queries, Unscheduled Summary & Stuck `SENDING` Emails
- **Category:** Performance / Background Reliability
- **Exact File & Function:** [leaves.py:pending](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L86-L117), [ods.py:pending_od](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/ods.py#L107-L138), [main.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L83,L155-L188,L274-L306), [admin.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/admin.py#L173,L322,L374,L407,L440,L462,L555), [__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L113-L132), [emailing.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/emailing.py#L50-L62,L134,L158-L204), [scheduler.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/scheduler.py#L144-L263)
- **Evidence:**
  1. Legacy SSR routes (`leaves.pending`, `ods.pending_od`, `admin.py` views, `attendance.history`, `main.students_list`) still lack `joinedload`/`risk_context` (triggering `1 + 5N` / `3N` N+1 queries), and `__init__.py:115` runs `pending_counts_for_user` in `context_processor` on every SSR page.
  2. `emailing.py:134` polls `QUEUED`/`FAILED` only — rows stuck in `SENDING` after a worker crash never recover; `attempts >= max_retries` stays `FAILED` forever; `not mail_is_configured()` writes `.txt` files silently (`L50-62`).
  3. `scheduler.py:154, 162` queries `PENDING` for Faculty daily summary (should be `MENTOR_APPROVED`), and `run_scheduled_daily_summary` has no automatic timer/cron trigger in the app (manual CLI only).
  4. `auth.py:180-184, 250-254` forgot/verify OTP queries omit `func.lower(...)`, bypassing functional indexes `ix_user_lower_*`.
- **Root Cause:** Optimization pass focused on REST `api.py`, leaving legacy SSR templates unpatched and worker edge cases unguarded.
- **User Impact:** Slow SSR pages (if used), orphaned `SENDING` emails after container restarts, and wrong Faculty pending numbers in CLI summaries.
- **Proposed Solution:** Add stale-`SENDING` timeout reclamation (`updated_at`/`available_at`), terminal `DEAD` state or alert, fix `scheduler.py` Faculty `MENTOR_APPROVED` count, switch OTP queries to `func.lower(...)`, and patch or retire legacy SSR routes.
- **Expected Benefit:** Resilient background email processing and consistent indexed queries.
- **Implementation Risk:** Low.
- **Validation Method:** Concurrency + stuck-`SENDING` recovery tests and SQLite/PG18 query counters.
