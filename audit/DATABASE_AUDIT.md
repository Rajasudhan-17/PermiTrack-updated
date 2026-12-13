# DATABASE AUDIT — Schema, Migrations, Indexes, Queries & Pooling

**Database Engine:** Supabase PostgreSQL `17.6` (`wilbjxwwoituormvslxj`) + verified local benchmark on PostgreSQL `18`  
**Current Live Alembic Revision:** `e1f2a3b4c5d6` (`head`, verified over both Direct `:5432` and Pooler `:6543`)  
**Total Tables (`public`):** `13` (`12` ORM application tables + `alembic_version`)

---

## 1. Live Supabase Schema, Table Sizes & Scan Telemetry

Measured read-only directly against live Supabase (`PostgreSQL 17.6`):
- **Server Settings:** `max_connections = 60`, `shared_buffers = 224MB`, `work_mem = 2184kB`, `statement_timeout = 2min`, `idle_in_transaction_session_timeout = 0` (`pg_stat_activity` showed `8` idle, `1` active, `1` background).
- **Table Telemetry (`pg_stat_user_tables`):**
  - `user`: `live = 67`, `seq = 2,806`, `idx = 2,307`, total `272 kB` (`table 24 kB`, `indexes 208 kB`)
  - `api_token`: `live = 100`, `seq = 506`, `idx = 396`, total `120 kB`
  - `od`: `live = 1`, `seq = 392`, `idx = 1,233`, total `128 kB`
  - `leave`: `live = 1`, `seq = 372`, `idx = 1,310`, total `112 kB`
  - `audit_log`: `live = 32`, `seq = 210`, `idx = 93`, total `80 kB`
  - `attendance_record`: `live = 3`, `seq = 50`, `idx = 49`, total `80 kB`
  - `email_queue`: `live = 0`, `seq = 5`, **`idx = 669,846`** (`ix_email_queue_status_available_at` scanned ~670k times from historical polling loops)
  - `class_group` (`2`), `department` (`2`), `otp_token` (`4`), `login_attempt` (`6`), `worker_lease` (`1`), `alembic_version` (`1`).

---

## 2. Migration & Index Audit

### Alembic Chain & Live Parity
Linear chain verified cleanly (`upgrade` -> `downgrade` -> `re-upgrade` tested on PG18 and live `stamp 8e8cb37db266` -> `upgrade` verified on live Supabase):
`c0bc29e75c6d` -> ... -> `8e8cb37db266` -> `d4e5f6a7b8c9` -> `e1f2a3b4c5d6 (head)`.

### Verified 8 Performance Indexes & Duplicate Index Cleanup (`pg_indexes`)
All 8 indexes added by `d4e5f6a7b8c9` exist on live Supabase (`8 / 8`):
1. `ix_attendance_student_status` on `attendance_record (student_id, status)` *(note prompt's sample SQL used `attendance`; real table is `attendance_record`)*
2. `ix_leave_status_start_end` on `leave (status, start_date, end_date)`
3. `ix_od_event_coordinator_status` on `od (event_coordinator_id, status)` *(note prompt's sample SQL used `event_id, coordinator_id`; real column is `event_coordinator_id`)*
4. `ix_od_status_event_date` on `od (status, event_date)`
5. `ix_user_lower_email` on `"user" (lower((email)::text))`
6. `ix_user_lower_register_number` on `"user" (lower((register_number)::text))`
7. `ix_user_lower_username` on `"user" (lower((username)::text))`
8. `ix_user_mentor_id` on `"user" (mentor_id)`

Both redundant indexes (`ix_api_token_hashed_token`, `ix_attendance_student_date`) were dropped cleanly while preserving unique backing indexes `api_token_hashed_token_key` and `uq_attendance_student_date`.

---

## 3. Database Findings

### DB-001 (Critical — Schema Defect): `OD.status VARCHAR(20)` Overflows on `EVENT_COORDINATOR_APPROVED` (`26` Chars)
- **Category:** Schema / Data Integrity
- **Exact File & Function:** [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L225) (`OD.status`) & [workflows.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L523) (`apply_od_review`)
- **Evidence:** `models.py:225` defines `OD.status = db.Column(db.String(20), ...)` (matching live Postgres `VARCHAR(20)`), whereas `RequestStatus.EVENT_COORDINATOR_APPROVED.value` (`"EVENT_COORDINATOR_APPROVED"`) is **26 characters** (`Leave.status` at `models.py:189` is `VARCHAR(30)`, `OD.status` was missed!).
- **Root Cause:** Column width mismatch (`VARCHAR(20)` vs `26`-char enum string; `Leave` was widened to `String(30)` in migration `ffab3e36b707` while `OD` remained `String(20)`).
- **User Impact:** PostgreSQL raises `StringDataRightTruncation` (`DataError`) whenever an Event Coordinator approves any OD request, failing silently with a generic error message (`workflows.py:617`).
- **Proposed Solution:** Create an Alembic migration widening `od.status` from `VARCHAR(20)` to `VARCHAR(30)` (`ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30)`).
- **Expected Benefit:** Enables Event Coordinator OD approvals to persist without PostgreSQL truncation crashes.
- **Implementation Risk:** Very low (widening `VARCHAR(20) -> VARCHAR(30)` requires minimal lock and preserves all existing data).
- **Validation Method:** Execute Event Coordinator OD approval test directly against PostgreSQL 18.

### DB-002 (High — Data Growth & Lock Hygiene): Unbounded `api_token`, `otp_token` & `audit_log` Accumulation; Missing `created_at`/TTL Cleanup
- **Category:** Database Storage / Maintenance / Indexing
- **Exact File & Function:** [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L318-L333) (`APIToken`), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L148-L169) (`api_logout`), [audit.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/audit.py)
- **Evidence:** `api_token` already has `100` live rows vs only `67` users (`api_token` total size `120 kB`, larger than `leave` or `od`), because logins append rows and `api_logout` only flips `is_revoked=True` without ever deleting expired/revoked rows. Meanwhile, `api_login` mutates `User.api_token` + `User.token_expires_at` (`api.py:126-127`), unnecessarily bumping `User.version_id` (`optimistic lock`) on every login.
- **Root Cause:** No scheduled cleanup job for expired `api_token`, `otp_token`, or `login_attempt` rows, and legacy columns still written alongside `APIToken`.
- **User Impact:** Dead token bloat over months, slower token table scans, and avoidable `StaleDataError` collisions when users log in concurrently with profile/leave updates.
- **Proposed Solution:** Add periodic cleanup of expired/revoked `api_token` and expired `otp_token` rows (piggybacked safely on existing worker/CLI task with `worker_lease`), and stop mutating legacy `User.api_token` on modern multi-device logins once legacy tokens are phased out.
- **Expected Benefit:** Keeps `api_token` tiny in PostgreSQL shared buffers (`224 MB`) and prevents spurious `User.version_id` lock conflicts.
- **Implementation Risk:** Low (ensure only expired/revoked tokens older than grace period are purged).
- **Validation Method:** Test token expiry cleanup and concurrent login + profile update without `StaleDataError`.

### DB-003 (Medium — Missing Index / Non-Sargable Queries): `api_forgot_password` / `api_verify_otp` Bypass Functional Indexes; Missing `audit_log` Target Composite Index
- **Category:** Query Performance / Indexing
- **Exact File & Function:** [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L180-L184,L250-L254,L2046-L2049), [auth.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/auth.py#L90)
- **Evidence:**
  1. `find_user_for_login()` (`auth_security.py:17-23`) uses `func.lower(...)` to hit `ix_user_lower_username`, `ix_user_lower_email`, and `ix_user_lower_register_number` (PG18 `BitmapOr` `0.314 ms`). However, `api_forgot_password`, `api_verify_otp`, and `auth.forgot_password` filter on raw `User.email == identifier.lower() | User.username == identifier | User.register_number == identifier`, missing `ix_user_lower_*` and forcing sequential/case-sensitive mismatches.
  2. `api_notifications` (`api.py:2046-2049`) runs `(AuditLog.actor_id == uid) | ((AuditLog.target_type == 'User') & (AuditLog.target_id == uid)) ORDER BY timestamp DESC LIMIT 5` — `audit_log` indexes `actor_id`, `timestamp`, and `action`, **not** `(target_type, target_id, timestamp)` (at current `32` rows this is negligible; only add if `audit_log` exceeds `10,000+` rows, since write overhead per audited action would increase otherwise).
  3. Notice `user` table currently has `8` indexes totaling `208 kB` (`8.6x` its `24 kB` heap size at `67` rows); **do not add further indexes to `user` without scale justification**.
- **Root Cause:** Inconsistent query refactoring between login helper and OTP lookup handlers.
- **User Impact:** Case-sensitive username/register-number lookup failures on password reset and suboptimal query plans on large user tables.
- **Proposed Solution:** Reuse `find_user_for_login(identifier)` inside `api_forgot_password`, `api_verify_otp`, and `auth.forgot_password` (no new indexes needed!).
- **Expected Benefit:** Reuses existing functional indexes and fixes case-insensitive OTP lookup.
- **Implementation Risk:** Low.
- **Validation Method:** `EXPLAIN (ANALYZE, BUFFERS)` on PG18 + unit test for mixed-case username OTP reset.

### DB-004 (Medium — Schema Hygiene & Startup Drift): Legacy `ck_user_leave_balance_non_negative` & Unindexed FK Checks
- **Category:** Schema Consistency / Pooling & Locks
- **Exact File & Function:** Live Supabase `user` table vs [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py#L82-L140), [__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L85-L106)
- **Evidence:**
  1. Live Supabase `"user"` carries legacy check constraint `ck_user_leave_balance_non_negative` (`leave_balance >= 0`) not declared in `models.py` (harmless, since `leave_balance` is never decremented).
  2. Foreign keys without dedicated B-tree indexes: `leave.requested_by` is covered by composite `(requested_by, status)`, `od.requested_by` by `(requested_by, status)`, `attendance_record.marked_by` has no index (only matters when deleting staff via `_delete_user_related_records`, which sequentially scans `attendance_record`, `leave`, `od`).
  3. `idle_in_transaction_session_timeout = 0` on Supabase (default), meaning a hung Python worker holding an uncommitted transaction would block locks indefinitely; however, `worker_lease` + `FOR UPDATE SKIP LOCKED` commit before external network I/O (`emailing.py:182`), and Transaction Pooler (`:6543`) compatibility (`TLSv1.3`, `INSERT`/rollback, 8-thread concurrency, `checkedout=0`) passed cleanly.
- **Root Cause:** Historical `db.create_all()` + unindexed staff-audit FKs.
- **User Impact:** Minimal at current row counts; staff deletion scans `attendance_record` sequentially if table grows large.
- **Proposed Solution:** Sync `CheckConstraint("leave_balance >= 0", name="ck_user_leave_balance_non_negative")` into `User.__table_args__` (or leave intact without dropping live DB constraints), keep `AUTO_CREATE_TABLES=false` in production, and avoid unneeded extra write indexes on `attendance_record` unless `marked_by` deletion becomes frequent.
- **Expected Benefit:** `100%` model-to-DB constraint parity.
- **Implementation Risk:** Very low.
- **Validation Method:** Alembic `--autogenerate` dry-run comparison returning empty diff.
