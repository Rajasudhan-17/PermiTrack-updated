# PermiTrack — Post-Remediation Performance Comparison (`PERFORMANCE_AFTER.md`)

**Important Benchmark Scope Disclosure:**
- **Production Supabase / Render was NOT modified or benchmarked after edits** (branch changes have not been migrated or deployed yet).
- **Local PostgreSQL 18 After-Benchmark:** Measured on a temporary, isolated local PostgreSQL 18 instance (`127.0.0.1:55441`, `N=10` warm requests after `2` warmups) seeded identically to `audit/PERFORMANCE_BASELINE.md` (`500` students, `10` classes, `2` departments, `1,000` leaves, `1,000` ODs, `5,000` attendance rows, `REDIS_URL` absent).
- **Frontend Bundle & Request Count After-Benchmark:** Measured via Vite `6.4.3` production build (`npm run build`), Vitest component test spies, and direct source code inspection of React fetch flows.

---

## 1. Local PostgreSQL 18 Endpoint Comparison (500 Students, 1k Leaves, 1k ODs, 5k Attendance)

Baseline references come strictly from figures recorded in [audit/BACKEND_AUDIT.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/BACKEND_AUDIT.md) and [audit/EXECUTIVE_SUMMARY.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/EXECUTIVE_SUMMARY.md). Unpaginated compatibility mode (no `?page`) is preserved alongside new `?page=1&per_page=25` server pagination (`BE-002`):

| Endpoint / Flow | Baseline (Before Remediation, Audit Reported) | After Remediation (Local PG18 `N=10` Warm) | Observed Change |
| :--- | :--- | :--- | :--- |
| `POST /api/v1/auth/login` (student) | `233.72 ms` total (`db_p50=4.42 ms`, `py_p50=229.55 ms`) | `p50=123.24 ms`, `p95=128.12 ms`, `p99=128.63 ms` (`q=4`, `db_p50=2.56 ms`, `py_p50=120.48 ms`, `196 B`) | Faster local warm timings (note CPU `scrypt` variance depends on host load; still rate-limited & scrypt-bound). |
| `GET /api/v1/dashboard` (student) | Core optimized (`2–6` queries, `< 21 ms` SQL) | `p50=4.95 ms`, `p95=5.66 ms`, `p99=5.70 ms` (`q=3`, `db_p50=1.47 ms`, `py_p50=3.18 ms`, `262 B`) | Preserved `O(1)` grouped counts; eliminates frontend duplicate mount fetches. |
| `GET /api/v1/dashboard` (admin) | Core optimized (`2–6` queries) | `p50=3.30 ms`, `p95=3.61 ms`, `p99=3.67 ms` (`q=2`, `db_p50=1.16 ms`, `py_p50=2.10 ms`, `87 B`) | Single-digit ms server execution. |
| `GET /api/v1/profile` (student) | Core optimized (`4` queries) | `p50=8.76 ms`, `p95=9.99 ms`, `p99=10.10 ms` (`q=4`, `db_p50=3.98 ms`, `py_p50=4.59 ms`, `564 B`) | Cohort/authz safety preserved without extra queries. |
| `GET /api/v1/students` (**admin, unpaginated compatibility**) | `165,400 B` payload | `p50=37.06 ms`, `p95=45.94 ms`, `p99=47.50 ms` (`q=5`, `db_p50=13.91 ms`, `py_p50=23.07 ms`, `169,779 B`) | Backward-compatible flat array preserved for legacy callers. |
| **`GET /api/v1/students?page=1&per_page=25` (admin, paginated)** | *(did not exist)* | **`p50=11.82 ms`, `p95=13.79 ms`, `p99=13.81 ms`** (`q=6`, `db_p50=4.77 ms`, `py_p50=7.15 ms`, **`8,552 B`**) | **`-95.0%` payload size** (`169.8 kB -> 8.6 kB`) & **`3.1x` faster** (`37.06 -> 11.82 ms`). |
| **`GET /api/v1/students?page=1&per_page=25` (HOD, paginated)** | *(did not exist)* | **`p50=11.58 ms`, `p95=16.01 ms`, `p99=16.48 ms`** (`q=6`, `db_p50=5.12 ms`, `py_p50=6.50 ms`, **`8,611 B`**) | Scoped to HOD department (`250` total -> `25` returned). |
| `GET /api/v1/students/<id>/detail` (faculty) | `~6` queries (unscoped IDOR!) | `p50=12.87 ms`, `p95=16.93 ms`, `p99=17.21 ms` (`q=6`, `db_p50=5.49 ms`, `py_p50=7.19 ms`, `1,402 B`) | Cohort check added with `q=6` unchanged; **2x -> 1x** call in UI (`FE-002`). |
| `GET /api/v1/pending` (faculty) | Core optimized (`5` queries) | `p50=14.89 ms`, `p95=47.72 ms`, `p99=63.56 ms` (`q=5`, `db_p50=5.78 ms`, `py_p50=9.30 ms`, `20,206 B`) | No longer fetched unnecessarily on staff dashboards (`FE-006`). |
| `GET /api/v1/attendance/sheet` (50 students) | `5–6` queries | `p50=9.10 ms`, `p95=10.72 ms`, `p99=11.36 ms` (`q=6`, `db_p50=3.29 ms`, `py_p50=5.75 ms`, `7,484 B`) | Cohort check enforced; `AbortController` guards fast UI switching. |
| `GET /api/v1/notifications` (faculty) | `~6` queries (fired `2–3x` per page!) | `p50=11.25 ms`, `p95=12.20 ms`, `p99=12.38 ms` (`q=6`, `db_p50=4.65 ms`, `py_p50=6.37 ms`, `5,271 B`) | Fixed `reviewed_on` unread logic; deduplicated to **1x** via `NotificationsContext` (`FE-001`). |
| `GET /api/v1/admin/stats` | Core optimized (`2` queries) | `p50=4.21 ms`, `p95=4.85 ms`, `p99=4.96 ms` (`q=2`, `db_p50=1.58 ms`, `py_p50=2.65 ms`, `137 B`) | Paired with targeted per-tab admin refreshes (`FE-004`). |
| `GET /api/v1/admin/users` (505 unpag) -> **`?page=1&per_page=25`** | `155,753 B` (`62–68 ms` CPU py serialization range) | `21.48 ms` unpag (`161,117 B`) -> **`p50=9.07 ms`, `p95=10.52 ms`, `p99=11.23 ms`** (`q=3`, `db_p50=4.51 ms`, `py_p50=4.45 ms`, **`7,854 B`**) | **`-95.1%` payload size** (`161.1 kB -> 7.9 kB`). |
| `GET /api/v1/admin/all-leaves` (1000 unpag) -> **`?page=1&per_page=25`** | `176,383 B` | `29.69 ms` unpag (`191,283 B`) -> **`p50=6.17 ms`, `p95=6.91 ms`, `p99=6.95 ms`** (`q=3`, `db_p50=2.55 ms`, `py_p50=3.51 ms`, **`4,862 B`**) | **`-97.5%` payload size** (`191.3 kB -> 4.9 kB`), **`4.8x` faster** (`29.69 -> 6.17 ms`). |
| `GET /api/v1/admin/all-ods` (1001 unpag) -> **`?page=1&per_page=25`** | `131,383 B` | `27.98 ms` unpag (`143,539 B`) -> **`p50=6.60 ms`, `p95=8.27 ms`, `p99=8.36 ms`** (`q=3`, `db_p50=2.81 ms`, `py_p50=3.80 ms`, **`3,686 B`**) | **`-97.4%` payload size** (`143.5 kB -> 3.7 kB`), **`4.2x` faster** (`27.98 -> 6.60 ms`). |
| `GET /api/v1/admin/reports?format=csv` | *(only SSR `/admin/reports` existed)* | `p50=35.47 ms`, `p95=85.36 ms`, `p99=85.71 ms` (`q=2`, `db_p50=5.97 ms`, `py_p50=28.89 ms`, `120,582 B`) | Authenticated CSV/PDF export with formula neutralization (`FE-009` / `SEC-010`). |
| `POST /api/v1/ods/<id>/review` (`EVENT_COORDINATOR_APPROVED`) | **404 Not Found / Postgres `VARCHAR(20)` crash** | **`status=200`**, `22.06 ms` (`q=11`, `db=6.27 ms`) | 4-stage OD review unblocked end-to-end on PG18. |

---

## 2. Frontend Bundle & Request Waterfall Comparison

| Metric | Baseline (`5f4518f`) | After Remediation (`7e841b9`) | Measured Gain |
| :--- | :--- | :--- | :--- |
| Initial Entry JS Bundle (`vite build`) | `363.93 kB` (`88.04 kB` gzip) | **`213.62 kB` (`62.39 kB` gzip)** (`index-CWH5h_4x.js`) | **`-41.3%` raw JS**, **`-29.1%` gzipped initial JS** (AdminPage `33.69 kB` / `7.49 kB` gzip, dashboards & pages split into `16` lazy route chunks) |
| Initial CSS Bundle | `34.59 kB` (`~6.94 kB` gzip) | `34.32 kB` (`6.96 kB` gzip) | Stable |
| Notifications Request per Page Load (`FE-001`) | `2x` (`Navbar` desktop + mobile mounts) or `3x` (with `StudentDashboard`) | **`1x`** via shared `NotificationsContext` (`verified in Vitest spy`) | **`-50%` to `-67%` notifications traffic** |
| Student Detail Modal Open (`FE-002`) | `2x GET /api/v1/students/{id}/detail` | **`1x GET /api/v1/students/{id}/detail`** (`verified in Vitest spy`) | **`-50%` student detail requests** |
| Student Dashboard Post-Apply Flow (`FE-003`) | `5` background GET reloads immediately before navigating to `/my-leaves` or `/my-ods` | **`0`** extra pre-navigation reloads | Eliminates `5` wasted requests per submit |
| AdminPage Initial Load & Per-Mutation Cost (`FE-004`) | `7` eager unpaginated fetches (`~465 kB` payload at 500u/1kl/1kod) + all `7` reloaded on every mutation | Lazy per-tab loading + `page=1&per_page=25` (`~8 kB` / tab) + targeted slice/stats refresh on mutations | **`~95%+` payload reduction** on initial render & post-mutation reload |
| Hashed Static Asset Caching (`FE-008`) | `Cache-Control: public, max-age=0, must-revalidate` (Vercel default) | `public, max-age=31536000, immutable` on `/assets/(.*)` + `no-store` on `/index.html` (`frontend/vercel.json`) | Eliminates asset revalidation round-trips once deployed |

---

## 3. Infrastructure Latency Projection (Not Yet Measured Live After Deploy)

- **Baseline Live Render Finding (`PERFORMANCE_BASELINE.md`):** On baseline production (`5f4518f`), Render's `/healthz` (`1` trivial `SELECT 1`) measured **`p50=976.7 ms` vs `GET /` `p50=287.6 ms`**, proving **`~689 ms` WAN round-trip overhead** per DB query because Render was hosted in Oregon/US while Supabase (`aws-0-ap-southeast-1`) is in Singapore.
- **Expected Production Effect After Region Co-Location:** Moving Render Web Service + Background Worker to **Render Singapore (`singapore`)** puts both Flask and Supabase in `ap-southeast-1`, projecting DB RTT reduction from `~689 ms` per query toward `< 15–30 ms` per multi-query request. **This live latency gain has NOT been measured yet because no Render migration or deployment has been executed.**
