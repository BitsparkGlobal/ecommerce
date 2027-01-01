import { expect, test } from '@playwright/test';

test('displays healthy status for all services and refreshes on button click', async ({ page }) => {
  let backendCalls = 0;
  let databaseCalls = 0;

  await page.route('**/api/v1/health', async (route) => {
    backendCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        version: '0.1.3',
        release: '000000000000',
        timestamp: new Date().toISOString(),
      }),
    });
  });

  await page.route('**/api/v1/health/database', async (route) => {
    databaseCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        version: '0.1.3',
        release: '000000000000',
        timestamp: new Date().toISOString(),
      }),
    });
  });

  await page.goto('/');

  await expect(page.getByRole('status').filter({ hasText: 'Operational' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Online' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Connected' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Available' })).toBeVisible();
  await expect(page.locator('time')).toBeVisible();

  const initialBackend = backendCalls;
  const initialDatabase = databaseCalls;

  const refreshButton = page.getByRole('button', { name: 'Refresh status' });
  await refreshButton.focus();
  await expect(refreshButton).toBeFocused();
  await page.keyboard.press('Enter');

  await expect.poll(() => backendCalls).toBeGreaterThan(initialBackend);
  await expect.poll(() => databaseCalls).toBeGreaterThan(initialDatabase);
  await expect(page.getByRole('status').filter({ hasText: 'Operational' })).toBeVisible();
});
