import { test, expect } from '@playwright/test';

const COUNTRY = 'Nigeria';
const INVOICE = 'INV-NG-2024-10005';

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
};

test('concurrent saves produce one winner and safe conflicts; report latency', async ({ request }) => {
  await request.delete(`/api/decision?country=${encodeURIComponent(COUNTRY)}&invoice=${encodeURIComponent(INVOICE)}`);
  const seed = await request.post('/api/decision', {
    data: {
      country: COUNTRY, invoice: INVOICE, client: 'Concurrency benchmark',
      category: 'New Sales', expectedVersion: 0,
      changes: { comment: 'Concurrency benchmark seed' },
    },
  });
  expect(seed.status()).toBe(200);

  const attempts = 12;
  const results = await Promise.all(Array.from({ length: attempts }, async (_, i) => {
    const started = performance.now();
    const response = await request.post('/api/decision', {
      data: {
        country: COUNTRY,
        invoice: INVOICE,
        client: 'Concurrency benchmark',
        category: 'New Sales',
        expectedVersion: 1,
        changes: { comment: `Concurrent writer ${i + 1}` },
      },
    });
    return { status: response.status(), elapsedMs: performance.now() - started };
  }));

  const successes = results.filter((r) => r.status === 200);
  const conflicts = results.filter((r) => r.status === 409);
  expect(successes).toHaveLength(1);
  expect(conflicts).toHaveLength(attempts - 1);

  const dashboard = await request.get('/api/dashboard');
  const json = await dashboard.json();
  const saved = json.records.find((r) => r.invoice === INVOICE);
  expect(saved.version).toBe(2);

  const latencies = results.map((r) => r.elapsedMs);
  console.log(`Concurrent save latency (${attempts} same-row requests): p50=${percentile(latencies, 0.50).toFixed(1)}ms, p95=${percentile(latencies, 0.95).toFixed(1)}ms, max=${Math.max(...latencies).toFixed(1)}ms`);
  console.log(`Concurrency outcomes: ${successes.length} accepted, ${conflicts.length} safely rejected.`);

  await request.delete(`/api/decision?country=${encodeURIComponent(COUNTRY)}&invoice=${encodeURIComponent(INVOICE)}`);
});
