
import { test, expect } from '@playwright/test';
import { Client } from 'pg';
import { loadEnvConfig } from '@next/env';

loadEnvConfig(process.cwd());

const COUNTRY = 'Nigeria';
const INVOICE = 'INV-NG-2024-10005';
const EXPECTED_PROJECT_REF = 'nzzxkjbkeiqavqyizsku';

test('database lock wait exceeds budget and API returns retryable 503', async ({ request }) => {
  const databaseUrl = process.env.DATABASE_URL;

  expect(databaseUrl, 'DATABASE_URL must be configured').toBeTruthy();

  const dbUrl = new URL(databaseUrl);
expect(
  decodeURIComponent(dbUrl.username),
  'Refusing to run against an unexpected Supabase project'
).toContain(EXPECTED_PROJECT_REF);

  const db = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  await request.delete(
    `/api/decision?country=${encodeURIComponent(COUNTRY)}&invoice=${encodeURIComponent(INVOICE)}`
  );

  const seed = await request.post('/api/decision', {
    data: {
      country: COUNTRY,
      invoice: INVOICE,
      client: 'Lock budget test',
      category: 'New Sales',
      expectedVersion: 0,
      changes: { comment: 'Lock budget test seed' },
    },
  });

  expect(seed.status()).toBe(200);

  const seedBody = await seed.json();
  expect(seedBody.version).toBe(1);

  await db.connect();

  try {
    await db.query('BEGIN');

    const lockedRow = await db.query(
      `SELECT version
       FROM public.decisions
       WHERE country = $1
         AND invoice_number = $2
       FOR UPDATE`,
      [COUNTRY, INVOICE]
    );

    expect(lockedRow.rowCount).toBe(1);

    // The transaction holds the row lock while the API attempts its save.
    const started = performance.now();

    const blockedSave = await request.post('/api/decision', {
      data: {
        country: COUNTRY,
        invoice: INVOICE,
        client: 'Lock budget test',
        category: 'New Sales',
        expectedVersion: 1,
        changes: { comment: 'This save should hit the lock timeout' },
      },
    });

    const elapsedMs = performance.now() - started;
    const responseBody = await blockedSave.json();

    console.log(
      `Lock-budget result: HTTP ${blockedSave.status()}, elapsed=${elapsedMs.toFixed(1)}ms`
    );
    console.log('Lock-budget response:', responseBody);

    expect(blockedSave.status()).toBe(503);
    expect(responseBody.lockTimeout).toBe(true);
    expect(responseBody.retryable).toBe(true);

    // Release the lock before testing a normal save.
    await db.query('ROLLBACK');

    const retry = await request.post('/api/decision', {
      data: {
        country: COUNTRY,
        invoice: INVOICE,
        client: 'Lock budget test',
        category: 'New Sales',
        expectedVersion: 1,
        changes: { comment: 'Save after lock release' },
      },
    });

    expect(retry.status()).toBe(200);

    const retryBody = await retry.json();
    expect(retryBody.version).toBe(2);

    console.log('Recovery check: save succeeded after the database lock was released.');
  } finally {
    try {
      await db.query('ROLLBACK');
    } catch {
      // The transaction may already have been rolled back.
    }

    await db.end();

    await request.delete(
      `/api/decision?country=${encodeURIComponent(COUNTRY)}&invoice=${encodeURIComponent(INVOICE)}`
    );
  }
});
