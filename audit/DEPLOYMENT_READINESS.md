# PermiTrack — Production Deployment Readiness (`DEPLOYMENT_READINESS.md`)

**Status:** **Local Code & Tests Complete; Production Migration & Deployment NOT Executed (Awaiting Approval)**  
**Target Branch:** `hardening/permitrack-audit-remediation` (base `5f4518f`)

---

## 1. Environment Variables & Secret Requirements

### Render Web Service (`permitrack-backend`) & Worker (`permitrack-email-worker`)
| Variable | Required Value / Constraints | Why Changed in Remediation |
| :--- | :--- | :--- |
| `APP_ENV` | `production` | Activates `Config.validate_runtime(app)` strict boot validation (`SEC-007`) |
| `SECRET_KEY` | Explicit random string (`>= 16` chars, non-default) | Runtime boot refuses weak or default dev keys in production (`SEC-007`) |
| `DATABASE_URL` | Supabase Transaction Pooler `:6543` (`?sslmode=require`) | `postgresql://postgres.wilbjxwwoituormvslxj:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require` |
| `CORS_ALLOWED_ORIGINS` | `https://permitackfrontend.vercel.app` | Wildcard `*` with `supports_credentials=True` now rejected at boot (`SEC-005`, `render.yaml`) |
| `AUTO_CREATE_TABLES` | `"false"` | Schema changes managed strictly via Alembic |
| `ENABLE_EMBEDDED_EMAIL_WORKER` | `"false"` | Single dedicated Render background worker processes `email_queue` |
| `MAIL_DELIVERY_MODE` | `"queue"` *(recommended once worker is live)* or `"sync"` | `"queue"` avoids external Brevo HTTP timeout stalls on API requests (`BE-004`) |
| **Mail Credentials** | `BREVO_API_KEY` + `MAIL_DEFAULT_SENDER` (or `MAIL_SERVER` + credentials) | Non-testing production `send_email` now fails loudly instead of writing plaintext `.txt` files (`BE-007`) |
| `STORAGE_BACKEND` | Configure object storage (Supabase Storage / S3 / OCI) or persistent disk | Local Render disk is ephemeral across deploys (`BE-005` / `OPS-002`) |
| `REDIS_URL` | **Must remain unset / absent** | PostgreSQL-only architecture |

### Vercel Frontend (`permitackfrontend`)
| Variable | Expected Value | Notes |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://permitrack-backend-zqyz.onrender.com/api/v1` | **Important:** Audit `OPS-008` observed a `/api/vi` typo in live Vercel config — verify/correct to `/api/v1` before promoting! |

---

## 2. Render & Vercel Configuration Prepared (Not Yet Applied Live)

- **`render.yaml`:**
  - `permitrack-backend`: `rootDir: backend`, `startCommand: gunicorn -b 0.0.0.0:$PORT --workers 2 --threads 4 app:app`, `CORS_ALLOWED_ORIGINS: "https://permitackfrontend.vercel.app"`.
  - `permitrack-email-worker`: `rootDir: backend`, `startCommand: flask --app app run-email-worker`.
  - Never pass `--preload` to Gunicorn when background startup hooks run; keep `max_connections` headroom safe (`2 workers * 4 threads`, SQLAlchemy `pool_size=5, max_overflow=10`).
- **`frontend/vercel.json`:**
  - Immutable 1-year browser cache for hashed build assets (`/assets/(.*)` -> `Cache-Control: public, max-age=31536000, immutable`).
  - `Cache-Control: no-store, must-revalidate` on `/index.html`.
  - Security headers on `/(.*)`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 3. Render Singapore (`singapore`) Region Migration Assessment

- **Audit Evidence (`PERFORMANCE_BASELINE.md` / `EXECUTIVE_SUMMARY.md`):**
  - Baseline Render `/healthz` (`1` trivial `SELECT 1`) showed `p50=976.7 ms` vs `GET /` `p50=287.6 ms` (`+689 ms` WAN round-trip gap per query) because Render's existing service runs in Oregon (US) while Supabase PostgreSQL (`aws-0-ap-southeast-1`) runs in Singapore.
  - Endpoints executing `4–6` sequential queries incur ~`2.5–4.5s` network wait in Oregon regardless of local PG18 speed (`3–15 ms`).
- **Required Render Region Migration Steps (Awaiting Owner Execution):**
  1. Render does **not** allow in-place region change on an existing Web Service: create a new Render Web Service (`permitrack-backend-sg`) + dedicated Background Worker (`permitrack-email-worker-sg`) in Render **Singapore (`singapore`)** using the same Blueprint (`render.yaml`).
  2. Copy all production secret environment variables (`DATABASE_URL` Transaction Pooler `:6543`, `SECRET_KEY`, Brevo mail secrets, `CORS_ALLOWED_ORIGINS=https://permitackfrontend.vercel.app`, `AUTO_CREATE_TABLES=false`, `ENABLE_EMBEDDED_EMAIL_WORKER=false`).
  3. Update `VITE_API_BASE_URL` on Vercel to point to the new Singapore Render backend URL (`https://<sg-service>.onrender.com/api/v1`) or custom domain, then redeploy Vercel and retire the old Oregon Render services.

---

## 4. Pre-Deployment Approval Checklist

- [ ] Owner approves running Alembic `f1a2b3c4d5e6` (`ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30)`) over direct port `:5432` against Supabase.
- [ ] Verify production Supabase `"user"` rows contain zero plaintext passwords (`password_hash LIKE 'scrypt:%'` or `'pbkdf2:%'`) before enforcing `SEC-001`.
- [ ] Verify/fix `VITE_API_BASE_URL` (`/api/v1`, not `/api/vi`) in Vercel environment variables.
- [ ] Owner confirms non-testing `SECRET_KEY`, `CORS_ALLOWED_ORIGINS`, mail provider env vars, and Render service region/deploy trigger.
- [ ] Configure persistent proof storage (`STORAGE_BACKEND` / Render Disk) before production reliance on uploaded medical/OD attachments.
