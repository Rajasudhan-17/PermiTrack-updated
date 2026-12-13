# PERFORMANCE BASELINE — Measured Metrics, Percentiles & Methodology

---

## 1. Measurement Environments & Methodology

All metrics below were directly measured without mutating production user/request data:
1. **Local PostgreSQL 18 Benchmark (`task-5345`, `task-5431`):** Temporary PostgreSQL 18 cluster seeded with `500` students, `10` classes, `2` departments, `1,000` leaves, `1,000` ODs, `5,000` attendance rows. `N = 10` warm requests per endpoint measured SQLAlchemy `before_cursor_execute`/`after_cursor_execute` SQL time (`db_p50`), remaining Python/ORM/JSON time (`py_p50`), total Flask latency (`p50`/`p95`/`p99`), and byte size.
2. **Live Supabase Transaction Pooler (`aws-0-ap-southeast-1.pooler.supabase.com:6543`, `task-5418`, `task-5424`):** Direct view invocation inside `SET TRANSACTION READ ONLY` transactions against live `PostgreSQL 17.6` (`67` users, `100` tokens, `32` audit logs, `3` attendance rows) over WAN (`India -> Singapore`). *Note: View functions were called without `/api/v1` wrapper token query (add `+1` query `api_token JOIN user` per authenticated request).*
3. **Live Render + Vercel HTTP Check (`task-5417`):** `N = 10` HTTP probes over TLS to `https://permitrack-backend-zqyz.onrender.com` and `https://permitackfrontend.vercel.app`.
4. **Frontend Bundle Measurement (`task-5417`):** Byte and `gzip -9` sizing of `frontend/dist/`.

---

## 2. Backend Endpoint Latency, DB vs Python Breakdown & Query Counts

### A. Temporary PostgreSQL 18 (`500` Students, `1k` Leaves, `1k` ODs, `5k` Attendance, `N=10` Warm)

| Endpoint | Queries | Payload Bytes | Total `p50` | Total `p95`/`p99` | SQL `db_p50` | Python/JSON `py_p50` | Primary Driver |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `POST /api/v1/auth/login` (`reg#`) | `4` | `190 B` | `233.72 ms` | `292.02 ms` | `4.42 ms` | **`229.55 ms`** | CPU `scrypt:32768:8:1` password hash check |
| `GET /api/v1/dashboard` (admin) | `2` | `87 B` | `6.82 ms` | `43.17 ms` | `2.54 ms` | `4.42 ms` | Single scalar subquery aggregation |
| `GET /api/v1/dashboard` (student) | `3` | `263 B` | `10.81 ms` | `27.48 ms` | `3.16 ms` | `7.57 ms` | Grouped attendance + scalar counts |
| `GET /api/v1/profile` (student) | `4` | `553 B` | `21.39 ms` | `45.05 ms` | `9.09 ms` | `10.40 ms` | `joinedload` + subqueries |
| `GET /api/v1/students` (faculty, `50`) | `5` | `16,691 B` | `22.60 ms` | `37.50 ms` | `8.28 ms` | `13.50 ms` | Bulk grouped attendance/leave/OD |
| `GET /api/v1/students` (admin, **`500`**) | `5` | **`165,400 B`** | `57.88 ms` | `66.45 ms` | `20.57 ms` | **`37.27 ms`** | Unpaginated 500-row JSON serialization |
| `GET /api/v1/pending` (faculty) | `5` | `17,566 B` | `26.24 ms` | `43.36 ms` | `9.87 ms` | `16.37 ms` | Batch risk scoring + `joinedload` |
| `GET /api/v1/attendance/sheet` (`50`) | `6` | `7,334 B` | `20.54 ms` | `35.17 ms` | `7.85 ms` | `13.53 ms` | Class students + date leaves/ODs |
| `GET /api/v1/notifications` (fac) | `6` | `5,151 B` | `23.11 ms` | `53.85 ms` | `10.13 ms` | `12.10 ms` | Combined pending + audit feed |
| `GET /api/v1/students/<id>/detail` | `6` | `1,003 B` | `18.78 ms` | `43.99 ms` | `8.12 ms` | `10.40 ms` | Summary + student history |
| `GET /api/v1/admin/users` (**`503`**) | `2` | **`155,753 B`** | `52.96 ms` | `222.70 ms` | `12.96 ms` | **`38.44 ms`** | Unpaginated 503 ORM row hydration |
| `GET /api/v1/admin/all-leaves` (**`1k`**) | `2` | **`176,383 B`** | `77.68 ms` | `152.65 ms` | `9.42 ms` | **`68.18 ms`** | Unpaginated 1,000-row serialization |
| `GET /api/v1/admin/all-ods` (**`1k`**) | `2` | **`131,383 B`** | `71.69 ms` | `176.53 ms` | `9.48 ms` | **`62.24 ms`** | Unpaginated 1,000-row serialization |

### B. Live Supabase Transaction Pooler (`port 6543`, Read-Only Views, `N=10`, WAN RTT Included)

| Endpoint (View Only) | View SQL Queries | Bytes | Total `p50` | Total `p95`/`p99` | SQL `db_p50` | Python `py_p50` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/dashboard` (admin) | `1` | `80 B` | `45.1 ms` | `68.1 ms` | `42.7 ms` | `1.74 ms` |
| `GET /api/v1/dashboard` (student) | `2` | `259 B` | `106.7 ms` | `178.7 ms` | `96.5 ms` | `3.63 ms` |
| `GET /api/v1/profile` (student) | `3` | `574 B` | `170.4 ms` | `614.1 ms` | `159.7 ms` | `8.57 ms` |
| `GET /api/v1/students` (admin, `67` users) | `4` | `20,817 B` | `280.9 ms` | `606.1 ms` | `273.5 ms` | `8.39 ms` |
| `GET /api/v1/pending` (mentor) | `4` | `607 B` | `222.9 ms` | `321.8 ms` | `214.6 ms` | `7.20 ms` |
| `GET /api/v1/attendance/sheet` | `5` | `8,859 B` | `434.9 ms` | `1066.1 ms` | `392.0 ms` | `9.54 ms` |
| `GET /api/v1/notifications` (fac) | `5` | `3 B` | `275.5 ms` | `684.2 ms` | `264.1 ms` | `9.99 ms` |
| `GET /api/v1/admin/stats` | `1` | `128 B` | `62.6 ms` | `82.8 ms` | `54.7 ms` | `3.50 ms` |
| `GET /api/v1/admin/users` (`67` users) | `1` | `22,102 B` | `250.1 ms` | `1745.8 ms` | `240.9 ms` | `8.39 ms` |
| `GET /api/v1/admin/departments` | `3` | `220 B` | `141.7 ms` | `591.1 ms` | `137.8 ms` | `4.05 ms` |
| `GET /api/v1/admin/classes` | `2` | `308 B` | `102.5 ms` | `112.6 ms` | `100.1 ms` | `2.60 ms` |
| `GET /api/v1/admin/all-leaves` | `1` | `196 B` | `45.6 ms` | `88.7 ms` | `43.5 ms` | `2.19 ms` |
| `GET /api/v1/admin/all-ods` | `1` | `145 B` | `46.6 ms` | `178.9 ms` | `43.7 ms` | `1.85 ms` |
| `GET /api/v1/admin/audit-logs` | `1` | `5,970 B` | `60.6 ms` | `118.6 ms` | `58.1 ms` | `2.35 ms` |

---

## 3. Live Render & Vercel Network Measurements (`N=10`)

| Target | Status | Size | `min` | `p50` | `p95` | Observation |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| Render `GET /` (No DB) | `200` | `2,910 B` | `266.5 ms` | `287.6 ms` | `433.6 ms` | Baseline HTTP/TLS + Gunicorn |
| Render `OPTIONS /api/v1/auth/login` | `200` | `0 B` | `244.5 ms` | `274.4 ms` | `744.0 ms` | CORS preflight (`max_age=86400`) |
| Render `GET /api/v1/dashboard` (Unauth) | `401` | `42 B` | `271.8 ms` | `282.9 ms` | `1025.1 ms` | Missing token early exit |
| Render `GET /healthz` (`1` DB query) | `200` | `16 B` | `953.5 ms` | **`976.7 ms`** | **`2186.3 ms`** | **`+689 ms` delta vs `/` (`SELECT 1` cross-region RTT!)** |
| Render `GET /healthz` (Cold wakeup) | `200` | `16 B` | `3095.2 ms` | — | — | Observed on `-hibernate-` dyno wake (`task-5394`) |
| Vercel `/` (HTML) | `200` | `865 B` | `407.2 ms` (1x) | — | — | `cache-control: public, max-age=0, must-revalidate` |
| Vercel `/assets/index-yZbXaNvP.js` | `200` | `89,172 B` (wire) | `138.9 ms` (1x) | — | — | `cache-control: public, max-age=0, must-revalidate` (missing immutable) |

---

## 4. PostgreSQL 18 `EXPLAIN (ANALYZE, BUFFERS)` Plan Summary

- `ix_user_mentor_id`: `Seq Scan` (`0.286 ms`) -> `Index Scan` (`0.122 ms`, index-forced `0.115 ms`, `buffers=5`).
- `leave` monthly filter: `EXTRACT()` `Seq Scan` (`1.143 ms`) -> sargable range filter (`0.288 ms`).
- `ix_leave_status_start_end`: eliminated filter discards (`34` rows removed, `17` buffers -> `0` rows removed, `5` buffers, `0.311 ms`).
- `ix_od_status_event_date`: eliminated filter discards (`17` rows removed, `14` buffers -> `0` rows removed, `2` buffers, `0.203 ms`).
- `ix_user_lower_*` (`3`-branch login): `BitmapOr` across `username`, `email`, `register_number` (`0.314 ms` index-forced).

---

## 5. Measurement Limitations & Frontend Timing Notes

- **Authenticated Render Live Flows:** Deliberately avoided executing `POST /auth/login` or write flows against live Render/Supabase to protect production data (`login_attempt`/`api_token` tables).
- **Frontend Browser Rendering Time:** Browser DOM/React Profiler traces (FCP, LCP, React commit duration) were **not** executed in a headless browser during this CLI audit; frontend findings are static code analyses paired with exact `frontend/dist/` bundle/gzip sizing (`363,896 B` raw JS / `87,466 B` gzip) and live Vercel header timing.
- **Hypothesis Marked Clearly:** Given `Render /healthz` (`p50=976.7 ms` vs `GET / p50=287.6 ms`, `+689 ms` for one `SELECT 1`), endpoints requiring `5–6` sequential DB queries (`/api/v1/attendance/sheet`, `/api/v1/notifications`, `/api/v1/students`) are projected to experience `~2.5–4.5s` server latency from Render's current region when communicating across continents to Singapore (`aws-0-ap-southeast-1`) unless Render and Supabase are co-located in Singapore or queries are further consolidated.
