# PermiTrack — Remediation Rollback Plan (`ROLLBACK_PLAN.md`)

**Branch:** `hardening/permitrack-audit-remediation` (based on `5f4518f`)

---

## 1. Application Code Rollback (Git / Render / Vercel)

Because each remediation phase was committed cleanly without squashing or rewriting `5f4518f`, changes can be reverted cleanly per phase or globally back to baseline:

| Scope to Roll Back | Git Command / Action | Notes |
| :--- | :--- | :--- |
| Full rollback to audited baseline | `git checkout 5f4518f` (or `git revert 7e841b9 2753f3a 25dc220 f20d9da f0185c6`) | Restores exact pre-remediation codebase. Note security vulnerabilities (`SEC-001`..`SEC-008`) would return if reverting Phase 1A/1B. |
| Roll back Phase 4 reliability/tests/CI only | `git revert 7e841b9` | Keeps security, OD review, and performance pagination intact. |
| Roll back Phase 3 frontend/pagination only | `git revert 2753f3a` | Restores unpaginated frontend & SSR report links. |
| Roll back Phase 2 REST OD review (`BE-001`) | `git revert 25dc220` | Restores pre-Phase 2 `api.py` (non-admin REST OD review returns 404). |
| Render / Vercel Instant Dashboard Rollback | Promote previous deployment in Render Dashboard ("Manual Deploy -> Previous Commit") and Vercel Dashboard ("Instant Rollback"). | Takes < 60 seconds without Git rewrite. |

---

## 2. Database Migration Rollback (`f1a2b3c4d5e6` -> `e1f2a3b4c5d6`)

If `f1a2b3c4d5e6` has been executed in production and needs reversal:

1. **Check for 26-char rows first (Direct `:5432`):**
   ```sql
   SELECT COUNT(*) FROM od WHERE LENGTH(status) > 20;
   ```
2. **Pre-condition:** If any `od` rows hold `EVENT_COORDINATOR_APPROVED` (`26` chars), `f1a2b3c4d5e6` `downgrade()` intentionally blocks with `RuntimeError` rather than corrupting data. Keep `VARCHAR(30)` in DB (`VARCHAR(30)` is strictly backward-compatible with pre-Phase 2 code reading `status`), **or** archive/transition those rows before downgrading.
3. **Execute Downgrade (Only if `COUNT(*) == 0` and explicitly approved, via Direct `:5432`):**
   ```bash
   cd backend
   DATABASE_URL="postgresql://postgres:<PASSWORD>@db.wilbjxwwoituormvslxj.supabase.co:5432/postgres?sslmode=require" \
     python -m flask --app app db downgrade e1f2a3b4c5d6
   ```
4. **Verify:** `SELECT version_num FROM alembic_version;` confirms `e1f2a3b4c5d6`.
