# PermiTrack — Production Rollback Plan (`audit/PRODUCTION_ROLLBACK_PLAN.md`)

**Applies To:** Deployment of `hardening/permitrack-audit-remediation` (`5f4518f..HEAD`)

---

## 1. Fast Service Rollback (< 60 Seconds, Zero DB Downgrade Required)

1. **Vercel Frontend Rollback:** Open Vercel Dashboard -> **Instant Rollback** to the prior production deployment.
2. **Render Web & Email Worker Rollback:** Open Render Dashboard -> **Manual Deploy -> Deploy specific commit** back to pre-remediation `5f4518f` (or the Oregon service URL if DNS/env still points there).
3. **Database Compatibility Guarantee:** Leave Supabase `od.status` at `VARCHAR(30)` (`f1a2b3c4d5e6`) during emergency app rollback — `VARCHAR(30)` is strictly compatible with earlier `5f4518f` SQLAlchemy code and avoids blocking on DDL locks or failing on `26`-character `EVENT_COORDINATOR_APPROVED` rows.

---

## 2. Full Git Code Rollback on `main` (Non-Destructive Revert)

If code commits must be reversed cleanly on `main`:
```bash
git revert --no-edit 767a7cc 7ca12e0 7e841b9 2753f3a 25dc220 f20d9da f0185c6
```
*(Or inspect exact commit list on `main` after merge; never force-push or rewrite history.)*

---

## 3. Optional Database Schema Downgrade (`f1a2b3c4d5e6` -> `e1f2a3b4c5d6`, Direct `:5432`)

Execute **ONLY** after rolling back backend code AND verifying zero rows exceed 20 characters:
1. Inspect existing row lengths (Direct `:5432`):
   ```sql
   SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20;
   ```
2. If `COUNT(*) > 0`:
   - Either keep `VARCHAR(30)` (recommended — zero data loss), **or** manually review/transition `"EVENT_COORDINATOR_APPROVED"` rows before downgrading. (`f1a2b3c4d5e6`'s `downgrade()` raises an error cleanly and aborts automatically if `COUNT(*) > 0`.)
3. When `COUNT(*) == 0`, execute:
   ```bash
   cd backend
   DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
     python -m flask --app app db downgrade e1f2a3b4c5d6
   ```
4. Confirm: `SELECT version_num FROM alembic_version;` returns `e1f2a3b4c5d6`.
