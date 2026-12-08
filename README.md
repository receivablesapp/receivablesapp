# Receivables concurrency recording practice copy

This copy is fully wired but intentionally contains one SQL predicate defect so the approved lost-update fault can be reproduced and fixed with a targeted edit.

## Setup

1. Use a disposable Supabase development project/branch, never production `main`.
2. Copy `.env.local.example` to `.env.local` and fill in the Supabase URL, service-role key and database connection string.
3. Install dependencies: `npm install`.
4. Ensure the development `receivables` table is populated with the supplied `receivables.csv`.
5. Apply the practice migration: `node run-sql.mjs supabase/migrations/202612080001_decision_concurrency.sql`.
6. Start the app with `npm run dev`; run `npm test`. The stale-resolution tests are expected to fail because the practice SQL permits the stale write.

## Recording fix

Follow `docs/RECORDING_ONE_LINE_FIX.md`. The intended fix is one SQL predicate line, followed by reapplying the migration and rerunning the same tests.

## Reset after a successful run

Run `node reset.mjs`, type `RESET DEV`, then run `npm test` to return to the broken practice state. This clears practice decisions and reapplies the deliberate defect. Never point this reset script at production.
