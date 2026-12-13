# PermiTrack — Complete SQL Schema & Query Reference

> **Scope**: Authoritative SQL reference for the PermiTrack Leave, On-Duty (OD), and Attendance Management System, derived directly from the active production backend ([backend/leave_app/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app)), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py), and [backend/migrations/versions/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations/versions).
>
> **Dialect Note**: Production runs on **PostgreSQL (Supabase)** via `psycopg2-binary` (deployed on Render with `rootDir: backend`). Because `user` is a reserved keyword in PostgreSQL, SQLAlchemy quotes the table identifier as `"user"`. Development and automated tests default to **SQLite** (`instance/app.db` / `:memory:`), and **MySQL** (`PyMySQL`) is also supported via `MYSQL_*` environment variables.

---

## Table of Contents

1. [Database Architecture & Configuration](#1-database-architecture--configuration)
2. [Entity-Relationship Diagram & Table Inventory](#2-entity-relationship-diagram--table-inventory)
3. [Complete SQL Schema (DDL)](#3-complete-sql-schema-ddl)
   - [3.1 PostgreSQL `CREATE TABLE`, Constraints & Indexes](#31-postgresql-create-table-constraints--indexes)
   - [3.2 Circular Foreign Keys (`ALTER TABLE`)](#32-circular-foreign-keys-alter-table)
   - [3.3 Startup Auto-Migration DDL](#33-startup-auto-migration-ddl)
   - [3.4 Alembic Migration History](#34-alembic-migration-history)
   - [3.5 Enum & Check Constraint Values](#35-enum--check-constraint-values)
4. [Complete Application SQL Query Catalog](#4-complete-application-sql-query-catalog)
   - [4.1 Health Check & Session User Loader](#41-health-check--session-user-loader)
   - [4.2 Authentication, Multi-Identifier Login, API Tokens, OTP & Rate Limiting](#42-authentication-multi-identifier-login-api-tokens-otp--rate-limiting)
   - [4.3 Dashboards & Pending Approval Counts](#43-dashboards--pending-approval-counts)
   - [4.4 Profile & Notifications](#44-profile--notifications)
   - [4.5 Leave Workflow (Apply, Lock, Conflicts, Risk Scoring, Proofs, Review)](#45-leave-workflow-apply-lock-conflicts-risk-scoring-proofs-review)
   - [4.6 On-Duty (OD) Workflow (Apply, Lock, Risk Scoring, Review, CSV Import)](#46-on-duty-od-workflow-apply-lock-risk-scoring-review-csv-import)
   - [4.7 Attendance Management & Approval Sync](#47-attendance-management--approval-sync)
   - [4.8 Student Directory, History & Account Blocking](#48-student-directory-history--account-blocking)
   - [4.9 Admin Operations (Stats, Users, Cascade Delete, Departments, Classes, Reports, Audit Logs)](#49-admin-operations-stats-users-cascade-delete-departments-classes-reports-audit-logs)
   - [4.10 Email Queue & Background Scheduler](#410-email-queue--background-scheduler)
   - [4.11 Database Seeding & CLI Initialization](#411-database-seeding--cli-initialization)
5. [Concurrency Control, Caching & Implementation Notes](#5-concurrency-control-caching--implementation-notes)

---

## 1. Database Architecture & Configuration

Database connection and pooling behavior are defined in [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py#L35-L100):

| Setting / Behavior | Production (`postgresql`) | Local Development (`sqlite`) | Automated Tests (`TestConfig`) |
| :--- | :--- | :--- | :--- |
| **Connection URI** | `DATABASE_URL` (`postgres://` normalized to `postgresql://`, or `mysql+pymysql://` if `MYSQL_DATABASE` is set) | `sqlite:///instance/app.db` (or `/tmp/instance/app.db` on Vercel) | `TEST_DATABASE_URL` or `sqlite:///:memory:` |
| **Driver** | `psycopg2-binary==2.9.9` (`PyMySQL==1.1.2` for MySQL) | Python built-in `sqlite3` | Python built-in `sqlite3` |
| **Engine Pool Options** | `pool_pre_ping=True`, `pool_recycle=300` (PgBouncer `:6543`) / `1800` (direct), `pool_size=5`, `max_overflow=10`, `pool_timeout=30` | `pool_pre_ping=True`, `check_same_thread=False` | `pool_pre_ping=True`, `check_same_thread=False` |
| **Row Locking & Coordination** | `SELECT ... FOR UPDATE` (`FOR UPDATE SKIP LOCKED` on `email_queue`) + `worker_lease` distributed locks | Disabled (`dialect.name == "sqlite"`) | Disabled (`dialect.name == "sqlite"`) |
| **Schema Bootstrapping** | Alembic migrations (`flask db upgrade`); optional `db.create_all()` when `AUTO_CREATE_TABLES=True` | Same when `AUTO_CREATE_TABLES=True` | Managed by test fixtures |

### PostgreSQL-Only Runtime & Coordination Layer
PermiTrack runs directly against Supabase PostgreSQL without any external cache broker:

- **Token Authentication (`token_required`)**: Resolves `APIToken` (joined with `User`) via the unique index on `hashed_token`, with a legacy `User.api_token` fallback.
- **Aggregated Endpoints**: `api_dashboard`, `api_profile`, `api_students`, `api_admin_stats`, `api_admin_departments`, and `api_admin_classes` execute single-pass grouped/scalar SQL aggregations directly against PostgreSQL so data is always fresh.
- **Distributed Worker & Scheduler Leases (`worker_lease`)**: `acquire_distributed_lease()` and `run_email_worker_loop()` coordinate background email processing and scheduled daily summaries across instances using atomic row leases on PostgreSQL (compatible with PgBouncer transaction pooling on port `6543`).

---

## 2. Entity-Relationship Diagram & Table Inventory

PermiTrack uses **11 relational tables** defined in [backend/leave_app/models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py):

```mermaid
erDiagram
    department {
        int id PK
        varchar name UK
        int hod_id FK
    }
    class_group {
        int id PK
        int year
        varchar section
        int department_id FK
        int faculty_id FK
    }
    user {
        int id PK
        varchar username UK
        varchar email UK
        varchar password_hash
        varchar full_name
        varchar role
        int faculty_id FK
        int mentor_id FK
        int department_id FK
        int class_group_id FK
        varchar register_number UK
        date date_of_birth
        varchar father_name
        int leave_balance
        int version_id
        boolean is_blocked
        varchar api_token UK
        timestamp token_expires_at
        timestamp notifications_read_at
    }
    leave {
        int id PK
        int requested_by FK
        int approved_by FK
        date start_date
        date end_date
        text reason
        boolean is_emergency
        varchar proof_filename
        varchar proof_mimetype
        timestamp proof_uploaded_on
        varchar status
        timestamp applied_on
        text review_comment
        timestamp reviewed_on
        int version_id
    }
    od {
        int id PK
        int requested_by FK
        int approved_by FK
        date event_date
        text reason
        varchar proof_filename
        varchar proof_mimetype
        varchar status
        int faculty_id FK
        int event_coordinator_id FK
        timestamp applied_on
        text review_comment
        timestamp reviewed_on
        int version_id
    }
    attendance_record {
        int id PK
        int student_id FK
        int class_group_id FK
        date date
        varchar status
        text reason
        int leave_id FK
        int od_id FK
        int marked_by FK
        timestamp marked_on
    }
    api_token {
        int id PK
        int user_id FK
        varchar hashed_token UK
        timestamp created_at
        timestamp expires_at
        boolean is_revoked
    }
    otp_token {
        int id PK
        int user_id FK
        varchar otp
        timestamp created_at
        timestamp expires_at
        boolean is_used
    }
    audit_log {
        int id PK
        timestamp timestamp
        int actor_id FK
        varchar action
        varchar target_type
        int target_id
        varchar ip_address
        text details
    }
    email_queue {
        int id PK
        varchar subject
        text recipients
        text body
        varchar status
        int attempts
        text last_error
        timestamp available_at
        timestamp created_at
        timestamp sent_at
    }
    login_attempt {
        varchar key PK
        varchar username
        varchar ip_address
        int attempt_count
        timestamp window_started_at
        timestamp last_attempt_at
        timestamp locked_until
    }

    department ||--o{ class_group : "has classes"
    department ||--o{ user : "has members"
    user ||--o| department : "hod_of"
    class_group ||--o{ user : "enrolls students"
    user ||--o| class_group : "assigned faculty"
    user ||--o{ user : "faculty advises"
    user ||--o{ user : "mentor advises"
    user ||--o{ leave : "requests"
    user ||--o{ leave : "reviews"
    user ||--o{ od : "requests"
    user ||--o{ od : "approves"
    user ||--o{ od : "faculty reviews"
    user ||--o{ od : "coordinator reviews"
    user ||--o{ attendance_record : "student attendance"
    user ||--o{ attendance_record : "marked_by"
    class_group ||--o{ attendance_record : "class attendance"
    leave ||--o{ attendance_record : "links leave"
    od ||--o{ attendance_record : "links od"
    user ||--o{ api_token : "owns tokens"
    user ||--o{ otp_token : "owns OTPs"
    user ||--o{ audit_log : "actor"
```

### Table Summary

| # | Table | Model Class | Purpose |
| :---: | :--- | :--- | :--- |
| 1 | `department` | `Department` | Academic departments and assigned HOD (`hod_id`). |
| 2 | `class_group` | `ClassGroup` | Academic cohorts identified by `(department_id, year, section)` and assigned class faculty. |
| 3 | `"user"` | `User` | All portal accounts (`student`, `mentor`, `faculty`, `hod`, `event_coordinator`, `admin`), academic links, legacy token fields, and optimistic lock version. |
| 4 | `leave` | `Leave` | Multi-day leave applications, emergency flag, proof metadata, workflow status, and optimistic lock version. |
| 5 | `od` | `OD` | Single-day On-Duty applications, event coordinator/faculty assignment, proof metadata, workflow status, and optimistic lock version. |
| 6 | `attendance_record` | `AttendanceRecord` | Per-student per-day attendance (`PRESENT`, `ABSENT`, `LEAVE`, `OD`) with unique `(student_id, date)` constraint. |
| 7 | `api_token` | `APIToken` | Multi-device SHA-256 hashed Bearer tokens (`X-API-Token`) with expiration and revocation status. |
| 8 | `otp_token` | `OTPToken` | 6-digit password reset OTP tokens with 10-minute expiration and single-use flag. |
| 9 | `email_queue` | `EmailQueue` | Asynchronous/fallback persistent notification queue with retry backoff timestamps. |
| 10 | `login_attempt` | `LoginAttempt` | Persistent brute-force lockout counters for login (`username|ip`) and OTP verification (`otp|email|ip`). |
| 11 | `audit_log` | `AuditLog` | Structured security and workflow audit trail (`LOGIN_SUCCESS`, `LEAVE_REVIEW_APPROVE`, `OD_REQUESTED`, etc.). |

---

## 3. Complete SQL Schema (DDL)

### 3.1 PostgreSQL `CREATE TABLE`, Constraints & Indexes

Below is the exact PostgreSQL DDL compiled directly from SQLAlchemy `db.metadata` in [backend/leave_app/models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py):

```sql
-- 1. Department
CREATE TABLE department (
    id SERIAL NOT NULL,
    name VARCHAR(100) NOT NULL,
    hod_id INTEGER,
    PRIMARY KEY (id),
    CONSTRAINT ck_department_name_not_blank CHECK (length(trim(name)) > 0),
    UNIQUE (name)
);

-- 2. User ("user" quoted because USER is reserved in PostgreSQL)
CREATE TABLE "user" (
    id SERIAL NOT NULL,
    username VARCHAR(80) NOT NULL,
    email VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(150),
    role VARCHAR(20) NOT NULL,
    faculty_id INTEGER,
    mentor_id INTEGER,
    department_id INTEGER,
    class_group_id INTEGER,
    register_number VARCHAR(50),
    date_of_birth DATE,
    father_name VARCHAR(150),
    leave_balance INTEGER NOT NULL,
    version_id INTEGER NOT NULL,
    is_blocked BOOLEAN NOT NULL,
    api_token VARCHAR(255),
    token_expires_at TIMESTAMP WITHOUT TIME ZONE,
    notifications_read_at TIMESTAMP WITHOUT TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT ck_user_role_valid CHECK (role in ('student', 'faculty', 'hod', 'admin', 'mentor', 'event_coordinator')),
    UNIQUE (username),
    UNIQUE (email),
    UNIQUE (register_number),
    UNIQUE (api_token)
);
CREATE INDEX ix_user_department_role ON "user" (department_id, role);
CREATE INDEX ix_user_class_group_id ON "user" (class_group_id);
CREATE INDEX ix_user_faculty_id ON "user" (faculty_id);
CREATE INDEX ix_user_role ON "user" (role);

-- 3. Class Group
CREATE TABLE class_group (
    id SERIAL NOT NULL,
    year INTEGER NOT NULL,
    section VARCHAR(10) NOT NULL,
    department_id INTEGER NOT NULL,
    faculty_id INTEGER,
    PRIMARY KEY (id),
    CONSTRAINT uq_class_group_department_year_section UNIQUE (department_id, year, section),
    CONSTRAINT ck_class_group_year_positive CHECK (year >= 1),
    CONSTRAINT ck_class_group_section_not_blank CHECK (length(trim(section)) > 0),
    FOREIGN KEY(department_id) REFERENCES department (id)
);
CREATE INDEX ix_class_group_faculty_id ON class_group (faculty_id);

-- 4. Leave
CREATE TABLE leave (
    id SERIAL NOT NULL,
    requested_by INTEGER NOT NULL,
    approved_by INTEGER,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT NOT NULL,
    is_emergency BOOLEAN NOT NULL,
    proof_filename VARCHAR(300),
    proof_mimetype VARCHAR(120),
    proof_uploaded_on TIMESTAMP WITHOUT TIME ZONE,
    status VARCHAR(30) NOT NULL,
    applied_on TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    review_comment TEXT,
    reviewed_on TIMESTAMP WITHOUT TIME ZONE,
    version_id INTEGER NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_leave_dates_valid CHECK (end_date >= start_date),
    CONSTRAINT ck_leave_status_valid CHECK (status in ('PENDING', 'EVENT_COORDINATOR_APPROVED', 'MENTOR_APPROVED', 'FACULTY_APPROVED', 'APPROVED', 'REJECTED')),
    FOREIGN KEY(requested_by) REFERENCES "user" (id),
    FOREIGN KEY(approved_by) REFERENCES "user" (id)
);
CREATE INDEX ix_leave_approved_by ON leave (approved_by);
CREATE INDEX ix_leave_start_end ON leave (start_date, end_date);
CREATE INDEX ix_leave_requested_by_status ON leave (requested_by, status);
CREATE INDEX ix_leave_status_applied_on ON leave (status, applied_on);

-- 5. On-Duty (OD)
CREATE TABLE od (
    id SERIAL NOT NULL,
    requested_by INTEGER NOT NULL,
    approved_by INTEGER,
    event_date DATE NOT NULL,
    reason TEXT NOT NULL,
    proof_filename VARCHAR(300),
    proof_mimetype VARCHAR(120),
    status VARCHAR(20) NOT NULL,
    faculty_id INTEGER,
    event_coordinator_id INTEGER,
    applied_on TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    review_comment TEXT,
    reviewed_on TIMESTAMP WITHOUT TIME ZONE,
    version_id INTEGER NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT ck_od_status_valid CHECK (status in ('PENDING', 'EVENT_COORDINATOR_APPROVED', 'MENTOR_APPROVED', 'FACULTY_APPROVED', 'APPROVED', 'REJECTED')),
    FOREIGN KEY(requested_by) REFERENCES "user" (id),
    FOREIGN KEY(approved_by) REFERENCES "user" (id),
    FOREIGN KEY(faculty_id) REFERENCES "user" (id),
    FOREIGN KEY(event_coordinator_id) REFERENCES "user" (id)
);
CREATE INDEX ix_od_requested_by_status ON od (requested_by, status);
CREATE INDEX ix_od_status_applied_on ON od (status, applied_on);
CREATE INDEX ix_od_faculty_id_status ON od (faculty_id, status);
CREATE INDEX ix_od_event_date ON od (event_date);

-- 6. Attendance Record
CREATE TABLE attendance_record (
    id SERIAL NOT NULL,
    student_id INTEGER NOT NULL,
    class_group_id INTEGER NOT NULL,
    date DATE NOT NULL,
    status VARCHAR(20) NOT NULL,
    reason TEXT,
    leave_id INTEGER,
    od_id INTEGER,
    marked_by INTEGER NOT NULL,
    marked_on TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uq_attendance_student_date UNIQUE (student_id, date),
    CONSTRAINT ck_attendance_status_valid CHECK (status in ('PRESENT', 'ABSENT', 'LEAVE', 'OD')),
    FOREIGN KEY(student_id) REFERENCES "user" (id),
    FOREIGN KEY(class_group_id) REFERENCES class_group (id),
    FOREIGN KEY(leave_id) REFERENCES leave (id),
    FOREIGN KEY(od_id) REFERENCES od (id),
    FOREIGN KEY(marked_by) REFERENCES "user" (id)
);
CREATE INDEX ix_attendance_student_date ON attendance_record (student_id, date);
CREATE INDEX ix_attendance_student_status ON attendance_record (student_id, status);
CREATE INDEX ix_attendance_class_date ON attendance_record (class_group_id, date);

-- 7. API Token
CREATE TABLE api_token (
    id SERIAL NOT NULL,
    user_id INTEGER NOT NULL,
    hashed_token VARCHAR(64) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    is_revoked BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES "user" (id),
    UNIQUE (hashed_token)
);
CREATE INDEX ix_api_token_user_id ON api_token (user_id);
CREATE INDEX ix_api_token_hashed_token ON api_token (hashed_token);
CREATE INDEX ix_api_token_expires_at ON api_token (expires_at);

-- 8. OTP Token
CREATE TABLE otp_token (
    id SERIAL NOT NULL,
    user_id INTEGER NOT NULL,
    otp VARCHAR(6) NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    is_used BOOLEAN NOT NULL,
    PRIMARY KEY (id),
    FOREIGN KEY(user_id) REFERENCES "user" (id)
);
CREATE INDEX ix_otp_token_expires_at ON otp_token (expires_at);
CREATE INDEX ix_otp_token_user_id_otp ON otp_token (user_id, otp);

-- 9. Audit Log
CREATE TABLE audit_log (
    id SERIAL NOT NULL,
    timestamp TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    actor_id INTEGER,
    action VARCHAR(100) NOT NULL,
    target_type VARCHAR(50),
    target_id INTEGER,
    ip_address VARCHAR(64),
    details TEXT,
    PRIMARY KEY (id),
    FOREIGN KEY(actor_id) REFERENCES "user" (id)
);
CREATE INDEX ix_audit_log_actor_id ON audit_log (actor_id);
CREATE INDEX ix_audit_log_action ON audit_log (action);
CREATE INDEX ix_audit_log_timestamp ON audit_log (timestamp);

-- 10. Email Queue
CREATE TABLE email_queue (
    id SERIAL NOT NULL,
    subject VARCHAR(255) NOT NULL,
    recipients TEXT NOT NULL,
    body TEXT NOT NULL,
    status VARCHAR(20) NOT NULL,
    attempts INTEGER NOT NULL,
    last_error TEXT,
    available_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    sent_at TIMESTAMP WITHOUT TIME ZONE,
    PRIMARY KEY (id),
    CONSTRAINT ck_email_queue_status_valid CHECK (status in ('QUEUED', 'SENDING', 'SENT', 'FAILED'))
);
CREATE INDEX ix_email_queue_status_available_at ON email_queue (status, available_at);
CREATE INDEX ix_email_queue_created_at ON email_queue (created_at);

-- 11. Login Attempt (Rate Limiting)
CREATE TABLE login_attempt (
    key VARCHAR(255) NOT NULL,
    username VARCHAR(80) NOT NULL,
    ip_address VARCHAR(64) NOT NULL,
    attempt_count INTEGER NOT NULL,
    window_started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    last_attempt_at TIMESTAMP WITHOUT TIME ZONE NOT NULL,
    locked_until TIMESTAMP WITHOUT TIME ZONE,
    PRIMARY KEY (key)
);
CREATE INDEX ix_login_attempt_last_attempt_at ON login_attempt (last_attempt_at);
CREATE INDEX ix_login_attempt_locked_until ON login_attempt (locked_until);
```

### 3.2 Circular Foreign Keys (`ALTER TABLE`)

Because `department`, `class_group`, and `"user"` reference each other cyclically, SQLAlchemy declares these foreign keys with `use_alter=True` and emits them after table creation:

```sql
ALTER TABLE "user" ADD CONSTRAINT fk_user_class_group_id FOREIGN KEY(class_group_id) REFERENCES class_group (id);
ALTER TABLE class_group ADD CONSTRAINT fk_class_group_faculty_id FOREIGN KEY(faculty_id) REFERENCES "user" (id);
ALTER TABLE "user" ADD CONSTRAINT fk_user_mentor_id FOREIGN KEY(mentor_id) REFERENCES "user" (id);
ALTER TABLE "user" ADD CONSTRAINT fk_user_faculty_id FOREIGN KEY(faculty_id) REFERENCES "user" (id);
ALTER TABLE "user" ADD CONSTRAINT fk_user_department_id FOREIGN KEY(department_id) REFERENCES department (id);
ALTER TABLE department ADD CONSTRAINT fk_department_hod_id FOREIGN KEY(hod_id) REFERENCES "user" (id);
```

### 3.3 Startup Auto-Migration DDL

During application boot in [backend/leave_app/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py#L84-L106) (when `AUTO_CREATE_TABLES=True` and `TESTING=False`), after `db.create_all()`, the app inspects existing `"user"` columns and conditionally executes:

```sql
ALTER TABLE "user" ADD COLUMN notifications_read_at TIMESTAMP NULL;
ALTER TABLE "user" ADD COLUMN api_token VARCHAR(255) NULL;
ALTER TABLE "user" ADD COLUMN token_expires_at TIMESTAMP NULL;
ALTER TABLE "user" ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "user" ADD COLUMN version_id INTEGER NOT NULL DEFAULT 1;
```

> **Note**: In the root mirror [leave_app/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/leave_app/__init__.py#L83-L88), only `db.create_all()` is called without the `ALTER TABLE` column checks.

### 3.4 Alembic Migration History

Located in [backend/migrations/versions/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations/versions):

| Revision | Down Revision | Description | Key Schema Operations |
| :--- | :--- | :--- | :--- |
| `c0bc29e75c6d` | *(initial)* | Add `faculty_id` to `user` | `ALTER TABLE user ADD COLUMN faculty_id` + `fk_user_faculty` |
| `ffab3e36b707` | `c0bc29e75c6d` | Cleanup legacy tables & add FKs | `DROP TABLE users`; dropped `leave.reviewed_by`, `leave.user_id`; added `user` FKs |
| `9b8f7d6c5a4e` | `ffab3e36b707` | Emergency leave fields | Added `leave.is_emergency`, `proof_filename`, `proof_mimetype`, `proof_uploaded_on` |
| `2f6d0e7a9c31` | `9b8f7d6c5a4e` | Production readiness hardening | Added `version_id` on `user`/`leave`/`od`, added query indexes, created `email_queue` & `login_attempt` |
| `07edb936a089` | `2f6d0e7a9c31` | Add OTP token table | Created `otp_token` table and indexes |
| `c7773cb5202c` | `07edb936a089` | Mentor & coordinator fields | Added `od.event_coordinator_id`, `user.mentor_id`; altered `user.leave_balance` to `NOT NULL`; dropped legacy `faculty` table |
| `ba33817d72db` | `c7773cb5202c` | Student profile fields | Added `user.register_number` (unique), `date_of_birth`, `father_name` |
| `e0014e30829f` | `ba33817d72db` | User blocking flag | Added `user.is_blocked` (`BOOLEAN NOT NULL`) |
| `9c866947539a` | `e0014e30829f` | Audit log & legacy API token | Created `audit_log`; added `user.api_token` (unique) |
| `8e8cb37db266` | `9c866947539a` | Token expiry column | Added `user.token_expires_at` |

### 3.5 Enum & Check Constraint Values

- **`Role`** (`"user".role`): `'student'`, `'faculty'`, `'hod'`, `'admin'`, `'mentor'`, `'event_coordinator'`
- **`RequestStatus`** (`leave.status`, `od.status`): `'PENDING'`, `'EVENT_COORDINATOR_APPROVED'`, `'MENTOR_APPROVED'`, `'FACULTY_APPROVED'`, `'APPROVED'`, `'REJECTED'`
- **`EmailStatus`** (`email_queue.status`): `'QUEUED'`, `'SENDING'`, `'SENT'`, `'FAILED'`
- **`AttendanceStatus`** (`attendance_record.status`): `'PRESENT'`, `'ABSENT'`, `'LEAVE'`, `'OD'`

---

## 4. Complete Application SQL Query Catalog

> Every SQL statement below maps directly to SQLAlchemy ORM queries or `text()` statements executed by the backend. Placeholders use `psycopg2` style (`%(param)s`) matching PostgreSQL dialect compilation.

### 4.1 Health Check & Session User Loader

| Action | Source | SQL Statement |
| :--- | :--- | :--- |
| **Database Liveness Probe** (`GET /healthz`) | [main.py:healthz](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L243-L246) | `SELECT 1;` |
| **Flask-Login Session Loader** | [extensions.py:load_user](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/extensions.py#L14-L18) | `SELECT ... FROM "user" WHERE "user".id = %(pk_1)s;` |

---

### 4.2 Authentication, Multi-Identifier Login, API Tokens, OTP & Rate Limiting

#### 1. Multi-Identifier Login Lookup (`POST /api/v1/auth/login` & `POST /login`)
Matches exact username, case-insensitive username, case-insensitive email, or case-insensitive register number:
- Sources: [api.py:api_login](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L90-L97), [auth.py:login](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/auth.py#L42-L49)

```sql
SELECT "user".id, "user".username, "user".email, "user".password_hash, "user".full_name,
       "user".role, "user".faculty_id, "user".mentor_id, "user".department_id,
       "user".class_group_id, "user".register_number, "user".date_of_birth,
       "user".father_name, "user".leave_balance, "user".version_id, "user".is_blocked,
       "user".api_token, "user".token_expires_at, "user".notifications_read_at
FROM "user"
WHERE "user".username = %(username_1)s
   OR lower("user".username) = %(lower_1)s
   OR lower("user".email) = %(lower_2)s
   OR lower("user".register_number) = %(lower_3)s
LIMIT 1;
```

#### 2. Issue Multi-Device API Token & Update Legacy Token Columns (`POST /api/v1/auth/login`)
- Source: [api.py:api_login](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L108-L119)

```sql
INSERT INTO api_token (user_id, hashed_token, created_at, expires_at, is_revoked)
VALUES (%(user_id)s, %(hashed_token)s, %(created_at)s, %(expires_at)s, false)
RETURNING api_token.id;

UPDATE "user"
SET api_token = %(api_token)s,
    token_expires_at = %(token_expires_at)s,
    version_id = %(new_version_id)s
WHERE "user".id = %(user_id)s AND "user".version_id = %(expected_version_id)s;
```

#### 3. Token Authentication (`token_required` & `admin_token_required`)
- Sources: [api.py:token_required](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L43-L63), [api.py:admin_token_required](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1302-L1307)

```sql
-- Primary multi-device token check (with joinedload on APIToken.user):
SELECT api_token.id, api_token.user_id, api_token.hashed_token, api_token.created_at,
       api_token.expires_at, api_token.is_revoked, user_1.*
FROM api_token
LEFT OUTER JOIN "user" AS user_1 ON user_1.id = api_token.user_id
WHERE api_token.hashed_token = %(hashed)s
LIMIT 1;

-- Fallback legacy token check on "user" table:
SELECT ... FROM "user"
WHERE "user".api_token = %(hashed)s OR "user".api_token = %(raw_token)s
LIMIT 1;

-- Admin decorator check:
SELECT ... FROM api_token
WHERE api_token.hashed_token = %(hashed)s AND api_token.is_revoked = false
LIMIT 1;
```

#### 4. Logout & Token Revocation (`POST /api/v1/auth/logout`)
- Source: [api.py:api_logout](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L148-L155)

```sql
SELECT ... FROM api_token WHERE api_token.hashed_token = %(hashed)s LIMIT 1;
SELECT ... FROM "user" WHERE "user".api_token = %(hashed)s OR "user".api_token = %(token)s LIMIT 1;

UPDATE api_token SET is_revoked = true WHERE api_token.id = %(token_id)s;
UPDATE "user" SET api_token = NULL, token_expires_at = NULL, version_id = %(new_version_id)s
WHERE "user".id = %(user_id)s AND "user".version_id = %(expected_version_id)s;
```

#### 5. Forgot Password & OTP Verification
- Sources: [api.py:api_forgot_password](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L167-L203), [api.py:api_verify_otp](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L232-L274), [auth.py:forgot_password](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/auth.py#L85-L116), [auth.py:verify_otp](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/auth.py#L140-L205)

```sql
-- Lookup user (REST API matches email/username/register_number; SSR form filters by email):
SELECT ... FROM "user"
WHERE "user".email = %(lower_identifier)s
   OR "user".username = %(identifier)s
   OR "user".register_number = %(identifier)s
LIMIT 1;

-- Invalidate prior unused OTPs (auth.py uses bulk UPDATE; api.py iterates rows and updates):
UPDATE otp_token SET is_used = true
WHERE otp_token.user_id = %(user_id)s AND otp_token.is_used = false;

-- Insert newly generated 6-digit OTP:
INSERT INTO otp_token (user_id, otp, created_at, expires_at, is_used)
VALUES (%(user_id)s, %(otp)s, %(created_at)s, %(expires_at)s, false)
RETURNING otp_token.id;

-- Verify valid, unused, non-expired OTP:
SELECT otp_token.id, otp_token.user_id, otp_token.otp, otp_token.created_at,
       otp_token.expires_at, otp_token.is_used
FROM otp_token
WHERE otp_token.user_id = %(user_id)s
  AND otp_token.otp = %(otp_input)s
  AND otp_token.is_used = false
  AND otp_token.expires_at > %(now)s
LIMIT 1;

-- Mark OTP consumed & reset user password:
UPDATE otp_token SET is_used = true WHERE otp_token.id = %(otp_id)s;
UPDATE "user" SET password_hash = %(new_hash)s, version_id = %(new_v)s
WHERE "user".id = %(user_id)s AND "user".version_id = %(old_v)s;
```

#### 6. Brute-Force Rate Limiting (`login_attempt`)
- Source: [auth_security.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/auth_security.py#L21-L203)
- Keys used: `"{username.lower()}|{ip}"` for login; `"otp|{email}|{ip}"` for OTP attempts.

```sql
-- Check lockout status (login_allowed / otp_allowed):
SELECT key, username, ip_address, attempt_count, window_started_at, last_attempt_at, locked_until
FROM login_attempt
WHERE login_attempt.key = %(key)s;

-- Expired window cleanup or successful login/OTP cleanup:
DELETE FROM login_attempt WHERE login_attempt.key = %(key)s;

-- Register first failure:
INSERT INTO login_attempt (key, username, ip_address, attempt_count, window_started_at, last_attempt_at, locked_until)
VALUES (%(key)s, %(username)s, %(ip_address)s, %(attempt_count)s, %(window_started_at)s, %(last_attempt_at)s, %(locked_until)s);

-- Increment existing failure counter / set lockout timestamp:
UPDATE login_attempt
SET attempt_count = %(attempt_count)s,
    window_started_at = %(window_started_at)s,
    last_attempt_at = %(last_attempt_at)s,
    locked_until = %(locked_until)s
WHERE login_attempt.key = %(key)s;
```

#### 7. Password Change & Self-Profile Update
- Sources: [api.py:api_change_password](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1136-L1162), [main.py:profile](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L199-L237)

```sql
-- Duplicate email check on SSR profile update:
SELECT ... FROM "user" WHERE "user".email = %(email)s AND "user".id != %(user_id)s LIMIT 1;

-- Update user name / email / password_hash:
UPDATE "user"
SET full_name = %(full_name)s, email = %(email)s, password_hash = %(password_hash)s, version_id = %(new_v)s
WHERE "user".id = %(user_id)s AND "user".version_id = %(old_v)s;
```

---

### 4.3 Dashboards & Pending Approval Counts

#### 1. Shared Role-Based Pending Counts ([workflows.py:pending_counts_for_user](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L106-L175))
Queried directly against PostgreSQL using a single consolidated SQL `SELECT` per role:

```sql
-- Event Coordinator: pending OD count (assigned or unassigned coordinator)
SELECT count(*) AS count_1
FROM od
WHERE (od.event_coordinator_id = %(user_id)s OR od.event_coordinator_id IS NULL)
  AND od.status = 'PENDING';

-- Mentor: pending leaves and pending/EC-approved ODs for mentored students
SELECT count(*) AS count_1
FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".mentor_id = %(user_id)s AND leave.status = 'PENDING';

SELECT count(*) AS count_1
FROM od JOIN "user" ON "user".id = od.requested_by
WHERE "user".mentor_id = %(user_id)s AND od.status IN ('PENDING', 'EVENT_COORDINATOR_APPROVED');

-- Faculty: load assigned class groups, then count MENTOR_APPROVED leaves & ODs
SELECT ... FROM class_group WHERE class_group.faculty_id = %(user_id)s;

SELECT count(*) AS count_1
FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE ("user".faculty_id = %(user_id)s OR "user".class_group_id IN (%(cg_ids)s))
  AND leave.status = 'MENTOR_APPROVED';

SELECT count(*) AS count_1
FROM od JOIN "user" ON "user".id = od.requested_by
WHERE (od.faculty_id = %(user_id)s OR "user".faculty_id = %(user_id)s OR "user".class_group_id IN (%(cg_ids)s))
  AND od.status = 'MENTOR_APPROVED';

-- HOD: count FACULTY_APPROVED leaves & ODs across HOD's department(s)
SELECT count(*) AS count_1
FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".department_id IN (%(dept_ids)s) AND leave.status = 'FACULTY_APPROVED';

SELECT count(*) AS count_1
FROM od JOIN "user" ON "user".id = od.requested_by
WHERE "user".department_id IN (%(dept_ids)s) AND od.status = 'FACULTY_APPROVED';
```

#### 2. REST API Dashboard ([api.py:api_dashboard](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L307-L355))
Computed fresh from PostgreSQL on every request using scalar subqueries and conditional aggregation:

```sql
-- Admin role metrics:
SELECT count(*) AS count_1 FROM "user";
SELECT count(*) AS count_1 FROM leave;
SELECT count(*) AS count_1 FROM od;

-- Student / Staff applied counts + direct Faculty-marked OD attendance count:
SELECT count(*) AS count_1
FROM attendance_record
WHERE attendance_record.student_id = %(user_id)s
  AND attendance_record.status = 'OD'
  AND attendance_record.od_id IS NULL;

SELECT count(*) AS count_1 FROM leave WHERE leave.requested_by = %(user_id)s;
SELECT count(*) AS count_1 FROM od WHERE od.requested_by = %(user_id)s;
-- Plus get_student_attendance_summary(current_user.id) for students (see Section 4.7)
```

#### 3. SSR Testing Dashboard Queries ([main.py:index](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L27-L196))
Executed only when `TESTING=True` for SSR template rendering:

```sql
-- Student 90-day approved leaves / ODs:
SELECT ... FROM leave WHERE leave.requested_by = %(uid)s ORDER BY leave.applied_on DESC;
SELECT ... FROM od WHERE od.requested_by = %(uid)s ORDER BY od.applied_on DESC;
SELECT ... FROM leave WHERE leave.requested_by = %(uid)s AND leave.status = 'APPROVED' AND leave.start_date >= %(ninety_days_ago)s;
SELECT ... FROM od WHERE od.requested_by = %(uid)s AND od.status = 'APPROVED' AND od.event_date >= %(ninety_days_ago)s;

-- Faculty SSR metrics:
SELECT ... FROM class_group WHERE class_group.faculty_id = %(uid)s;
SELECT ... FROM "user" WHERE "user".class_group_id IN (%(class_group_ids)s);
SELECT ... FROM leave WHERE leave.requested_by IN (%(student_ids)s) AND leave.status = 'PENDING';
SELECT count(*) FROM leave WHERE leave.requested_by IN (%(student_ids)s) AND leave.status = 'APPROVED' AND leave.start_date <= %(today)s AND leave.end_date >= %(today)s;
SELECT count(*) FROM od WHERE od.faculty_id = %(uid)s AND od.status = 'PENDING';

-- Mentor SSR metrics:
SELECT ... FROM "user" WHERE "user".mentor_id = %(uid)s;
SELECT ... FROM leave WHERE leave.requested_by = %(mentee_id)s AND leave.status = 'PENDING';
SELECT count(*) FROM leave JOIN "user" ON "user".id = leave.requested_by WHERE "user".mentor_id = %(uid)s AND leave.status = 'PENDING';
SELECT count(*) FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".mentor_id = %(uid)s AND od.status = 'EVENT_COORDINATOR_APPROVED';

-- Event Coordinator department breakdown aggregation:
SELECT department.name, count(od.id) AS count_1
FROM od
JOIN "user" ON "user".id = od.requested_by
JOIN department ON department.id = "user".department_id
WHERE od.event_coordinator_id = %(uid)s AND od.status = 'APPROVED'
GROUP BY department.name;

-- HOD SSR metrics:
SELECT ... FROM department WHERE department.hod_id = %(uid)s LIMIT 1;
SELECT ... FROM "user" WHERE "user".department_id = %(dept_id)s;
SELECT count(*) FROM leave WHERE leave.requested_by IN (%(student_ids)s) AND leave.status = 'APPROVED';
SELECT count(*) FROM od WHERE od.requested_by IN (%(student_ids)s) AND od.status = 'APPROVED';
SELECT ... FROM leave WHERE leave.requested_by IN (%(student_ids)s) AND leave.status = 'FACULTY_APPROVED';
SELECT ... FROM od WHERE od.requested_by IN (%(student_ids)s) AND od.status = 'FACULTY_APPROVED';
SELECT ... FROM "user" WHERE "user".role IN ('faculty', 'mentor') AND "user".department_id = %(dept_id)s;
```

---

### 4.4 Profile & Notifications

#### 1. REST Profile Endpoint ([api.py:api_profile](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L995-L1133))
Eager-loads related mentor/faculty/department/class rows and aggregates profile metrics directly from PostgreSQL:

```sql
-- Lazy relationship loads triggered for current_user:
SELECT ... FROM "user" WHERE "user".id = %(mentor_id)s;
SELECT ... FROM "user" WHERE "user".id = %(faculty_id)s;
SELECT ... FROM department WHERE department.id = %(department_id)s;
SELECT ... FROM class_group WHERE class_group.id = %(class_group_id)s;

-- Assigned students count (varies by normalized role, with department/global fallbacks if 0):
-- HOD:
SELECT count(*) FROM "user" WHERE "user".role = 'student' AND "user".department_id = %(dept_id)s;
-- Faculty / Mentor:
SELECT ... FROM class_group WHERE class_group.faculty_id = %(uid)s;
SELECT count(*) FROM "user"
WHERE "user".role = 'student'
  AND ("user".faculty_id = %(uid)s OR "user".mentor_id = %(uid)s OR "user".class_group_id IN (%(class_ids)s));
-- Admin / Global fallback:
SELECT count(*) FROM "user" WHERE "user".role = 'student';

-- Own request totals & approvals:
SELECT count(*) FROM leave WHERE leave.requested_by = %(uid)s;
SELECT count(*) FROM leave WHERE leave.requested_by = %(uid)s AND leave.status = 'APPROVED';
SELECT count(*) FROM od WHERE od.requested_by = %(uid)s;
SELECT count(*) FROM od WHERE od.requested_by = %(uid)s AND od.status = 'APPROVED';
```

#### 2. Notifications & Mark Read ([api.py:api_notifications](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1777-L1920))

```sql
-- Recent 15 leaves & 15 ODs for current user:
SELECT ... FROM leave WHERE leave.requested_by = %(uid)s ORDER BY leave.applied_on DESC LIMIT 15;
SELECT ... FROM od WHERE od.requested_by = %(uid)s ORDER BY od.applied_on DESC LIMIT 15;

-- Pending actionable notifications for reviewers (LIMIT 10 each):
-- Event Coordinator:
SELECT ... FROM od WHERE (od.event_coordinator_id = %(uid)s OR od.event_coordinator_id IS NULL) AND od.status = 'PENDING' ORDER BY od.applied_on DESC LIMIT 10;
-- Mentor:
SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by WHERE "user".mentor_id = %(uid)s AND leave.status = 'PENDING' ORDER BY leave.applied_on DESC LIMIT 10;
SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".mentor_id = %(uid)s AND od.status IN ('PENDING', 'EVENT_COORDINATOR_APPROVED') ORDER BY od.applied_on DESC LIMIT 10;
-- Faculty:
SELECT ... FROM class_group WHERE class_group.faculty_id = %(uid)s;
SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by WHERE ("user".faculty_id = %(uid)s OR "user".class_group_id IN (%(class_ids)s)) AND leave.status = 'MENTOR_APPROVED' ORDER BY leave.applied_on DESC LIMIT 10;
SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by WHERE (od.faculty_id = %(uid)s OR "user".faculty_id = %(uid)s OR "user".class_group_id IN (%(class_ids)s)) AND od.status = 'MENTOR_APPROVED' ORDER BY od.applied_on DESC LIMIT 10;
-- HOD:
SELECT ... FROM department WHERE department.hod_id = %(uid)s;
SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by WHERE "user".department_id IN (%(dept_ids)s) AND leave.status = 'FACULTY_APPROVED' ORDER BY leave.applied_on DESC LIMIT 10;
SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".department_id IN (%(dept_ids)s) AND od.status = 'FACULTY_APPROVED' ORDER BY od.applied_on DESC LIMIT 10;
-- Admin:
SELECT ... FROM leave WHERE leave.status != 'APPROVED' AND leave.status != 'REJECTED' ORDER BY leave.applied_on DESC LIMIT 10;
SELECT ... FROM od WHERE od.status != 'APPROVED' AND od.status != 'REJECTED' ORDER BY od.applied_on DESC LIMIT 10;

-- Recent 5 user-scoped audit log events:
SELECT ... FROM audit_log
WHERE audit_log.actor_id = %(uid)s OR (audit_log.target_type = 'User' AND audit_log.target_id = %(uid)s)
ORDER BY audit_log.timestamp DESC
LIMIT 5;

-- Mark notifications as read (POST /api/v1/notifications/mark_read):
UPDATE "user" SET notifications_read_at = %(now)s, version_id = %(new_v)s
WHERE "user".id = %(uid)s AND "user".version_id = %(old_v)s;
```

---

### 4.5 Leave Workflow (Apply, Lock, Conflicts, Risk Scoring, Proofs, Review)

#### 1. Pessimistic Row Locks ([workflows.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L281-L301))
Executed on PostgreSQL/MySQL (`supports_row_locking()`) before mutating user, leave, or OD rows:

```sql
-- lock_user(user_id):
SELECT ... FROM "user" WHERE "user".id = %(user_id)s FOR UPDATE;

-- lock_leave(leave_id):
SELECT ... FROM leave WHERE leave.id = %(leave_id)s FOR UPDATE;

-- lock_od(od_id):
SELECT ... FROM od WHERE od.id = %(od_id)s FOR UPDATE;
```

#### 2. Submit Leave Request ([workflows.py:submit_leave_request](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L322-L375))
Called by both `POST /apply` ([leaves.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L62)) and `POST /api/v1/leaves` ([api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L802)):

```sql
-- 1. Lock requester row:
SELECT ... FROM "user" WHERE "user".id = %(user_id)s FOR UPDATE;

-- 2. Check for overlapping non-rejected leaves for the same user:
SELECT ... FROM leave
WHERE leave.requested_by = %(user_id)s
  AND leave.status IN ('PENDING', 'FACULTY_APPROVED', 'APPROVED')
  AND leave.start_date <= %(end_date)s
  AND leave.end_date >= %(start_date)s
LIMIT 1;

-- 3. Insert Leave record:
INSERT INTO leave (requested_by, approved_by, start_date, end_date, reason, is_emergency,
                   proof_filename, proof_mimetype, proof_uploaded_on, status, applied_on,
                   review_comment, reviewed_on, version_id)
VALUES (%(requested_by)s, %(approved_by)s, %(start_date)s, %(end_date)s, %(reason)s, %(is_emergency)s,
        NULL, NULL, NULL, 'PENDING', %(applied_on)s, NULL, NULL, 1)
RETURNING leave.id;
```

#### 3. View My Leaves & Pending Leaves
- Sources: [api.py:api_leaves](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L358-L388), [leaves.py:my_leaves](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L79-L83), [leaves.py:pending](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L86-L117), [api.py:api_pending](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L657-L764)

```sql
-- My Leaves:
SELECT ... FROM leave WHERE leave.requested_by = %(uid)s ORDER BY leave.applied_on DESC;

-- SSR Pending Leaves (Mentor / Faculty via ClassGroup / HOD; emergency leaves sorted first):
SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".mentor_id = %(uid)s AND leave.status = 'PENDING'
ORDER BY leave.is_emergency DESC, leave.applied_on ASC;

SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by JOIN class_group ON class_group.id = "user".class_group_id
WHERE class_group.faculty_id = %(uid)s AND leave.status = 'MENTOR_APPROVED'
ORDER BY leave.is_emergency DESC, leave.applied_on ASC;

SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".department_id = %(dept_id)s AND leave.status = 'FACULTY_APPROVED'
ORDER BY leave.is_emergency DESC, leave.applied_on ASC;
```

#### 4. Class Conflict Snapshot ([workflows.py:build_leave_conflict_snapshot](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L218-L274))

```sql
-- Overlapping classmate leaves:
SELECT count(*) AS count_1
FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".class_group_id = %(class_group_id)s
  AND leave.id != %(leave_id)s
  AND leave.status IN ('PENDING', 'FACULTY_APPROVED', 'APPROVED')
  AND leave.start_date <= %(end_date)s
  AND leave.end_date >= %(start_date)s;

-- Overlapping classmate ODs:
SELECT count(*) AS count_1
FROM od JOIN "user" ON "user".id = od.requested_by
WHERE "user".class_group_id = %(class_group_id)s
  AND od.status IN ('PENDING', 'FACULTY_APPROVED', 'APPROVED')
  AND od.event_date >= %(start_date)s
  AND od.event_date <= %(end_date)s;
```

#### 5. Risk Scoring Queries ([risk_scoring.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/risk_scoring.py#L4-L155))

```sql
-- 1. Emergency leaves in last 30 days (calculate_leave_risk):
SELECT count(*) AS count_1
FROM leave
WHERE leave.requested_by = %(user_id)s
  AND leave.is_emergency = true
  AND leave.applied_on >= %(thirty_days_ago)s;

-- 2. Approved leaves in last 90 days (shared by leave & OD risk scoring):
SELECT ... FROM leave
WHERE leave.requested_by = %(user_id)s
  AND leave.status = 'APPROVED'
  AND leave.start_date >= %(ninety_days_ago_date)s;

-- 3. Approved ODs in last 90 days (shared by leave & OD risk scoring):
SELECT count(*) AS count_1
FROM od
WHERE od.requested_by = %(user_id)s
  AND od.status = 'APPROVED'
  AND od.event_date >= %(ninety_days_ago_date)s;

-- 4. Total OD requests in last 30 days (calculate_od_risk):
SELECT count(*) AS count_1
FROM od
WHERE od.requested_by = %(user_id)s
  AND od.event_date >= %(thirty_days_ago_date)s;
```

#### 6. Leave Proof Upload/Download & Multi-Tier Review
- Sources: [leaves.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L120-L231), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L806-L992), [workflows.py:apply_leave_review](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L378-L488)

```sql
-- Lookup leave by primary key:
SELECT ... FROM leave WHERE leave.id = %(leave_id)s;

-- Attach uploaded proof file:
UPDATE leave
SET proof_filename = %(filename)s, proof_mimetype = %(mimetype)s,
    proof_uploaded_on = %(now)s, version_id = %(new_v)s
WHERE leave.id = %(leave_id)s AND leave.version_id = %(old_v)s;

-- Approve / Reject leave (with optimistic version_id guard):
-- Transitions: PENDING -> MENTOR_APPROVED -> FACULTY_APPROVED -> APPROVED (or REJECTED)
UPDATE leave
SET status = %(new_status)s,
    approved_by = %(reviewer_id)s,
    review_comment = %(comment)s,
    reviewed_on = %(now)s,
    version_id = %(new_v)s
WHERE leave.id = %(leave_id)s AND leave.version_id = %(old_v)s;
```

---

### 4.6 On-Duty (OD) Workflow (Apply, Lock, Risk Scoring, Review, CSV Import)

- Sources: [ods.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/ods.py), [api.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L391-L444), [api.py:api_create_od](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L819-L867), [workflows.py:apply_od_review](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L491-L614)

```sql
-- Load Event Coordinator dropdown for SSR OD application form:
SELECT ... FROM "user" WHERE "user".role = 'event_coordinator';

-- Insert new OD request:
INSERT INTO od (requested_by, approved_by, event_date, reason, proof_filename, proof_mimetype,
                status, faculty_id, event_coordinator_id, applied_on, review_comment,
                reviewed_on, version_id)
VALUES (%(requested_by)s, NULL, %(event_date)s, %(reason)s, %(proof_filename)s, %(proof_mimetype)s,
        'PENDING', %(faculty_id)s, %(event_coordinator_id)s, %(applied_on)s, NULL, NULL, 1)
RETURNING od.id;

-- My ODs (REST API also fetches direct faculty-marked OD attendance records):
SELECT ... FROM od WHERE od.requested_by = %(uid)s ORDER BY od.applied_on DESC;
SELECT ... FROM attendance_record
WHERE attendance_record.student_id = %(uid)s
  AND attendance_record.status = 'OD'
  AND attendance_record.od_id IS NULL;

-- SSR Pending ODs by role:
SELECT ... FROM od WHERE od.event_coordinator_id = %(uid)s AND od.status = 'PENDING' ORDER BY od.applied_on ASC;
SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".mentor_id = %(uid)s AND od.status = 'EVENT_COORDINATOR_APPROVED' ORDER BY od.applied_on ASC;
SELECT ... FROM od WHERE od.faculty_id = %(uid)s AND od.status = 'MENTOR_APPROVED' ORDER BY od.applied_on ASC;
SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".department_id = %(dept_id)s AND od.status = 'FACULTY_APPROVED' ORDER BY od.applied_on ASC;

-- Attach uploaded OD proof (via api_upload_od_proof):
UPDATE od
SET proof_filename = %(filename)s, proof_mimetype = %(mimetype)s, version_id = %(new_v)s
WHERE od.id = %(od_id)s AND od.version_id = %(old_v)s;

-- Approve / Reject OD (with pessimistic FOR UPDATE lock + version_id check):
-- Transitions: PENDING -> EVENT_COORDINATOR_APPROVED -> MENTOR_APPROVED -> FACULTY_APPROVED -> APPROVED (or REJECTED)
UPDATE od
SET status = %(new_status)s,
    approved_by = %(reviewer_id)s,
    review_comment = %(comment)s,
    reviewed_on = %(now)s,
    version_id = %(new_v)s
WHERE od.id = %(od_id)s AND od.version_id = %(old_v)s;

-- Event Coordinator CSV Attendance Auto-Approve (bulk_import_attendance):
SELECT ... FROM od WHERE od.event_coordinator_id = %(uid)s AND od.status = 'PENDING';
```

---

### 4.7 Attendance Management & Approval Sync

- Sources: [blueprints/attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/attendance.py), [api.py:api_attendance*](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1165-L1288), [services/attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/attendance.py)

```sql
-- 1. Accessible Class Groups for Attendance Marking (Admin / HOD / Faculty):
SELECT ... FROM class_group ORDER BY class_group.year ASC, class_group.section ASC;
SELECT ... FROM class_group WHERE class_group.department_id = %(dept_id)s ORDER BY class_group.year ASC, class_group.section ASC;
SELECT ... FROM class_group WHERE class_group.faculty_id = %(uid)s ORDER BY class_group.year ASC, class_group.section ASC;

-- 2. Build Attendance Sheet for (class_group_id, date) [get_attendance_sheet]:
SELECT ... FROM "user"
WHERE "user".class_group_id = %(class_group_id)s AND "user".role = 'student'
ORDER BY "user".register_number ASC, "user".full_name ASC, "user".username ASC;

SELECT ... FROM attendance_record
WHERE attendance_record.class_group_id = %(class_group_id)s AND attendance_record.date = %(target_date)s;

SELECT ... FROM leave
WHERE leave.status = 'APPROVED' AND leave.start_date <= %(target_date)s AND leave.end_date >= %(target_date)s;

SELECT ... FROM od
WHERE od.status = 'APPROVED' AND od.event_date = %(target_date)s;

-- 3. Upsert Attendance Sheet [save_attendance_sheet]:
UPDATE attendance_record
SET status = %(status)s, reason = %(reason)s, leave_id = %(leave_id)s,
    od_id = %(od_id)s, marked_by = %(marker_id)s, marked_on = %(now)s
WHERE attendance_record.id = %(record_id)s;

INSERT INTO attendance_record (student_id, class_group_id, date, status, reason, leave_id, od_id, marked_by, marked_on)
VALUES (%(student_id)s, %(class_group_id)s, %(date)s, %(status)s, %(reason)s, %(leave_id)s, %(od_id)s, %(marked_by)s, %(marked_on)s)
RETURNING attendance_record.id;

-- 4. Student Attendance History (SSR /attendance/history):
SELECT ... FROM attendance_record
WHERE attendance_record.student_id = %(student_id)s
ORDER BY attendance_record.date DESC;

-- 5. Student Attendance Percentage SQL Aggregation [get_student_attendance_summary]:
SELECT attendance_record.status, count(attendance_record.id) AS count_1
FROM attendance_record
WHERE attendance_record.student_id = %(student_id)s
GROUP BY attendance_record.status;
-- Effective attendance % = round(((PRESENT + OD) / total) * 100.0, 1)

-- 6. Auto-Sync Attendance when HOD gives final approval [sync_attendance_for_approved_leave / od]:
SELECT ... FROM attendance_record
WHERE attendance_record.student_id = %(student_id)s AND attendance_record.date = %(target_date)s
LIMIT 1;
-- If record exists: UPDATE status ('LEAVE' or 'OD'), reason, leave_id/od_id
-- If missing (in backend/leave_app) and student.class_group_id is set: INSERT INTO attendance_record (...)
```

> **Backend vs. Root Mirror Note**: [backend/leave_app/services/attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/attendance.py) uses `GROUP BY` SQL aggregation and creates missing `attendance_record` rows on approval; the root mirror [leave_app/services/attendance.py](file:///c:/Users/LEN/Desktop/leave_flask_app/leave_app/services/attendance.py) runs `SELECT ... FROM attendance_record WHERE student_id = ...` and only updates pre-existing rows.

---

### 4.8 Student Directory, History & Account Blocking

- Sources: [api.py:api_students](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L447-L548), [api.py:api_student_detail](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L551-L654), [leaves.py:student_history](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/leaves.py#L234-L254), [main.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/main.py#L249-L356)

```sql
-- Role-scoped student list (ordered by register_number, full_name, username):
-- HOD:
SELECT ... FROM "user" WHERE "user".role = 'student' AND "user".department_id = %(dept_id)s
ORDER BY "user".register_number ASC, "user".full_name ASC, "user".username ASC;

-- Faculty / Mentor:
SELECT ... FROM class_group WHERE class_group.faculty_id = %(uid)s;
SELECT ... FROM "user"
WHERE "user".role = 'student'
  AND ("user".faculty_id = %(uid)s OR "user".mentor_id = %(uid)s OR "user".class_group_id IN (%(class_ids)s))
ORDER BY "user".register_number ASC, "user".full_name ASC, "user".username ASC;

-- Admin / Global fallback:
SELECT ... FROM "user" WHERE "user".role = 'student'
ORDER BY "user".register_number ASC, "user".full_name ASC, "user".username ASC;

-- Bulk per-student counts in api_students (grouped queries / subqueries without per-row loops):
SELECT leave.requested_by, count(leave.id) FROM leave
WHERE leave.requested_by IN (%(student_ids)s) GROUP BY leave.requested_by;
SELECT od.requested_by, count(od.id) FROM od
WHERE od.requested_by IN (%(student_ids)s) GROUP BY od.requested_by;
SELECT attendance_record.student_id, count(attendance_record.id) FROM attendance_record
WHERE attendance_record.student_id IN (%(student_ids)s)
  AND attendance_record.status = 'OD' AND attendance_record.od_id IS NULL
GROUP BY attendance_record.student_id;

-- Block / Unblock Student (SSR main.py or API /admin/users/<id>/toggle-block):
UPDATE "user" SET is_blocked = %(is_blocked)s, version_id = %(new_v)s
WHERE "user".id = %(student_id)s AND "user".version_id = %(old_v)s;
```

---

### 4.9 Admin Operations (Stats, Users, Cascade Delete, Departments, Classes, Reports, Audit Logs)

- Sources: [api.py (Admin REST APIs)](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/api.py#L1311-L1773), [admin.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/blueprints/admin.py), [services/reports.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/reports.py#L40-L69), [services/audit.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/audit.py#L8-L48)

#### 1. Admin Statistics (`GET /api/v1/admin/stats`)
```sql
SELECT count(*) FROM "user";
SELECT count(*) FROM "user" WHERE "user".role = 'student';
SELECT count(*) FROM "user" WHERE "user".role = 'faculty';
SELECT count(*) FROM department;
SELECT count(*) FROM class_group;
SELECT count(*) FROM leave;
SELECT count(*) FROM od;
```

#### 2. Departments & Class Groups CRUD & Assignments
```sql
-- Check duplicate & create Department:
SELECT ... FROM department WHERE lower(department.name) = %(lower_name)s LIMIT 1;
INSERT INTO department (name, hod_id) VALUES (%(name)s, NULL) RETURNING department.id;
SELECT ... FROM department ORDER BY department.name ASC;
SELECT count(*) FROM "user" WHERE "user".department_id = %(dept_id)s AND "user".role = 'student';

-- Check duplicate & create ClassGroup:
SELECT ... FROM class_group
WHERE class_group.department_id = %(dept_id)s AND class_group.year = %(year)s AND class_group.section = %(section)s
LIMIT 1;
INSERT INTO class_group (year, section, department_id, faculty_id)
VALUES (%(year)s, %(section)s, %(dept_id)s, NULL) RETURNING class_group.id;
SELECT ... FROM class_group ORDER BY class_group.department_id ASC, class_group.year ASC, class_group.section ASC;
SELECT count(*) FROM "user" WHERE "user".class_group_id = %(class_id)s AND "user".role = 'student';

-- List HODs / Faculty / Mentors for assignment dropdowns (admin.py):
SELECT ... FROM "user" WHERE "user".role = 'hod' ORDER BY "user".full_name ASC, "user".username ASC;
SELECT ... FROM "user" WHERE "user".role = 'faculty' ORDER BY "user".full_name ASC, "user".username ASC;
SELECT ... FROM "user" WHERE "user".role IN ('mentor', 'faculty') ORDER BY "user".full_name ASC, "user".username ASC;

-- Assign HOD / Faculty / Mentor:
UPDATE department SET hod_id = %(hod_id)s WHERE department.id = %(dept_id)s;
UPDATE class_group SET faculty_id = %(faculty_id)s WHERE class_group.id = %(class_id)s;
UPDATE "user" SET mentor_id = %(mentor_id)s, version_id = %(new_v)s
WHERE "user".id = %(student_id)s AND "user".version_id = %(old_v)s;

-- Bulk CSV Mapping Import (admin.py:bulk_import_mappings):
SELECT ... FROM "user" WHERE "user".username = %(username)s LIMIT 1;
-- Updates "user".mentor_id and class_group.faculty_id accordingly.
```

#### 3. User Filtering, Creation & Cascade Deletion (`_delete_user_related_records`)
```sql
-- List Users with dynamic filters:
SELECT ... FROM "user"
[JOIN class_group ON class_group.id = "user".class_group_id]
[WHERE "user".role = %(role)s AND "user".department_id = %(dept_id)s AND class_group.year = %(yr)s AND class_group.section = %(sec)s]
ORDER BY "user".role ASC, "user".full_name ASC, "user".username ASC;

-- Uniqueness checks & Insert User:
SELECT ... FROM "user" WHERE "user".username = %(username)s OR "user".email = %(email)s LIMIT 1;
SELECT ... FROM "user" WHERE "user".register_number = %(register_number)s LIMIT 1;
INSERT INTO "user" (username, email, password_hash, full_name, role, faculty_id, mentor_id,
                    department_id, class_group_id, register_number, date_of_birth, father_name,
                    leave_balance, version_id, is_blocked, api_token, token_expires_at, notifications_read_at)
VALUES (...) RETURNING "user".id;

-- Cascade cleanup before deleting a user ([admin.py:L82-L117]):
SELECT count(*) FROM "user" WHERE "user".role = 'admin'; -- ensure >= 1 admin remains
DELETE FROM api_token WHERE api_token.user_id = %(uid)s;
DELETE FROM otp_token WHERE otp_token.user_id = %(uid)s;
UPDATE audit_log SET actor_id = NULL WHERE audit_log.actor_id = %(uid)s;
DELETE FROM attendance_record WHERE attendance_record.student_id = %(uid)s OR attendance_record.marked_by = %(uid)s;
UPDATE "user" SET faculty_id = NULL WHERE "user".faculty_id = %(uid)s;
UPDATE "user" SET mentor_id = NULL WHERE "user".mentor_id = %(uid)s;
UPDATE department SET hod_id = NULL WHERE department.hod_id = %(uid)s;
UPDATE class_group SET faculty_id = NULL WHERE class_group.faculty_id = %(uid)s;
UPDATE od SET event_coordinator_id = NULL WHERE od.event_coordinator_id = %(uid)s;
SELECT ... FROM leave WHERE leave.requested_by = %(uid)s OR leave.approved_by = %(uid)s ORDER BY leave.id ASC;
SELECT ... FROM od WHERE od.requested_by = %(uid)s OR od.approved_by = %(uid)s OR od.faculty_id = %(uid)s ORDER BY od.id ASC;
DELETE FROM leave WHERE leave.id = %(leave_id)s AND leave.version_id = %(v)s;
DELETE FROM od WHERE od.id = %(od_id)s AND od.version_id = %(v)s;
DELETE FROM "user" WHERE "user".id = %(uid)s AND "user".version_id = %(v)s;
```

#### 4. Admin Clear All, Override Reviews, Reports & Audit Logs
```sql
-- Clear All Leaves / Clear All ODs:
SELECT ... FROM leave [ORDER BY leave.id ASC];
DELETE FROM leave WHERE leave.id = %(id)s AND leave.version_id = %(v)s;
SELECT ... FROM od [ORDER BY od.id ASC];
DELETE FROM od WHERE od.id = %(id)s AND od.version_id = %(v)s;

-- Admin Override Leave / OD Review (/api/v1/admin/leaves/<id>/review & /admin/ods/<id>/review):
UPDATE leave
SET status = %(status)s, approved_by = %(admin_id)s,
    review_comment = %(override_comment)s, reviewed_on = %(now)s, version_id = %(new_v)s
WHERE leave.id = %(leave_id)s AND leave.version_id = %(old_v)s;

UPDATE od
SET status = %(status)s, approved_by = %(admin_id)s,
    review_comment = %(override_comment)s, reviewed_on = %(now)s, version_id = %(new_v)s
WHERE od.id = %(od_id)s AND od.version_id = %(old_v)s;

-- Filtered Leave & OD Reports ([reports.py:query_report_rows]):
SELECT ... FROM leave JOIN "user" ON "user".id = leave.requested_by
WHERE "user".department_id = %(dept_id)s
  AND "user".class_group_id = %(class_id)s
  AND leave.status = %(status)s
  AND EXTRACT(year FROM leave.start_date) = %(year)s
  AND EXTRACT(month FROM leave.start_date) = %(month)s
ORDER BY leave.applied_on DESC;

SELECT ... FROM od JOIN "user" ON "user".id = od.requested_by
WHERE "user".department_id = %(dept_id)s
  AND "user".class_group_id = %(class_id)s
  AND od.status = %(status)s
  AND EXTRACT(year FROM od.event_date) = %(year)s
  AND EXTRACT(month FROM od.event_date) = %(month)s
ORDER BY od.applied_on DESC;

-- Audit Logs (Write & Latest 100 Read):
INSERT INTO audit_log (timestamp, actor_id, action, target_type, target_id, ip_address, details)
VALUES (%(timestamp)s, %(actor_id)s, %(action)s, %(target_type)s, %(target_id)s, %(ip_address)s, %(details)s)
RETURNING audit_log.id;

SELECT ... FROM audit_log ORDER BY audit_log.timestamp DESC LIMIT 100;
```

---

### 4.10 Email Queue & Background Scheduler

- Sources: [services/emailing.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/emailing.py), [services/scheduler.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/scheduler.py)

```sql
-- 1. Enqueue outgoing email [queue_email]:
INSERT INTO email_queue (subject, recipients, body, status, attempts, last_error, available_at, created_at, sent_at)
VALUES (%(subject)s, %(recipients_json)s, %(body)s, 'QUEUED', 0, NULL, %(now)s, %(now)s, NULL)
RETURNING email_queue.id;

-- 2. Claim batch in background worker (skipping locked rows on PostgreSQL/MySQL) [queued_email_batch]:
SELECT email_queue.id, email_queue.subject, email_queue.recipients, email_queue.body,
       email_queue.status, email_queue.attempts, email_queue.last_error,
       email_queue.available_at, email_queue.created_at, email_queue.sent_at
FROM email_queue
WHERE email_queue.status IN ('QUEUED', 'FAILED')
  AND email_queue.available_at <= %(now)s
ORDER BY email_queue.available_at ASC, email_queue.created_at ASC
LIMIT %(batch_size)s
FOR UPDATE SKIP LOCKED;

-- 3. Mark SENDING, SENT, or FAILED with backoff [process_email_queue]:
UPDATE email_queue SET status = 'SENDING', attempts = %(attempts)s WHERE email_queue.id = %(id)s;
UPDATE email_queue SET status = 'SENT', sent_at = %(now)s, last_error = NULL WHERE email_queue.id = %(id)s;
UPDATE email_queue SET status = 'FAILED', last_error = %(err)s, available_at = %(retry_at)s WHERE email_queue.id = %(id)s;

-- 4. Daily Summary Email Queries [queue_daily_summary_emails]:
SELECT ... FROM "user" WHERE "user".role = 'faculty';
SELECT ... FROM "user" WHERE "user".role = 'hod';
SELECT count(*) FROM od WHERE od.faculty_id = %(fac_id)s AND od.status = 'PENDING';
SELECT count(*) FROM leave JOIN "user" ON "user".id = leave.requested_by JOIN class_group ON class_group.id = "user".class_group_id WHERE class_group.faculty_id = %(fac_id)s AND leave.status = 'PENDING';
SELECT count(*) FROM od JOIN "user" ON "user".id = od.requested_by WHERE "user".department_id = %(dept_id)s AND od.status = 'FACULTY_APPROVED';
SELECT count(*) FROM leave JOIN "user" ON "user".id = leave.requested_by WHERE "user".department_id = %(dept_id)s AND leave.status = 'FACULTY_APPROVED';
```

---

### 4.11 Database Seeding & CLI Initialization

- Source: [services/seed.py:ensure_seed_data](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/seed.py#L7-L104) (invoked via `flask init-sample-data` or `POST /admin/initdb`)

```sql
-- Idempotent checks & inserts:
SELECT ... FROM department WHERE department.name = 'Computer Science' LIMIT 1;
INSERT INTO department (name, hod_id) VALUES ('Computer Science', NULL) RETURNING department.id;

SELECT ... FROM class_group WHERE class_group.year = 1 AND class_group.section = 'A' AND class_group.department_id = %(dept_id)s LIMIT 1;
INSERT INTO class_group (year, section, department_id, faculty_id) VALUES (1, 'A', %(dept_id)s, NULL) RETURNING class_group.id;

-- Checks User.username in ('admin', 'hod', 'faculty', 'mentor', 'coordinator', 'student') and inserts missing seed users,
-- then updates department.hod_id and class_group.faculty_id.
SELECT ... FROM "user" WHERE "user".username = %(seed_username)s LIMIT 1;
INSERT INTO "user" (...) VALUES (...) RETURNING "user".id;
UPDATE department SET hod_id = %(hod_id)s WHERE department.id = %(dept_id)s;
UPDATE class_group SET faculty_id = %(faculty_id)s WHERE class_group.id = %(cg_id)s;
```

---

## 5. Concurrency Control, Optimization & Implementation Notes

1. **Dual-Layer Concurrency Control**:
   - **Pessimistic locking**: `SELECT ... FOR UPDATE` ([workflows.py:locked_scalar](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/workflows.py#L286-L289)) protects leave submissions and leave/OD review state transitions on PostgreSQL/MySQL; `FOR UPDATE SKIP LOCKED` ([emailing.py:queued_email_batch](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/services/emailing.py#L143)) and `worker_lease` distributed leases prevent duplicate email sends and duplicate scheduled jobs across Gunicorn workers and Render instances.
   - **Optimistic locking**: `"user"`, `leave`, and `od` enforce `__mapper_args__ = {"version_id_col": version_id}`. Every `UPDATE`/`DELETE` checks `AND version_id = %(expected_version_id)s`, raising `StaleDataError` if another transaction modified the row concurrently.
2. **PostgreSQL Reserved Keyword (`"user"`)**:
   - Always quote `"user"` with double quotes when running manual SQL queries against Supabase/PostgreSQL (e.g., `SELECT * FROM "user";`).
3. **Bulk SQL Aggregations & Direct PostgreSQL Execution**:
   - `api_students`, `api_profile`, `api_dashboard`, `api_admin_departments`, and `api_admin_classes` use grouped `COUNT`/`FILTER` aggregations, eager loading (`joinedload`/`selectinload`), and composite/expression indexes directly against PostgreSQL with no Redis dependency.
4. **Role Expression Behavior**:
   - `User.role` is an SQLAlchemy `@hybrid_property` whose SQL expression (`@role.expression`) maps to `"user".role` (the permanent DB column), while in Python request contexts `X-Active-Role` or `session["active_role"]` may temporarily switch a `faculty`/`mentor` user's effective role.
