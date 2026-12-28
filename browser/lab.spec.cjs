const { test, expect } = require('@playwright/test');

test('students can find and clear each bottleneck, then restore defaults', async ({ page }) => {
  await page.goto('/');
  const rate = page.getByLabel('Incoming traffic');
  const cache = page.getByLabel('Cache hit rate');
  const throughput = page.locator('#throughput');
  const limit = page.locator('#bottleneck');
  await expect(throughput).toHaveText('125');
  await expect(limit).toHaveText('Database');
  await page.getByRole('button', { name: /Try 70%/ }).click();
  await expect(cache).toHaveValue('70');
  await expect(throughput).toHaveText('150');
  await expect(limit).toHaveText('None');
  await page.getByRole('radio', { name: '1', exact: true }).check();
  await expect(throughput).toHaveText('100');
  await expect(limit).toHaveText('API');
  await rate.fill('300');
  await cache.fill('0');
  await expect(page.locator('#rejected')).toHaveText('250');
  await expect(limit).toHaveText('API + DB');
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(rate).toHaveValue('150');
  await expect(cache).toHaveValue('50');
  await expect(throughput).toHaveText('125');
});

test('recorded experiment compares two measured runs without a key', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /recorded experiment/i }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(/recorded/i);
  await expect(dialog).toContainText(/p95/i);
  await expect(dialog).toContainText('150');
  const cells = dialog
    .getByRole('row')
    .filter({ hasText: /throughput/i })
    .getByRole('cell');
  await expect(cells).toHaveCount(2);
  expect(parseFloat(await cells.last().innerText())).toBeGreaterThan(
    parseFloat(await cells.first().innerText()),
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'How it works' }).click();
  await expect(dialog).toContainText('40 ms');
});

test('the diagram and controls fit on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  await expect(page.locator('#throughput')).toHaveText('125');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByLabel('Cache hit rate').fill('90');
  await expect(page.locator('#throughput')).toHaveText('150');
});

test('a dismissed comparison can be reopened without another request', async ({ page }) => {
  let calls = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/recording.json')) calls++;
  });
  await page.goto('/');
  const start = page.locator('#experiment');
  await expect(start).toBeEnabled();
  await start.evaluate((button) => {
    button.click();
    document.querySelector('dialog[open]').close();
  });
  await page.getByRole('button', { name: 'View result' }).click({ timeout: 3000 });
  await expect(page.getByRole('table')).toBeVisible();
  expect(calls).toBe(1);
});

test('the cache suggestion has its own measured comparison', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Try 70%/ }).click();
  await page.getByRole('button', { name: /recorded experiment/i }).click();
  const table = page.getByRole('table');
  await expect(
    table.getByRole('row').filter({ hasText: 'Cache hits' }).getByRole('cell').last(),
  ).toHaveText('70%');
  await expect(
    table.getByRole('row').filter({ hasText: 'Rejected' }).getByRole('cell').last(),
  ).toHaveText('0 / 600');
});

test('custom settings cannot be mistaken for the recorded run', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Incoming traffic').fill('300');
  await page.getByRole('button', { name: /recorded experiment/i }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText(/example/i);
});
