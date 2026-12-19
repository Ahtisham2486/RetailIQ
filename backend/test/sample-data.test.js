import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse as parseCsv } from 'csv-parse/sync';
import { parseProductsCsv } from '../services/productCsv.service.js';
import { parseSalesCsv } from '../services/csv.service.js';
import { parseSupplierCsv } from '../services/supplierCsv.service.js';

const readDataset = (name) => readFileSync(new URL(`../../sample-data/${name}`, import.meta.url), 'utf8');
const readReport = (name) => parseCsv(readDataset(name), { columns: true, skip_empty_lines: true, trim: true });
const readPublicSample = (name) => readFileSync(new URL(`../../frontend/public/sample-data/${name}`, import.meta.url), 'utf8');

test('canonical catalog, supplier, and sales datasets match the live import parsers', () => {
  const supplierInventory = parseSupplierCsv(readDataset('supplier_inventory.csv'));
  const productCatalog = parseProductsCsv(readDataset('product_catalog.csv'));
  const skuSet = new Set(supplierInventory.valid.map((row) => row.sku));
  const sales = parseSalesCsv(readDataset('sales.csv'), skuSet);

  assert.equal(supplierInventory.valid.length, 20);
  assert.equal(supplierInventory.invalid.length, 0);
  assert.equal(productCatalog.valid.length, 20);
  assert.equal(productCatalog.invalid.length, 0);
  for (const product of supplierInventory.valid) {
    const digits = [...product.barcode].map(Number);
    const checksum = digits.slice(0, 12).reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 1 : 3), 0);
    assert.equal(digits.length, 13);
    assert.equal((checksum + digits[12]) % 10, 0);
  }
  assert.equal(sales.invalid.length, 0);
  assert.ok(sales.valid.length > 1000);
  assert.equal(new Set(sales.valid.map((row) => row.date.toISOString().slice(0, 10))).size, 120);
  assert.equal(readPublicSample('store_sales.csv'), readDataset('sales.csv'));
  assert.equal(readPublicSample('supplier_inventory.csv'), readDataset('supplier_inventory.csv'));
  assert.equal(readPublicSample('store_sales_template.csv'), readDataset('sales_template.csv'));

  const soldBySku = new Map();
  for (const sale of sales.valid) {
    soldBySku.set(sale.sku, (soldBySku.get(sale.sku) ?? 0) + sale.quantity);
  }
  const stockBySku = new Map(supplierInventory.valid.map((product) => [
    product.sku,
    { initial: product.quantity, minimum: product.minStock },
  ]));
  for (const product of productCatalog.valid) {
    assert.equal(product.stock, stockBySku.get(product.sku).initial);
  }
  for (const [sku, stock] of stockBySku) {
    assert.ok(stock.initial - (soldBySku.get(sku) ?? 0) > 0);
  }

  const lowStock = readReport('low_stock_products.csv');
  assert.equal(lowStock.length, 6);
  for (const row of lowStock) {
    assert.ok(Number(row.stock) <= Number(row.min_stock));
    assert.equal(stockBySku.get(row.sku).initial - soldBySku.get(row.sku), Number(row.stock));
  }
});

test('invalid sample files exercise row validation without saving data', () => {
  const skus = new Set(parseSupplierCsv(readDataset('supplier_inventory.csv')).valid.map((row) => row.sku));
  const invalidSuppliers = parseSupplierCsv(readDataset('invalid_supplier_import.csv'));
  const invalidSales = parseSalesCsv(readDataset('invalid_sales_import.csv'), skus);

  assert.equal(invalidSuppliers.valid.length, 2);
  assert.equal(invalidSuppliers.invalid.length, 5);
  assert.ok(invalidSuppliers.invalid.some((row) => /Duplicate SKU/.test(row.reason)));
  assert.ok(invalidSuppliers.invalid.some((row) => /whole number/.test(row.reason)));
  assert.ok(invalidSuppliers.invalid.some((row) => /Invalid purchase date/.test(row.reason)));

  assert.equal(invalidSales.valid.length, 1);
  assert.equal(invalidSales.invalid.length, 5);
  assert.ok(invalidSales.invalid.some((row) => /Invalid date/.test(row.reason)));
  assert.ok(invalidSales.invalid.some((row) => /Unknown SKU/.test(row.reason)));
  assert.ok(invalidSales.invalid.some((row) => /unit_price/.test(row.reason)));
});

test('report-only history, billing, and purchase-order examples are not sales-import files', () => {
  const skus = new Set(parseSupplierCsv(readDataset('supplier_inventory.csv')).valid.map((row) => row.sku));
  for (const name of ['sales_history.csv', 'billing_transactions.csv', 'purchase_orders.csv']) {
    assert.throws(() => parseSalesCsv(readDataset(name), skus), /Missing required column/);
  }
});

test('reference datasets resolve supplier, product, customer, and invoice relationships', () => {
  const supplierIds = new Set(readReport('suppliers.csv').map((row) => row.supplier_id));
  const skus = new Set(readReport('product_catalog.csv').map((row) => row.sku));
  const customerRefs = new Set(readReport('billing_customers.csv').map((row) => row.customer_ref));

  for (const row of readReport('supplier_inventory.csv')) {
    assert.ok(supplierIds.has(row.supplier_id));
    assert.ok(skus.has(row.sku));
  }
  for (const row of readReport('purchase_orders.csv')) {
    assert.ok(supplierIds.has(row.supplier_id));
    assert.ok(skus.has(row.sku));
  }
  for (const row of readReport('billing_transactions.csv')) {
    assert.ok(customerRefs.has(row.customer_ref));
    assert.ok(skus.has(row.sku));
  }
});
