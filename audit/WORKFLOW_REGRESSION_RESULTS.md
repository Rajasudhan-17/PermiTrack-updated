# PermiTrack — Workflow & Reliability Regression Results

**Branch:** `hardening/permitrack-audit-remediation`  
**Commits Covered:** `25dc220` (Phase 2), `2753f3a` (Phase 3), `7e841b9` (Phase 4)  
**Test Suites Executed After Final Code Edit (`7e841b9`):**
- Backend `pytest`: **58 passed**, 14 warnings (`54.44s`)
- Root `pytest`: **58 passed**, 14 warnings (`55.28s`)
- Frontend `Vitest`: **4 passed** (`5.50s`, `src/tests/app.smoke.test.tsx`)
- Temporary Local PostgreSQL 18 Benchmark: **21/21** live PG18 API & 4-stage OD review assertions passed (`500` students, `1,000` leaves, `1,000` ODs, `5,000` attendance rows).

---

## 1. Workflow & Reliability Findings Resolved

| Finding / Defect | Root Cause Addressed | Code Change (`backend/` + Root & `frontend/` + `src/`) | Verification Test(s) |
| :--- | :--- | :--- | :--- |
| **`DB-001` — `OD.status VARCHAR(20)` Truncation** | `"EVENT_COORDINATOR_APPROVED"` (`26` chars) exceeded `OD.status` (`20` chars) on PostgreSQL. | Widened `OD.status` to `db.String(30)` in `leave_app/models.py` and created reversible migration `f1a2b3c4d5e6_widen_od_status_varchar30.py` (`down_revision = "e1f2a3b4c5d6"`, guarded downgrade). **Migration NOT executed against Supabase production.** | `test_db_001_od_status_column_and_offline_migration_sql` + local PG18 `POST /api/v1/ods/<id>/review` (`status=200`, `'EVENT_COORDINATOR_APPROVED'`) |
| **`BE-001` / `WF-001` — Missing REST OD Review & Coordinator Parity** | Frontend `odApi.reviewOd()` called `/api/v1/ods/<id>/review` which did not exist (`404`); `api_create_od` omitted student role gate, `event_coordinator_id` validation, audit logs, and notification emails. | Added `POST /api/v1/ods/<int:od_id>/review` delegating to `apply_od_review()`; tightened `api_create_od` role gate, coordinator validation, audit logging, and email dispatch (`api.py`). | `test_be_001_od_review_api_full_four_stage_approval_and_attendance_sync`, `test_be_001_od_review_authorization_and_transition_guards`, `test_od_approval_workflow`, `test_od_rejection_workflow` |
| **`BE-003` — Leave Overlap Check Gap** | `submit_leave_request` & `build_leave_conflict_snapshot` checked `PENDING`, `FACULTY_APPROVED`, `APPROVED` but omitted `MENTOR_APPROVED`. | Added `RequestStatus.MENTOR_APPROVED.value` to both overlap queries in `leave_app/services/workflows.py`. | `test_be_003_leave_overlap_includes_mentor_approved` |
| **`BE-004` — Email Worker Orphaned `SENDING` & Infinite Retries** | Rows left in `SENDING` by mid-send worker crashes never recovered; failed rows with `attempts >= max_retries` stayed queryable. | Added `recover_orphaned_sending_emails()` (reclaiming rows whose `available_at <= now` after `EMAIL_SENDING_LEASE_MINUTES`) and enforced `attempts < max_retries` in `_claim_due_emails` (`emailing.py`), plus raising explicit `RuntimeError` if mail is unconfigured in production (`APP_ENV=production`). | `test_be_004_email_queue_orphan_recovery_and_retry_cap`, `test_process_email_queue_concurrency`, `test_email_worker_single_leader_and_postgres_leases` |
| **`BE-005` — Config `MAIL_USE_TL` Typo & Silent Proof Drop** | `config.py` misspelled `MAIL_USE_TLS` as `MAIL_USE_TL`; `api_create_leave` silently ignored invalid proof upload errors. | Fixed `MAIL_USE_TLS` in `config.py`; updated `api_create_leave` to reject invalid proofs with HTTP `400` cleanly before persisting (`api.py`). | `test_be_005_invalid_leave_proof_returns_400` |
| **`BE-006` — Unsafe Staff Deletion & Faculty Daily Summary** | `_delete_user_related_records` deleted student `AttendanceRecord`, `Leave`, and `OD` rows linked to removed staff; `queue_daily_summary_emails` queried `PENDING` instead of `MENTOR_APPROVED` for Faculty. | Updated `_delete_user_related_records(user, fallback_marker_id=...)` in `admin.py` & `api.py` to nullify nullable reviewer/approver FKs and reassign `AttendanceRecord.marked_by` (`NOT NULL`) to the deleting admin (`fallback_marker_id`) when deleting staff, preserving student records; updated Faculty daily summary filter to `MENTOR_APPROVED` (`scheduler.py`). | `test_safe_staff_deletion_preserves_student_records`, `test_delete_user_with_dependencies`, `test_scheduler_daily_summary_queries_mentor_approved_for_faculty` |
| **`DB-002` — Unbounded Expired Auth Artifacts** | `api_token` and `otp_token` accumulated expired/revoked rows indefinitely. | Added `purge_expired_auth_artifacts()` & leased `run_scheduled_auth_cleanup()` in `scheduler.py` (invoked safely during worker maintenance without affecting active sessions). | `test_expired_token_and_otp_cleanup` |
| **`FE-007` & `FE-009` — Quick Modal Upload, Broken Reports & SPA Resilience** | `StudentDashboard` Quick Apply modals dropped `<FileUpload>` files (`onFileSelect` missing); `/admin/reports` pointed to cookie SSR link; no `ErrorBoundary`; listener/timer churn & missing `AbortController`. | Wired `onFileSelect` in `StudentDashboard.tsx`, switched reports to authenticated Blob fetch (`GET /api/v1/admin/reports`), wrapped `<App />` in `<ErrorBoundary>`, stabilized listener/timer refs (`Modal`, `Toast`, `MobileDrawer`), added `AbortController` (`StudentDetailModal`, `FacultyAttendancePage`), and added Vitest smoke suite + removed dead `AppLayout.tsx`/`AttendancePage.tsx`/`@vercel/analytics`. | `frontend/src/tests/app.smoke.test.tsx` (`4 passed`: deduplicated notifications, paginated student detail single fetch, `ErrorBoundary` fallback, `LoginPage` error UI), `test_fe_009_authenticated_admin_reports_api_and_csv_sanitization` |

---

## 2. Full End-to-End 4-Stage OD Workflow Verified

Verified in both SQLite (`pytest`) and live temporary PostgreSQL 18 (`22.06 ms`, `db=6.27 ms`):
1. Student submits `POST /api/v1/ods` -> `201 Created`, status `PENDING`, `event_coordinator_id` validated, `AuditLog` + email notification queued.
2. Event Coordinator approves `POST /api/v1/ods/<id>/review` -> `200 OK`, status **`EVENT_COORDINATOR_APPROVED`** (`26` characters persisted safely in `VARCHAR(30)`).
3. Assigned Mentor approves `POST /api/v1/ods/<id>/review` -> `200 OK`, status `MENTOR_APPROVED`.
4. Assigned Class Faculty approves `POST /api/v1/ods/<id>/review` -> `200 OK`, status `FACULTY_APPROVED`.
5. Department HOD approves `POST /api/v1/ods/<id>/review` -> `200 OK`, status `APPROVED`, atomically syncing `AttendanceRecord` (`OD`) for `event_date`.
6. Cross-cohort/wrong-stage/wrong-role actors receive `403` / `400`.
