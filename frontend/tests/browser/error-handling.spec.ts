import { expect, test } from '@playwright/test';

test('shows degraded state when database health fails and recovers on retry', async ({ page }) => {
  let dbHealthy = false;

  await page.route('**/api/v1/health', async (route) => {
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
    if (!dbHealthy) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'error',
          version: '0.1.3',
          release: '000000000000',
          timestamp: new Date().toISOString(),
        }),
      });
      return;
    }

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

  await expect(page.getByRole('status').filter({ hasText: 'Degraded' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Unavailable' })).toBeVisible();
  await expect(page.getByText(/One or more services did not respond as healthy/)).toBeVisible();

  dbHealthy = true;
  await page.getByRole('button', { name: 'Refresh status' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Operational' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Available' })).toBeVisible();
});
