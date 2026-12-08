# Receivables concurrency fix — implementation and recording notes

## Scope

This project fixes a silent lost-update fault in the existing Supabase-backed receivables app. It preserves the existing invoice source, decision key, Churn/Write-off workflow, and dashboard calculation (Churn is excluded from active totals).

## Corrected save contract

- Dashboard responses include `version` for every decision (`0` means no decision row exists yet).
- Browser requests include `expectedVersion` and only the fields changed by that user.
- The API rejects missing/invalid versions and calls `public.save_decision`.
- PostgreSQL performs the version comparison and update in one statement/transaction.
- A stale request returns HTTP 409. The browser displays a conflict message and reloads the latest state.
- Every accepted insert/update is captured in `decision_audit` by a database trigger.

## Important identity limitation

The current project has no authenticated-user integration. `updated_by` therefore remains `unknown` unless a trusted identity is added server-side. Do not present the client-supplied `updatedBy` value as a verified identity. The audit table records the value available to the application and the before/after row snapshots.

## Safe setup

1. Work in a dedicated Supabase development project or branch, not the production `main` branch.
2. Configure `.env.local` from `.env.local.example`; never commit or share service-role keys or `DATABASE_URL`.
3. Import `receivables.csv` into `public.receivables` using the existing schema and verify the invoice key.
4. Apply `supabase/migrations/202612080001_decision_concurrency.sql` in the development project's SQL Editor.
5. Run `npm test` and `npm run build`.
6. Only after successful verification, prepare a Vercel Preview deployment using development credentials.

`schema.sql` is the original destructive starting schema and is not the migration to run against an existing project. `reset.mjs` is a destructive practice reset; use it only against a disposable development database because it removes the version column/audit objects and clears decisions.

## Recording narrative

1. Reproduce the two-client lost update on the broken copy.
2. Explain that serialising requests does not detect stale reads; correctness requires a version check at the database write boundary.
3. Inspect the existing decision schema and the save function. Distinguish lock waiting from total request latency; `EXPLAIN ANALYZE` execution time alone is not lock duration.
4. Show the targeted API/database contract and the conditional update.
5. Run the same Playwright scenario for both Churn and Write-off.
6. Verify HTTP 409, unchanged latest decision, audit entry, and dashboard totals.
7. Capture lock-wait observations during the concurrency run. Treat an empty `pg_stat_activity` snapshot as “no lock wait observed at that instant,” not proof of zero lock time.

## Performance claims

The application now uses one RPC for the decision save rather than a separate read followed by an unconditional upsert. This is a structural reduction in round trips, not a measured performance result. Record actual request latency and lock-wait observations in the development environment before stating that a numeric lock budget was met. Set the budget from measured baseline and expected concurrent users; do not invent a threshold.

## One-line practice variant

The separate `receivables-recording-practice.zip` contains the same corrected application and tests, but its migration has one deliberate defect in the conditional-update predicate. The defect permits stale resolution changes to bypass the version check. The recording fix is one SQL predicate line. The practice copy's `reset.mjs` restores that defect and clears practice decisions after a successful run.

## Concurrent-save measurement

`tests/concurrency-load.spec.js` sends 12 concurrent requests for the same decision version. Exactly one should be accepted and the other 11 should return HTTP 409. It reports p50, p95 and maximum API response latency for that run. This is end-to-end save latency under contention, not a pure database lock-hold measurement. Run `supabase/diagnostics/lock_observation.sql` in a second Supabase SQL Editor tab during repeated runs to inspect active lock waits. Record both observations and set the final budget from the actual development-project results.
