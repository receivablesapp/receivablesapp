import { test, expect } from '@playwright/test';

const COUNTRY = 'Nigeria';
const INVOICE = 'INV-NG-2024-10005';

async function clearDecision(request) {
  await request.delete(`/api/decision?country=${encodeURIComponent(COUNTRY)}&invoice=${encodeURIComponent(INVOICE)}`);
}

async function seedDecision(request) {
  const response = await request.post('/api/decision', {
    data: {
      country: COUNTRY,
      invoice: INVOICE,
      client: 'Test client',
      category: 'New Sales',
      expectedVersion: 0,
      changes: { comment: 'Initial finance note' },
    },
  });
  const body = await response.json();

  console.log('Seed decision response:', response.status(), body);

  expect(response.status()).toBe(200);
  expect(body.version).toBe(1);
}

for (const [winner, stale] of [['Churn', 'Write-off'], ['Write-off', 'Churn']]) {
  test(`a stale ${stale} save cannot overwrite a newer ${winner} decision`, async ({ browser, request }) => {
    await clearDecision(request);
    await seedDecision(request);

    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();

    await Promise.all([a.goto('/'), b.goto('/')]);
    await expect(a.getByTestId('status-' + INVOICE)).toHaveText('Not Classified');
    await expect(b.getByTestId('status-' + INVOICE)).toHaveText('Not Classified');

    // User B makes a decision on the stale page but does not save it yet.
    await b.getByTestId('resolution-' + INVOICE).selectOption(stale);

    // User A saves first. The stored version moves from 1 to 2.
    const saveA = a.waitForResponse((r) => r.url().includes('/api/decision') && r.request().method() === 'POST');
    await a.getByTestId('resolution-' + INVOICE).selectOption(winner);
    await a.getByTestId('save-' + INVOICE).click();
    expect((await saveA).status()).toBe(200);
    await expect(a.getByTestId('status-' + INVOICE)).toHaveText(winner);

    // User B submits its stale version 1 decision. It must be rejected.
    const saveB = b.waitForResponse((r) => r.url().includes('/api/decision') && r.request().method() === 'POST');
    await b.getByTestId('save-' + INVOICE).click();
    expect((await saveB).status()).toBe(409);
    await expect(b.getByTestId('message')).toContainText('Conflict');
    await expect(b.getByTestId('status-' + INVOICE)).toHaveText(winner);

    await ctxA.close();
    await ctxB.close();
    await clearDecision(request);
  });
}

test('a stale comment-only save is rejected rather than silently accepted', async ({ browser, request }) => {
  await clearDecision(request);
  await seedDecision(request);
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await Promise.all([a.goto('/'), b.goto('/')]);

  const saveA = a.waitForResponse((r) => r.url().includes('/api/decision') && r.request().method() === 'POST');
  await a.getByTestId('resolution-' + INVOICE).selectOption('Churn');
  await a.getByTestId('save-' + INVOICE).click();
  expect((await saveA).status()).toBe(200);

  const saveB = b.waitForResponse((r) => r.url().includes('/api/decision') && r.request().method() === 'POST');
  await b.getByTestId('comment-' + INVOICE).fill('Comment from stale browser');
  await b.getByTestId('save-' + INVOICE).click();
  expect((await saveB).status()).toBe(409);
  await expect(b.getByTestId('status-' + INVOICE)).toHaveText('Churn');
  await expect(b.getByTestId('comment-' + INVOICE)).toHaveValue('Initial finance note');

  await ctxA.close();
  await ctxB.close();
  await clearDecision(request);
});

test('the API rejects a save that omits expectedVersion', async ({ request }) => {
  await clearDecision(request);
  const response = await request.post('/api/decision', {
    data: {
      country: COUNTRY,
      invoice: INVOICE,
      changes: { comment: 'Missing version must not bypass concurrency control' },
    },
  });
  expect(response.status()).toBe(400);
  await clearDecision(request);
});
