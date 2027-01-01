import { expect, test } from '@playwright/test';

test('renders split-screen editorial login page with password toggle and passkey option', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/auth/login');

  await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Login', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Login with Passkey/i })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Forgot Password?' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign Up' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Brand showcase' })).toBeVisible();

  const toggle = page.getByRole('button', { name: 'Show password' });
  await toggle.click();
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');

  const slideBtn = page.getByRole('button', { name: /Next showcase image/i });
  await slideBtn.click();
  await expect(slideBtn).toContainText('02-04');
});

test('redirects unauthenticated access to protected routes to /auth/login', async ({ page }) => {
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/auth\/login\?next=%2Fadmin%2Fdashboard/);
});

test('renders /auth/register without horizontal overflow on mobile (375px)', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/auth/register');

  await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
});
