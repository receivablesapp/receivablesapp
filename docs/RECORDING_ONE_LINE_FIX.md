# The one-line recording fix

## Deliberate defect in the practice copy

In `supabase/migrations/202612080001_decision_concurrency.sql`, the final `UPDATE` predicate intentionally reads:

```sql
and (d.version = p_expected_version or p_update_resolution) -- DELIBERATE PRACTICE DEFECT
```

This allows a stale request that changes a resolution to bypass the version comparison. The Playwright scenario loads two clients at the same version, saves Churn from client A, then attempts a stale Write-off from client B. The stale update is accepted and overwrites the newer decision.

## Correct line

Replace that predicate with:

```sql
and d.version = p_expected_version
```

No other application code needs to change for this controlled exercise. Reapply the migration using:

```bash
node run-sql.mjs supabase/migrations/202612080001_decision_concurrency.sql
```

Then run:

```bash
npm test
```

The same stale-resolution tests should now receive HTTP 409 and preserve the first user's decision.

## Reset after practice

To restore the one-line defect and clear test decisions:

```bash
node reset.mjs
npm test
```

The reset script asks you to type `RESET DEV`. Use it only with a disposable development database. It reapplies the practice migration, then clears `decisions` and `decision_audit`.
