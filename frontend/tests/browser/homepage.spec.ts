import { expect, test } from '@playwright/test';

function mockHealthyApi(page: import('@playwright/test').Page) {
  return page.route('**/api/v1/health**', async (route) => {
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
}

test('renders homepage with metadata, release attribute, and no console/page errors', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedAssets: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().includes('/api/v1/health')) {
      failedAssets.push(`${response.status()} ${response.url()}`);
    }
  });

  await mockHealthyApi(page);
  await page.goto('/');

  await expect(page).toHaveTitle(/Platform Status \| Bitspark Global/);
  await expect(page.getByRole('heading', { name: 'Service status' })).toBeVisible();
  await expect(page.locator('[data-release]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh status' })).toBeEnabled();

  const iconResponse = await page.request.get('/icon.svg');
  expect(iconResponse.status()).toBe(200);

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(failedAssets).toEqual([]);
});
