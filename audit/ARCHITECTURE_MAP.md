# ARCHITECTURE MAP — PermiTrack Repository, Dependency & Workflow Topology

---

## 1. Repository Structure & Mirrored Source Trees

PermiTrack contains **four overlapping/mirrored directory trees** in a single Git repository (`origin: https://github.com/Rajasudhan-17/PermiTrack-updated.git`):

| Tree | Location | Build / Deploy Consumer | Parity & Drift Notes |
| :--- | :--- | :--- | :--- |
| **Canonical Frontend** | [frontend/src/](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src), [frontend/package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/package.json), [frontend/vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json) | Vercel (`cd frontend && npm run build` -> `frontend/dist`) | `frontend/src/components/layout/MobileDrawer.tsx:107` uses `&rarr;` |
| **Root Frontend Mirror** | `src/`, [package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/package.json), [vite.config.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/vite.config.ts) | Root `npm run dev` | Byte-identical to `frontend/src/` **except** `src/components/layout/MobileDrawer.tsx:107` (`&rrArr;`) |
| **Canonical Backend (Render)** | [backend/leave_app/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app), [backend/migrations/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/migrations), [backend/tests/](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/tests), [backend/config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/config.py), [backend/requirements.txt](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/requirements.txt) | Render (`rootDir: backend` in [render.yaml](file:///c:/Users/LEN/Desktop/leave_flask_app/render.yaml)) | **Missing `backend/static/`** (`serve_spa()` fails over to `backend/templates/index.html` instead of `static/dist/index.html`) |
| **Root Backend Mirror** | `leave_app/`, `migrations/`, `tests/`, `templates/`, `static/`, [api/index.py](file:///c:/Users/LEN/Desktop/leave_flask_app/api/index.py), [config.py](file:///c:/Users/LEN/Desktop/leave_flask_app/config.py) | Root `pytest` & Vercel Python fallback (`api/index.py`) | `leave_app/`, `migrations/`, `tests/`, `templates/` match `backend/` 100%; root holds `static/` (`17` files incl. legacy `static/dist/` bundle) |

---

## 2. High-Level Runtime Architecture Diagram

```mermaid
flowchart LR
    U["Browser (Student / Faculty / Mentor / HOD / Admin)"]
    V["Vercel Edge CDN<br/>permitackfrontend.vercel.app<br/>(frontend/dist SPA)"]
    R["Render Web Service<br/>permitrack-backend-zqyz.onrender.com<br/>Gunicorn: 2 workers x 4 threads<br/>rootDir: backend"]
    W["Render Background Worker<br/>(render.yaml: permitrack-email-worker)<br/>OR embedded thread inside Web"]
    P["Supabase Transaction Pooler<br/>aws-0-ap-southeast-1.pooler.supabase.com:6543<br/>TLSv1.3 + PgBouncer"]
    D["Supabase Direct PostgreSQL 17.6<br/>db.wilbjxwwoituormvslxj.supabase.co:5432"]
    B["Brevo HTTPS API / SMTP<br/>& S3/OCI/Supabase/Local Uploads"]

    U -- "HTTPS GET (HTML/JS/CSS)" --> V
    U -- "HTTPS REST + X-API-Token<br/>(/api/v1/*)" --> R
    R -- "SQLAlchemy Pool<br/>size=5, overflow=10, recycle=300" --> P
    W -- "worker_lease + FOR UPDATE SKIP LOCKED" --> P
    P --> D
    R -- "Alembic CLI Only (port 5432)" --> D
    R -- "sync mail / S3 proofs" --> B
    W -- "queued mail retry" --> B
```

---

## 3. Application Entry Points & Module Inventory

### Frontend Entry Points & Layers
- HTML & Entry: [frontend/index.html](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/index.html) -> [frontend/src/main.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/main.tsx) -> [frontend/src/App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx)
- API Client Modules (`frontend/src/api/`): `client.ts`, `auth.ts`, `admin.ts`, `leaves.ts` (also contains `getDashboard`), `od.ts`, `profile.ts` (also contains `attendanceApi` and `notificationsApi`), `students.ts`, `index.ts` (incomplete barrel).
- Layout Shell (`frontend/src/components/layout/`): `AppShell.tsx`, `Navbar.tsx`, `NotificationMenu.tsx`, `UserMenu.tsx`, `MobileDrawer.tsx`, `PageContainer.tsx` (plus unused `frontend/src/layouts/AppLayout.tsx`).
- Pages (`frontend/src/pages/`): `LoginPage`, `StudentDashboard`, `FacultyDashboard`, `MentorDashboard`, `HodDashboard`, `AdminPage`, `StudentsListPage`, `FacultyAttendancePage`, `PendingApprovalsPage`, `MyLeavesPage`, `ApplyLeavePage`, `MyOdsPage`, `ApplyOdPage`, `ProfilePage`, `NotificationsPage` (+ unused `AttendancePage`).
- Shared Modals & UI (`frontend/src/components/`): `StudentDetailModal.tsx`, `ui/{Alert, Badge, Button, Card, Dropdown, EmptyState, FileUpload, Input, LoadingState, Modal, PageHeader, ProgressBar, ProgressRing, SectionHeader, Select, Skeleton, StatCard, StatusBadge, Textarea, Toast}`.

### Backend Entry Points, Blueprints & Services (`backend/leave_app/`)
- Entry points: [backend/app.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/app.py), [backend/leave_app/__init__.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/__init__.py) (`create_app`), [api/index.py](file:///c:/Users/LEN/Desktop/leave_flask_app/api/index.py) (`WSGIWrapper`), [backend/leave_app/commands.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/commands.py) (CLI: `process-email-queue`, `run-email-worker`, `queue-daily-summary`, `init-sample-data`).
- Middleware / Core: [extensions.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/extensions.py) (`db`, `migrate`, `mail`, `login_manager`), [security.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/security.py) (CSRF, security headers, `ProxyFix`), [models.py](file:///c:/Users/LEN/Desktop/leave_flask_app/backend/leave_app/models.py) (12 models).
- Blueprints (`backend/leave_app/blueprints/`):
  - `api.py` (`/api/v1/*` — 39 REST routes used by React SPA)
  - `main.py` (`/`, `/healthz`, `/profile`, `/students`, `/students/<id>/block|unblock`, catch-all)
  - `auth.py` (`/login`, `/logout`, `/forgot-password`, `/verify-otp`, `/switch-role`)
  - `leaves.py` (`/apply`, `/my_leaves`, `/pending`, `/review/<id>`, `/leave/<id>/upload_proof|download_letter`, `/leave_proof/<id>`, `/student/<id>/history`, `/bulk_approve_leaves`)
  - `ods.py` (`/apply_od`, `/my_ods`, `/pending_od`, `/review_od/<id>`, `/od_proof/<id>`, `/od/<id>/download_letter`, `/bulk_approve_ods`, `/bulk_import_attendance`)
  - `attendance.py` (`/attendance/mark`, `/attendance/history`)
  - `admin.py` (`/admin/*` + legacy `/initdb`, `/admin_all_ods`)
- Services (`backend/leave_app/services/`): `attendance.py`, `audit.py`, `auth_security.py`, `emailing.py`, `reports.py`, `risk_scoring.py`, `scheduler.py`, `seed.py`, `uploads.py`, `workflows.py`.

---

## 4. End-to-End Request & Coordination Flows

```mermaid
sequenceDiagram
    participant SPA as React SPA (App.tsx)
    participant API as Flask API (api.py)
    participant DB as Supabase Postgres (:6543)
    participant W as Email Worker (scheduler.py)

    SPA->>API: POST /api/v1/auth/login (identifier, password)
    API->>DB: SELECT user WHERE lower(username/email/reg#)=...
    API->>DB: INSERT api_token (SHA-256 hash, 24h) + UPDATE user.version_id
    API-->>SPA: 200 {token, user}
    SPA->>API: GET /api/v1/profile (X-API-Token)
    API->>DB: SELECT api_token JOIN user + profile counts
    API-->>SPA: 200 Profile JSON
    W->>DB: UPDATE/INSERT worker_lease ('email_worker') ON CONFLICT DO NOTHING
    W->>DB: SELECT email_queue ... FOR UPDATE SKIP LOCKED -> UPDATE SENDING (COMMIT)
    W->>W: Send via Brevo HTTPS API / SMTP (outside DB lock)
    W->>DB: UPDATE email_queue SET status='SENT'
```

---

## 5. Environment Variable Dependency Matrix

| Variable | Consumed In | Purpose | Secret / Exposure Risk |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | `config.py:74` | Primary Postgres/SQLite URI | Sensitive credential; safe in `.env` (gitignored), must use `:6543` on Render |
| `SECRET_KEY` / `LEAVE_SECRET` | `config.py:163` | Flask session & CSRF signing | Falls back to hardcoded `"local-dev-secret"` without `validate_runtime()` call |
| `APP_ENV` / `FLASK_ENV` | `config.py:161` | Selects `Development`/`Testing`/`Production` | Controls `SESSION_COOKIE_SECURE` and pool overflow |
| `CORS_ALLOWED_ORIGINS` | `config.py:168`, `__init__.py:60` | Allowed cross-origin hosts | Default `"*"` maps to regex `r".*"` with `supports_credentials=True` |
| `AUTO_CREATE_TABLES` | `__init__.py:85` | Run `db.create_all()` + column checks on boot | Default `True` in code; `"false"` in `render.yaml` |
| `ENABLE_EMBEDDED_EMAIL_WORKER` | `scheduler.py:293` | Launch daemon email poller thread inside web process | Default `"true"` in code (`"false"` in `render.yaml`) |
| `MAIL_*`, `BREVO_*` | `config.py:188-201`, `emailing.py` | Email delivery mode (`sync`/`queue`) and provider | Note `config.py:190` typo `MAIL_USE_TL` |
| `STORAGE_*`, `AWS_*`, `OCI_*` | `config.py:116-157, 203-226`, `uploads.py` | Object storage vs local disk for proof files | Production defaults to `"local"` ephemeral disk |
| `ENABLE_INITDB_ROUTE`, `INITDB_TOKEN` | `admin.py:512-524` | Guarded schema/seed trigger route | Weak fallback passwords in `seed.py` if `INIT_*` unset |
| `VITE_API_BASE_URL` | `frontend/src/api/client.ts:3` | Frontend API base URL (baked into JS bundle at Vite build) | Deployed Vercel bundle contains `/api/vi` typo (auto-repaired by client regex) |
