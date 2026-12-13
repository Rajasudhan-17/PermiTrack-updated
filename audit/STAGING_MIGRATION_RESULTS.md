# PermiTrack — Isolated Staging Migration Results (`audit/STAGING_MIGRATION_RESULTS.md`)

**Executed Against:** Isolated temporary local PostgreSQL 18 cluster (`127.0.0.1:55442`, completely separate from Supabase production).  
**Production Status:** Supabase (`wilbjxwwoituormvslxj`) remains **untouched** at `e1f2a3b4c5d6` (`od.status VARCHAR(20)`).

---

## 1. Migration Steps Executed & Observed Measurements

1. **Pre-Upgrade Staging State Verification:**
   - Stamped `e1f2a3b4c5d6` after initializing baseline schema with `od.status VARCHAR(20)` and seeding `500` students, `10` classes, `2` departments, `500` pre-existing leaves, `500` pre-existing ODs, and `2,500` attendance records.
   - Observed: `alembic_version.version_num = 'e1f2a3b4c5d6'`, `information_schema.columns.character_maximum_length = 20`, `COUNT(*) FROM od = 500`.
2. **Upgrade Execution (`e1f2a3b4c5d6` -> `f1a2b3c4d5e6`):**
   - Executed `flask_migrate.upgrade(revision="head")` directly on PostgreSQL 18 (`95.89 ms`).
   - Observed: `alembic_version.version_num = 'f1a2b3c4d5e6'`, `character_maximum_length = 30`, `COUNT(*) FROM od = 500` (all pre-existing rows intact).
3. **Downgrade & Guard Verification:**
   - **No 26-char rows (`count=0`):** `flask_migrate.downgrade(revision="e1f2a3b4c5d6")` cleanly restored `character_maximum_length = 20`, and re-upgrading cleanly restored `30`.
   - **26-char `EVENT_COORDINATOR_APPROVED` row present:** Executing `flask_migrate.downgrade(revision="e1f2a3b4c5d6")` aborted cleanly before altering DDL with:  
     `ERROR [flask_migrate] Error: Cannot safely downgrade od.status to VARCHAR(20): 1 row(s) exceed 20 characters.`
4. **Post-Upgrade Application Workflow Verification:**
   - Created an OD over HTTP (`POST /api/v1/ods` with S3 PDF proof upload) -> Coordinator approved via `POST /api/v1/ods/<id>/review` -> persisted `status = 'EVENT_COORDINATOR_APPROVED'` (`26` chars) in PG18 without truncation, followed by Mentor -> Faculty -> HOD -> `APPROVED`.

---

## 2. Rollback Implications & Operational Lock Notes

- **Locking Lesson Confirmed During Staging Setup:** Attempting `ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30)` while another connection holds an open uncommitted read transaction on `od` will block waiting for `ACCESS EXCLUSIVE` lock. Always run Alembic upgrade during low-traffic windows over Direct `:5432` and ensure long-running transactions are closed first.
- **Forward Compatibility on Rollback:** If backend code needs rollback **after** Event Coordinators approve ODs (`status = 'EVENT_COORDINATOR_APPROVED'`), keep `od.status` at `VARCHAR(30)` in PostgreSQL (pre-remediation code reads `VARCHAR(30)` without error), rather than forcing `downgrade` and risking truncation/errors until any 26-char rows complete or are archived.
