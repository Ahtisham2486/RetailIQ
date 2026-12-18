import { test, expect } from '@playwright/test';

const emptyPage = { data: [], page: 1, limit: 100, total: 0 };
const dashboard = {
  asOf: '2026-12-18',
  kpis: { revenue30: 0, revenue7: 0, revenueChange: null, units30: 0, unitsChange: null, salesRecords30: 0, productCount: 0, inventoryValue: 0, grossProfit30: 0, profitMargin30: 0, slowMovingCount: 0 },
  trend: [], topProducts: [], categories: [], riskCounts: { High: 0, Medium: 0, Low: 0, None: 0 }, atRisk: [], slowMoving: [],
  actions: { lowStockCount: 0, lowStock: [], overdueOrders: [], overdueOrderCount: 0, recentMovements: [], importIssues: [], importIssueCount: 0 },
  billing: {
    today: { revenue: 0, invoiceCount: 0, averageBillValue: 0 },
    paymentMethods: ['cash', 'upi', 'card', 'other'].map(method => ({ method, revenue: 0, invoiceCount: 0 })),
    topProducts: [], dailyTrend: [], monthlyTrend: [],
  },
};

test('workspace pages render with readable themed controls on desktop and mobile', async ({ page }) => {
  let catalog = [];
  let createdProduct = null;
  let expireForecastRequest = false;
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api', '');
    let data = [];
    if (path === '/auth/me') data = { name: 'Readability Check', csrfToken: 'test-csrf' };
    else if (path === '/health/details') data = { status: 'ok', database: 'connected', ml: { status: 'ok' } };
    else if (path === '/dashboard') data = dashboard;
    else if (path === '/products' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      createdProduct = { _id: 'product-created', ...body, minStock: body.minStock ?? 0, leadTimeDays: body.leadTimeDays ?? 7 };
      catalog = [createdProduct];
      data = createdProduct;
    } else if (path === '/forecasts/generate' && expireForecastRequest) {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Invalid or expired token', code: 'UNAUTHORIZED' }) }); return;
    } else if (path === '/products') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: catalog, page: 1, limit: 100, total: catalog.length }) }); return;
    } else if (path === '/sales' || path === '/sales/imports' || path === '/purchase-orders' || path === '/inventory/movements') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, ...emptyPage }) }); return;
    } else if (path === '/inventory/risks' || path === '/inventory/slow-moving') data = { asOf: '2026-12-18', totalValueTied: 0, items: [] };
    else if (path === '/forecasts/evaluation') data = { asOf: '2026-12-18', products: [] };
    else if (path === '/video') data = [];
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  });

  const screens = [
    ['/', /welcome back/i], ['/products', /product catalog/i], ['/sales', /record a sale/i],
    ['/inventory', /^inventory$/i], ['/purchasing', /purchasing/i], ['/forecast', /demand forecast/i],
    ['/assistant', /assistant/i], ['/video', /video analytics/i], ['/pos', /new invoice/i],
    ['/invoices', /invoice history/i],
  ];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  const contrastFailures = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const rgb = (value) => {
      const hex = value.trim().replace('#', '');
      const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;
      return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16) / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    };
    const ratio = (foreground, background) => {
      const [a, b] = [rgb(foreground), rgb(background)].map(color => color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722).sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    };
    const pairs = [
      ['--app-text', '--app-surface'], ['--app-text-secondary', '--app-surface'], ['--app-text-muted', '--app-surface'],
      ['--app-accent', '--app-surface'], ['--chart-axis', '--app-surface'], ['#ffffff', '--teal'], ['#ffffff', '--app-accent-strong'],
      ['--app-positive', '--app-surface'], ['--app-negative', '--app-surface'], ['--app-warning', '--app-surface'],
    ];
    return pairs.map(([foreground, background]) => {
      const color = value => value.startsWith('--') ? css.getPropertyValue(value).trim() : value;
      return { pair: `${foreground} on ${background}`, ratio: ratio(color(foreground), color(background)) };
    }).filter(pair => pair.ratio < 4.5);
  });
  expect(contrastFailures).toEqual([]);

  for (const [path, heading] of screens) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(path);
    await expect(page.locator('main.page').getByRole('heading', { name: heading }).first()).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator('main.page').getByRole('heading', { name: heading }).first()).toBeVisible();
    const overflow = await page.evaluate(() => ({
      hasOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      doc: { width: document.documentElement.scrollWidth, body: document.body.scrollWidth, topbar: document.querySelector('.topbar').getBoundingClientRect().toJSON(), main: document.querySelector('main').getBoundingClientRect().toJSON() },
      nav: (() => { const n = document.querySelector('.topbar nav'); const s = getComputedStyle(n); return { rect: n.getBoundingClientRect().toJSON(), clientWidth: n.clientWidth, scrollWidth: n.scrollWidth, overflowX: s.overflowX, flex: s.flex }; })(),
      elements: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 2)
        .slice(0, 8).map(el => ({ tag: el.tagName, className: typeof el.className === 'string' ? el.className : '', right: Math.round(el.getBoundingClientRect().right), width: Math.round(el.getBoundingClientRect().width) })),
    }));
    expect(overflow.hasOverflow, `Horizontal page overflow at ${path}: ${JSON.stringify({ nav: overflow.nav, elements: overflow.elements })}`).toBe(false);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/products');
  await page.getByRole('button', { name: /add product/i }).first().click();
  await page.getByLabel('Product name', { exact: true }).fill('Test Coffee 250g');
  await page.getByLabel('Selling price').fill('145');
  await page.getByLabel('Quantity in stock').fill('12');
  await page.locator('form.catalog-product-form').getByRole('button', { name: 'Add product' }).click();
  await expect.poll(() => createdProduct?.sku).toBe('TEST-COFFEE-250G');
  expect(createdProduct.price).toBe(145);
  expect(createdProduct.stock).toBe(12);
  expireForecastRequest = true;
  await page.goto('/forecast');
  await page.getByRole('button', { name: 'Generate forecasts' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toHaveText('Your session expired. Sign in again to continue.');
  expect(errors).toEqual([]);
});
