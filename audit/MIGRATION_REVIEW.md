# PermiTrack — Alembic Migration Review (`f1a2b3c4d5e6`)

**Status:** **Prepared & Verified Offline / Ephemeral Only — NOT Executed Against Supabase Production**  
**Prepared Migration File:**
- `backend/migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py`
- `migrations/versions/f1a2b3c4d5e6_widen_od_status_varchar30.py` (root parity mirror)

---

## 1. Migration Metadata & Chain Verification

- **Revision:** `f1a2b3c4d5e6`
- **Down Revision:** `e1f2a3b4c5d6` (confirmed live Supabase `alembic_version.version_num` from Baseline Audit)
- **Target Table / Column:** `od.status`
- **ORM Sync:** `backend/leave_app/models.py` (`OD.status = db.Column(db.String(30), default=RequestStatus.PENDING.value, nullable=False)`)

---

## 2. Exact Generated PostgreSQL DDL (`flask db upgrade e1f2a3b4c5d6:f1a2b3c4d5e6 --sql`)

```sql
BEGIN;

ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(30);

UPDATE alembic_version SET version_num='f1a2b3c4d5e6' WHERE alembic_version.version_num = 'e1f2a3b4c5d6';

COMMIT;
```

### Guarded Downgrade Path
The `downgrade()` function executes a pre-check before shrinking the column back to `VARCHAR(20)`:
```sql
SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20;
```
If `long_rows > 0`, Alembic aborts with a `RuntimeError` explaining how many rows exceed 20 characters so production Event Coordinator approvals (`"EVENT_COORDINATOR_APPROVED"`, `26` chars) are never silently truncated during rollback. Otherwise it runs `ALTER TABLE od ALTER COLUMN status TYPE VARCHAR(20)`.

---

## 3. Data Compatibility & Lock Safety on Supabase

- **Zero Table Rewrite:** In PostgreSQL, widening `VARCHAR(20)` -> `VARCHAR(30)` is a fast metadata-only `ALTER COLUMN TYPE` operation (no table rewrite, preserves all indexes/constraints including `ix_od_event_coordinator_status` and `ix_od_status_event_date`). It acquires an `ACCESS EXCLUSIVE` lock very briefly on `od`.
- **Direct Connection Requirement:** Alembic DDL commands **must** use the direct Supabase PostgreSQL connection on port **`5432`** (never PgBouncer transaction pooler `:6543`).

---

## 4. Mandatory Migration-First Release Sequence

> **CRITICAL RELEASE ORDER:** Do NOT deploy Phase 2 backend code (`25dc220`+) while `od.status` in Supabase is still `VARCHAR(20)`. If an Event Coordinator approves an OD request via `POST /api/v1/ods/<id>/review` before the migration runs, PostgreSQL will raise `StringDataRightTruncation` (`DataError`).

1. **Take/Verify Snapshot:** Confirm Supabase PITR or logical backup before applying DDL.
2. **Pre-Flight Check (Direct `:5432`):**
   ```bash
   cd backend
   DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
     python -m flask --app app db current
   # Expected BEFORE upgrade: e1f2a3b4c5d6 (head)
   ```
3. **Execute Upgrade (Direct `:5432`, Only After Explicit Approval):**
   ```bash
   DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
     python -m flask --app app db upgrade
   ```
4. **Verify Post-Migration State:**
   - `python -m flask --app app db current` outputs `f1a2b3c4d5e6 (head)`.
   - `SELECT version_num FROM alembic_version;` returns `f1a2b3c4d5e6`.
   - `SELECT character_maximum_length FROM information_schema.columns WHERE table_name='od' AND column_name='status';` returns `30`.
5. **Only After Step 4 Succeeds:** Deploy backend commit (`hardening/permitrack-audit-remediation` merged into `main`) to Render Web Service + Email Worker, and frontend to Vercel.
