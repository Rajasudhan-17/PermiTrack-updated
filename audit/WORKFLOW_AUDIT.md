# WORKFLOW AUDIT — End-to-End Trace Across All Roles

---

## 1. Student Workflows

### S1. Login & Session Bootstrap
1. **Frontend Component:** `LoginPage.tsx` (`handleLoginSubmit`) -> `App.tsx` (`handleLoginSuccess`, `initAuth`)
2. **API Endpoint:** `POST /api/v1/auth/login` -> `GET /api/v1/profile` (+ 2x `GET /api/v1/notifications` from `Navbar`)
3. **Backend Functions:** `api_login` (`api.py:91`) -> `find_user_for_login` (`auth_security.py:11`), `User.check_password` (`models.py:155`), `api_profile` (`api.py:1040`)
4. **DB Queries & Tables:** `login_attempt` (rate limit), `user` (lookup via `ix_user_lower_*`), `api_token` (insert), `user` (legacy column update + `version_id`), then `api_token JOIN user` + `department`/`class_group`/`mentor`/`faculty` + scalar subqueries (`leave`, `od`) + `attendance_record`
5. **Payload:** `{token, user: {id, username, full_name, role}}`, followed by Profile JSON
6. **Bottlenecks & Failure Scenarios:** `scrypt` verification takes `~230 ms` CPU; `App.tsx` blocks whole screen until `/profile` completes; blocked users receive a token at login and only fail `401` on next request (`SEC-009`); `User.check_password` allows hash-as-password (`SEC-001`).

### S2. Student Dashboard
1. **Frontend Component:** `StudentDashboard.tsx` (`loadDashboardData`)
2. **API Endpoint:** `Promise.all` of `/profile`, `/leaves`, `/ods`, `/notifications`, `/dashboard`
3. **Backend Functions:** `api_profile`, `api_leaves`, `api_ods`, `api_notifications`, `api_dashboard`
4. **DB Queries & Tables:** `user`, `leave`, `od`, `attendance_record`, `audit_log` (total `~18` SQL queries across the `5` requests + `2` `NotificationMenu` calls!)
5. **Payload:** Profile, full unbounded leaves/OD arrays, notifications list, dashboard summary + attendance stats
6. **Bottlenecks & Failure Scenarios:** Duplicate `/profile` and `3x` `/notifications` calls; flashes `0` metrics while loading; Quick Apply modal `<FileUpload>` lacks `onFileSelect` (attachments lost silently).

### S3. Leave Application & Proof Upload
1. **Frontend Component:** `ApplyLeavePage.tsx` (or `StudentDashboard.tsx` modal) -> `MyLeavesPage.tsx`
2. **API Endpoint:** `POST /api/v1/leaves`, `POST /api/v1/leaves/{id}/proof`, `GET /api/v1/leaves`, `GET /api/v1/leaves/{id}/proof?token=...`
3. **Backend Functions:** `api_create_leave` (`api.py:812`) -> `submit_leave_request` (`workflows.py:331`), `save_uploaded_file` (`uploads.py:153`)
4. **DB Queries & Tables:** `lock_user` (`SELECT ... FOR UPDATE`), `leave` overlap check, `INSERT leave`, `INSERT audit_log`, `send_email` (sync Brevo or `email_queue`)
5. **Payload:** `201 {message, leave_id}`
6. **Bottlenecks & Failure Scenarios:** Overlap check omits `MENTOR_APPROVED` leaves (`workflows.py:343-349`); invalid proof errors are silently dropped (`api.py:852`); sync mail adds up to 15s latency risk; local Render disk loses proofs on restart; `?token=` query leaks bearer token (`SEC-008`).

### S4. OD Application & Proof Upload
1. **Frontend Component:** `ApplyOdPage.tsx` (or `StudentDashboard.tsx` modal) -> `MyOdsPage.tsx`
2. **API Endpoint:** `POST /api/v1/ods`, `POST /api/v1/ods/{id}/proof`, `GET /api/v1/ods/{id}/proof?token=...`
3. **Backend Functions:** `api_create_od` (`api.py:864`), `api_upload_od_proof` (`api.py:988`), `api_od_proof` (`api.py:970`)
4. **DB Queries & Tables:** `INSERT od`, `attendance_record` (`od_id IS NULL` direct ODs merged in `GET /api/v1/ods`)
5. **Payload:** `201 {message, od_id}`
6. **Bottlenecks & Failure Scenarios:** `api_create_od` omits role gate, `event_coordinator_id`, `AuditLog`, and notification email; `api_od_proof` lacks auth check (`SEC-002` IDOR); `api_upload_od_proof` assigns nonexistent `od.proof_uploaded_on`.

---

## 2. Faculty, Mentor & Event Coordinator Workflows

### F1 / M1. Role Dashboards & Role Switching
1. **Frontend Component:** `FacultyDashboard.tsx`, `MentorDashboard.tsx`, `UserMenu.tsx` / `MobileDrawer.tsx` (`App.tsx:handleRoleSwitch`)
2. **API Endpoint:** `GET /api/v1/students`, `GET /api/v1/pending`, `POST /api/v1/auth/switch-role`
3. **Backend Functions:** `api_students` (`api.py:451`), `api_pending` (`api.py:690`), `api_switch_role` (`api.py:282`)
4. **DB Queries & Tables:** `user`, `class_group`, `attendance_record` (grouped), `leave` (grouped), `od` (grouped), plus `build_risk_context` bulk aggregates
5. **Payload:** Roster array + full pending leaves/ODs with risk scores
6. **Bottlenecks & Failure Scenarios:** Dashboards fetch full `/pending` payload merely for `.length`; unpaginated `/students` returns up to `165 KB` (`500` students); `api_students` falls back globally if staff has 0 assigned students (`SEC-003`); `handleRoleSwitch` updates UI role even if API call fails.

### F2 / M2. Pending Approvals & Reviews (Leaves & ODs)
1. **Frontend Component:** `PendingApprovalsPage.tsx` (`PendingApprovalsPage` + `StudentDetailModal`)
2. **API Endpoint:** `GET /api/v1/pending`, `POST /api/v1/leaves/{id}/review`, `POST /api/v1/ods/{id}/review` (frontend `od.ts`)
3. **Backend Functions:** `api_pending` (`api.py:690`), `api_review_leave` (`api.py:1021`) -> `apply_leave_review` (`workflows.py:386`) -> `sync_attendance_for_approved_leave`
4. **DB Queries & Tables:** `leave`, `od`, `user`, `class_group`, `attendance_record`, `audit_log`, `email_queue`
5. **Payload:** `{pending_leaves, pending_ods}`
6. **Bottlenecks & Failure Scenarios:** **CRITICAL — `POST /api/v1/ods/<id>/review` DOES NOT EXIST in `api.py` (`404` on non-admin OD reviews!)**; **CRITICAL — `OD.status VARCHAR(20)` overflows on `EVENT_COORDINATOR_APPROVED` (`26` chars) in Postgres (`DB-001`)**; Mentors can bypass Event Coordinator (`workflows.py:79`); `api_student_detail` lacks ownership check (`SEC-003`).

### F3. Class Attendance Sheet & Marking
1. **Frontend Component:** `FacultyAttendancePage.tsx` (`useEffect` waterfall)
2. **API Endpoint:** `GET /api/v1/attendance` -> `GET /api/v1/attendance/sheet?class_id=...&date=...` -> `POST /api/v1/attendance/mark`
3. **Backend Functions:** `api_attendance`, `api_attendance_sheet`, `api_attendance_mark` -> `get_attendance_sheet`, `save_attendance_sheet` (`services/attendance.py`)
4. **DB Queries & Tables:** `class_group`, `user`, `attendance_record`, `leave`, `od` (`5–6` queries total cleanly!)
5. **Payload:** Class list, sheet array with `is_auto` prefill flags (`APPROVED` leaves/ODs auto-detected)
6. **Bottlenecks & Failure Scenarios:** Waterfall `getClassGroups` before `getAttendanceSheet`; missing `AbortController`; SSR `attendance.py` omits cohort ownership check (`SEC-003`).

---

## 3. HOD Workflows

### H1. Department Dashboard, Roster & Approvals
1. **Frontend Component:** `HodDashboard.tsx`, `StudentsListPage.tsx`, `PendingApprovalsPage.tsx`
2. **API Endpoint:** `GET /api/v1/students`, `GET /api/v1/pending`, `POST /api/v1/leaves/{id}/review`
3. **Backend Functions:** `api_students`, `api_pending`, `api_review_leave` (`apply_leave_review` -> `is_hod_for_user` -> final `APPROVED` + bulk `sync_attendance_for_approved_leave`)
4. **DB Queries & Tables:** `department`, `user`, `leave`, `od`, `attendance_record` (`uq_attendance_student_date` upsert)
5. **Payload:** Department roster + `FACULTY_APPROVED` pending items
6. **Bottlenecks & Failure Scenarios:** `App.tsx:134` authorizes `hod` on `/attendance` while `Navbar.tsx:218` hides the nav link; HOD OD approval via REST SPA hits `404` (`BE-001`).

---

## 4. Admin Workflows

### A1. Admin Control Center (Users, Departments, Classes, Assignments, Leaves, ODs, Audit Logs, Reports)
1. **Frontend Component:** `AdminPage.tsx` (1,073-line single component across 7 tabs)
2. **API Endpoint:** `Promise.all` across `/admin/{stats,users,departments,classes,all-leaves,all-ods,audit-logs}` + `POST/DELETE /admin/...` + `<a href="/admin/reports?format=csv|pdf">`
3. **Backend Functions:** `api_admin_*` (`api.py:1398-1871`), `admin.reports` (`admin.py:477`) -> `query_report_rows` / `csv_response_content` / `pdf_response_content` (`services/reports.py`)
4. **DB Queries & Tables:** All `12` tables
5. **Payload:** `stats` (`80 B`), `audit-logs` (`~6 KB` capped at 100), `users`/`all-leaves`/`all-ods` (`131–176 KB` each at 500–1k rows!)
6. **Bottlenecks & Failure Scenarios:**
   - **Frontend mutation refetch storm:** Every mutation triggers all `7` admin GET requests.
   - **Broken SPA report downloads:** `<a href="/admin/reports">` lacks `/api/v1` and bearer token, intercepted by Vercel SPA rewrite (`vercel.json`).
   - **Staff deletion destroys student records:** `_delete_user_related_records` deletes `Leave`/`OD`/`AttendanceRecord` referencing the deleted staff member!
   - **Empty `register_number` crash:** Creating a 2nd student without `register_number` stores `""` -> PostgreSQL `UniqueConstraint` `500`.
   - **Invalid role assignments:** `assign-hod` allows `FACULTY`; `assign-faculty` allows `MENTOR`/`HOD` (`workflows.py` checks subsequently fail).
   - **Admin override skips sync & audit:** `api_admin_review_leave`/`od` skip `sync_attendance_for_approved_*`, email, and `AuditLog`.
