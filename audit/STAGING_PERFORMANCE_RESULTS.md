# PermiTrack — Isolated Staging Performance Results (`audit/STAGING_PERFORMANCE_RESULTS.md`)

**Test Harness & Environment:**
- **Backend HTTP Server:** Threaded Werkzeug WSGI server over loopback HTTP (`127.0.0.1`), `APP_ENV=production`, connected to isolated PostgreSQL 18 (`127.0.0.1:55442`) (`500` students, `10` classes, `2` departments, `500` leaves, `500` ODs, `2,500` attendance rows, `ANALYZE` executed).
- **Important Disclosure:** All timings below measure **isolated local staging (loopback TCP + PG18 + local mock S3)**. Live hosted Render/Vercel/Supabase production performance (WAN RTT, cold-start process hibernation, real S3/Brevo network hops) cannot be measured without live deployment and is **NOT** claimed here.

---

## 1. Cold-Start vs Warm Latency & Connection Acquisition

| Phase / Metric | Measured Result (Local WSGI + PG18) | Notes |
| :--- | :--- | :--- |
| **Cold-Start `GET /healthz`** | `16.92 ms` | First HTTP request + initial DB pool handshake after WSGI boot |
| **Cold-Start `POST /api/v1/auth/login`** | `189.86 ms` | First login including scrypt verification + APIToken insert |
| **DB Pool Connection Checkout (`N=10` warm)** | `p50=0.401 ms`, `p95=0.904 ms`, `p99=1.144 ms` | `pool_pre_ping=True`, `pool_size=5`, `max_overflow=10` |
| **First Object-Storage Proof Upload (`boto3` PUT)** | `2,768.47 ms` | First request initializes `boto3` S3 client service model on Windows |
| **Object-Storage Protected Download** | `17.77 ms` total (`16.58 ms` API `302` redirect + `1.19 ms` mock S3 `GET`) | Real cloud bucket WAN RTT will exceed local loopback `1.19 ms` |

---

## 2. Warm HTTP Staging Latency (`N=10` Warm after `2` Warmups) vs `audit/PERFORMANCE_AFTER.md`

*(Note: Staging measurements use real HTTP sockets over loopback `127.0.0.1`, whereas [PERFORMANCE_AFTER.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PERFORMANCE_AFTER.md) used in-process `FlaskClient`. SQL query counts and SQL execution times remain identically low across both.)*

| Endpoint | Queries | Staging HTTP `p50` | Staging HTTP `p95` | Staging HTTP `p99` | SQL `p50` | Backend `py_p50` | Payload Bytes | `PERFORMANCE_AFTER.md` (`test_client` `p50` / `bytes`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `POST /api/v1/auth/login` (student) | `6` | `147.61 ms` | `156.30 ms` | `156.89 ms` | `3.05 ms` | `144.25 ms` | `200 B` | `123.24 ms` (`2.56 ms` DB) / `196 B` |
| `GET /api/v1/dashboard` (student) | `3` | `20.67 ms` | `25.79 ms` | `26.27 ms` | `1.43 ms` | `19.42 ms` | `260 B` | `4.95 ms` (`1.47 ms` DB) / `262 B` |
| `GET /api/v1/dashboard` (admin) | `2` | `6.74 ms` | `27.16 ms` | `28.44 ms` | `1.14 ms` | `5.45 ms` | `85 B` | `3.30 ms` (`1.16 ms` DB) / `87 B` |
| `GET /api/v1/profile` (student) | `4` | `10.22 ms` | `24.41 ms` | `25.08 ms` | `3.41 ms` | `6.54 ms` | `568 B` | `8.76 ms` (`3.98 ms` DB) / `564 B` |
| `GET /api/v1/students?page=1&per_page=25` (admin) | `6` | `25.41 ms` | `34.73 ms` | `34.82 ms` | `3.22 ms` | `21.69 ms` | `8,821 B` | `11.82 ms` (`4.77 ms` DB) / `8,552 B` |
| `GET /api/v1/students/<id>/detail` (hod) | `6` | `11.06 ms` | `29.52 ms` | `32.23 ms` | `3.42 ms` | `7.53 ms` | `1,053 B` | `12.87 ms` (`5.49 ms` DB) / `1,402 B` |
| `GET /api/v1/attendance/sheet` (50 st) | `7` | `22.58 ms` | `34.69 ms` | `34.81 ms` | `3.17 ms` | `19.29 ms` | `7,734 B` | `9.10 ms` (`3.29 ms` DB) / `7,484 B` |
| `GET /api/v1/notifications` (student) | `4` | `21.50 ms` | `27.93 ms` | `29.36 ms` | `1.55 ms` | `19.96 ms` | `788 B` | *(faculty `6` q: `11.25 ms`)* |
| `GET /api/v1/admin/stats` | `2` | `14.79 ms` | `30.22 ms` | `30.64 ms` | `1.53 ms` | `13.14 ms` | `135 B` | `4.21 ms` (`1.58 ms` DB) / `137 B` |
| `GET /api/v1/admin/users?page=1&per_page=25` | `3` | `21.10 ms` | `29.95 ms` | `30.67 ms` | `4.05 ms` | `17.05 ms` | `7,970 B` | `9.07 ms` (`4.51 ms` DB) / `7,854 B` |
| `GET /api/v1/admin/all-leaves?page=1&per_page=25` | `3` | `19.75 ms` | `31.18 ms` | `32.59 ms` | `2.10 ms` | `17.68 ms` | `5,025 B` | `6.17 ms` (`2.55 ms` DB) / `4,862 B` |
| `GET /api/v1/admin/all-ods?page=1&per_page=25` | `3` | `19.72 ms` | `26.84 ms` | `27.92 ms` | `2.18 ms` | `17.61 ms` | `3,820 B` | `6.60 ms` (`2.81 ms` DB) / `3,686 B` |
| `GET /api/v1/admin/reports?format=csv` (500 rows) | `2` | `38.08 ms` | `82.86 ms` | `89.45 ms` | `4.16 ms` | `34.03 ms` | `65,134 B` | `35.47 ms` (`5.97 ms` DB, 1k rows `120,582 B`) |

---

## 3. Frontend Initial & Route Chunk Sizes (`npm run build`, `5.33s`)

- **Initial Entry Bundle:** `dist/assets/index-BZTW_vLc.js` = **`213.67 kB` (`62.39 kB` gzip)** + `index-ihStk5Md.css` = `34.32 kB` (`6.96 kB` gzip) (vs `363.93 kB` / `88.04 kB` gzip baseline on `5f4518f`).
- **Lazy Route Chunks Loaded On Demand:** `AdminPage-Iv_kqyb1.js` (`33.69 kB` / `7.49 kB` gzip), `ProfilePage-CnDClYCQ.js` (`21.47 kB` / `4.09 kB` gzip), `StudentDashboard-B5ce-sk8.js` (`18.84 kB` / `5.62 kB` gzip), `PendingApprovalsPage-Dop3u4ht.js` (`7.31 kB` / `2.67 kB` gzip), plus per-page/icon split chunks (`0.30–10.84 kB` raw).
- *(Browser FCP/TTI telemetry against live Vercel CDN must be collected after preview/production frontend deployment.)*
