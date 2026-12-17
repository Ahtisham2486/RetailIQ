import { test, expect } from '@playwright/test';

const live = process.env.E2E_BASE_URL;

test('login and register routes load', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
  await page.goto('/register');
  await expect(page.getByRole('heading', { name: /get started/i })).toBeVisible();
});

test('protected routes redirect or require authentication', async ({ page }) => {
  await page.goto('/products');
  await expect(page).toHaveURL(/\/(login|products)/);
  if (page.url().includes('/login')) {
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
  }
});

test('demo login reaches protected workspace', async ({ page }) => {
  test.skip(!live || !process.env.E2E_DEMO_PASSWORD, 'Set E2E_BASE_URL and E2E_DEMO_PASSWORD for live smoke tests.');
  await page.goto('/login');
  await page.getByRole('button', { name: /explore with demo data/i }).click();
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole('link', { name: /dashboard/i }).first()).toBeVisible();
});

test('logout is available to authenticated users', async ({ page }) => {
  test.skip(!live || !process.env.E2E_DEMO_PASSWORD, 'Set E2E_BASE_URL and E2E_DEMO_PASSWORD for live smoke tests.');
  await page.goto('/login');
  await page.getByRole('button', { name: /explore with demo data/i }).click();
  await page.getByRole('button', { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.getByRole('button', { name: /log out/i }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
});
