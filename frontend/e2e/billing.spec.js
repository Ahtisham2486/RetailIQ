import { test, expect } from '@playwright/test';
import { calculateBillingTotals } from '../src/billing.js';

const product = {
  _id: 'product-1',
  name: 'Cafe Blend 250g',
  sku: 'CAFE-250',
  barcode: '8901234567890',
  price: 100,
  cost: 40,
  stock: 5,
};

const invoice = {
  _id: 'invoice-1',
  invoiceNumber: 'INV-000123',
  storeName: 'RetailIQ Test Store',
  customerName: 'Walk-in',
  customerPhone: '',
  items: [{
    product: product._id,
    name: product.name,
    sku: product.sku,
    barcode: product.barcode,
    quantity: 1,
    unitPrice: 100,
    unitCost: 40,
    itemDiscount: 0,
    billDiscount: 0,
    taxRate: 18,
    taxableAmount: 100,
    tax: 18,
    total: 118,
  }],
  taxMode: 'exclusive',
  paymentMethod: 'cash',
  subtotal: 100,
  itemDiscount: 0,
  billDiscount: 0,
  discountTotal: 0,
  taxableAmount: 100,
  taxAmount: 18,
  total: 118,
  amountReceived: 120,
  change: 2,
  status: 'issued',
  createdAt: new Date().toISOString(),
};

test('billing preview handles all GST rates, inclusive pricing, and allocated discounts', () => {
  const rates = [0, 5, 12, 18, 28];
  const allRates = calculateBillingTotals(rates.map((rate, index) => ({
    product: { _id: `rate-${index}`, name: `GST ${rate}`, price: 100 },
    quantity: 1,
    discountAmount: 0,
    taxRate: rate,
  })), 'exclusive', 0);
  expect(allRates.valid).toBe(true);
  expect(allRates.taxAmount).toBe(63);
  expect(allRates.total).toBe(563);

  const inclusive = calculateBillingTotals([{
    product: { _id: 'inclusive', name: 'Inclusive price', price: 112 },
    quantity: 1,
    discountAmount: 0,
    taxRate: 12,
  }], 'inclusive', 0);
  expect(inclusive.lines[0]).toMatchObject({ taxableAmount: 100, tax: 12, total: 112 });

  const discounted = calculateBillingTotals([
    { product: { _id: 'tea', name: 'Tea', price: 100 }, quantity: 1, discountAmount: 10, taxRate: 5 },
    { product: { _id: 'coffee', name: 'Coffee', price: 200 }, quantity: 1, discountAmount: 0, taxRate: 18 },
  ], 'exclusive', 11);
  expect(discounted.valid).toBe(true);
  expect(discounted.discountTotal).toBe(21);
  expect(discounted.total).toBe(317.96);
  const largeAmounts = calculateBillingTotals([0, 1, 2].map((index) => ({
    product: { _id: `large-${index}`, name: `Large item ${index}`, price: 9_999_999 },
    quantity: 10_000,
    discountAmount: 0,
    taxRate: 0,
  })), 'exclusive', 1);
  expect(largeAmounts.valid).toBe(true);
  expect(largeAmounts.lines.map((line) => line.billDiscountPaise)).toEqual([34, 33, 33]);
  expect(calculateBillingTotals([
    { product: { name: 'Tea', price: 10 }, quantity: 1, discountAmount: 0, taxRate: 5 },
  ], 'exclusive', 11).valid).toBe(false);
});

async function mockBillingApi(page, onCheckout = () => {}) {
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api', '');
    let data = [];
    if (path === '/auth/me') data = { name: 'RetailIQ Test Store', csrfToken: 'test-csrf' };
    else if (path === '/health/details') data = { status: 'ok', database: 'connected', ml: { status: 'ok' } };
    else if (path === '/products') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [product], page: 1, limit: 20, total: 1 }),
      });
      return;
    } else if (path === '/billing/checkout' && request.method() === 'POST') {
      onCheckout(request.postDataJSON(), request.headers()['idempotency-key']);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: invoice, duplicate: false }),
      });
      return;
    } else if (path === '/billing/invoices') {
      data = [invoice];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data, page: 1, limit: 10, total: 1 }),
      });
      return;
    } else if (path === '/billing/invoices/invoice-1') data = invoice;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data }),
    });
  });
}

test('POS barcode checkout sends authoritative inputs with an idempotency key and shows invoice', async ({ page }) => {
  let submittedBody;
  let submittedKey;
  await mockBillingApi(page, (body, key) => { submittedBody = body; submittedKey = key; });
  await page.goto('/pos');
  await page.getByLabel('Search products by name, SKU, or barcode').fill(product.barcode);
  await page.getByLabel('Search products by name, SKU, or barcode').press('Enter');
  await expect(page.getByText('Cafe Blend 250g', { exact: true })).toBeVisible();
  await page.getByLabel('GST rate').selectOption('18');
  await page.getByLabel('Amount received ₹').fill('120');
  await expect(page.getByText('₹118', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('₹2', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: /complete checkout/i }).click();
  await expect(page).toHaveURL(/\/invoices\/invoice-1$/);
  await expect(page.getByText('INV-000123', { exact: true })).toBeVisible();
  expect(submittedBody.items).toEqual([{
    productId: product._id,
    quantity: 1,
    discountAmount: 0,
    taxRate: 18,
  }]);
  expect(submittedBody.amountReceived).toBe(120);
  expect(submittedBody.taxMode).toBe('exclusive');
  expect(submittedKey).toMatch(/^[0-9a-f-]{36}$/i);
});

test('invoice history filters and links to the printable invoice view', async ({ page }) => {
  await mockBillingApi(page);
  await page.goto('/invoices');
  await expect(page.getByRole('link', { name: 'INV-000123' })).toBeVisible();
  await page.getByLabel('Search').fill('INV-000123');
  await expect(page.getByText('Cafe Blend 250g')).toHaveCount(0);
  await page.getByRole('link', { name: 'INV-000123' }).click();
  await expect(page).toHaveURL(/\/invoices\/invoice-1$/);
  await expect(page.getByRole('heading', { name: 'RetailIQ Test Store' })).toBeVisible();
  await expect(page.getByText(/CASH is recorded as the selected payment method/)).toBeVisible();
});

test('invoice detail prints and downloads a PDF document', async ({ page }) => {
  await mockBillingApi(page);
  await page.addInitScript(() => {
    window.print = () => { window.__printCalled = true; };
  });
  await page.goto('/invoices/invoice-1');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('INV-000123.pdf');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('button', { name: 'Print' }).click();
  await expect.poll(() => page.evaluate(() => window.__printCalled)).toBe(true);
});
