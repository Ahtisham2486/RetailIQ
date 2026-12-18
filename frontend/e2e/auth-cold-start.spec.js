import { test, expect } from '@playwright/test';

async function mockColdStartAuth(page, requestPath, responseStatus, responseMessage) {
  await page.addInitScript(() => {
    const nativeSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = (callback, _delay, ...args) => nativeSetTimeout(callback, 0, ...args);
  });

  let csrfAttempts = 0;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Unauthorized' }),
      });
      return;
    }
    if (path === '/api/auth/providers') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { google: false } }),
      });
      return;
    }
    if (path === '/api/auth/csrf') {
      csrfAttempts += 1;
      if (csrfAttempts <= 8) {
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ success: false, message: 'Service starting' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { csrfToken: 'test-csrf-token' } }),
      });
      return;
    }
    if (path === requestPath) {
      await route.fulfill({
        status: responseStatus,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: responseMessage }),
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, message: 'Not found' }),
    });
  });

  return () => csrfAttempts;
}

test('login waits through a free-service cold start before submitting credentials', async ({ page }) => {
  const getCsrfAttempts = await mockColdStartAuth(page, '/api/auth/login', 401, 'Invalid email or password');

  await page.goto('/login');
  await page.locator('input[name="email"]').fill('user@example.test');
  await page.locator('input[name="password"]').fill('not-a-real-password');
  await page.getByRole('button', { name: /sign in to retailiq/i }).click();

  await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
  expect(getCsrfAttempts()).toBe(9);
});

test('registration waits through a free-service cold start before creating an account', async ({ page }) => {
  const getCsrfAttempts = await mockColdStartAuth(page, '/api/auth/register', 409, 'Email already registered');

  await page.goto('/register');
  await page.locator('input[name="name"]').fill('Test User');
  await page.locator('input[name="email"]').fill('user@example.test');
  await page.locator('input[name="password"]').fill('not-a-real-password');
  await page.getByRole('button', { name: /create my account/i }).click();

  await expect(page.getByRole('alert')).toHaveText('Email already registered');
  expect(getCsrfAttempts()).toBe(9);
});
