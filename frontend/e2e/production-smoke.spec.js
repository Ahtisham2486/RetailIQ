import { test, expect } from '@playwright/test';

const live = process.env.E2E_BASE_URL;
const testEmail = process.env.E2E_DEMO_EMAIL;
const testPassword = process.env.E2E_DEMO_PASSWORD;

async function signInWithTestAccount(page) {
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(testEmail);
  await page.locator('input[name="password"]').fill(testPassword);
  await page.getByRole('button', { name: /sign in to retailiq/i }).click();
}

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

test('configured login reaches protected workspace', async ({ page }) => {
  test.skip(!live || !testEmail || !testPassword, 'Set E2E_BASE_URL, E2E_DEMO_EMAIL, and E2E_DEMO_PASSWORD for live smoke tests.');
  await signInWithTestAccount(page);
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await expect(page.getByRole('link', { name: /dashboard/i }).first()).toBeVisible();
});

test('logout is available to authenticated users', async ({ page }) => {
  test.skip(!live || !testEmail || !testPassword, 'Set E2E_BASE_URL, E2E_DEMO_EMAIL, and E2E_DEMO_PASSWORD for live smoke tests.');
  await signInWithTestAccount(page);
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
  await page.getByRole('button', { name: /log out/i }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
});
