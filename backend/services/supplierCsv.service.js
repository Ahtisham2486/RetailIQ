import { parse } from 'csv-parse/sync';
import { createHash } from 'node:crypto';
import { AppError } from '../utils/AppError.js';

const aliases = {
  product_name: ['product_name', 'product name', 'name'], sku: ['sku', 'product_sku'], barcode: ['barcode'],
  category: ['category'], purchase_price: ['purchase_price', 'purchase price', 'cost', 'unit_cost'],
  selling_price: ['selling_price', 'selling price', 'price', 'unit_price'], quantity: ['quantity', 'qty', 'stock'],
  supplier: ['supplier', 'supplier_name', 'supplier name'], date: ['date', 'purchase_date', 'purchase date'],
  reorder_level: ['reorder_level', 'reorder level', 'min_stock'],
};
export function parseSupplierCsv(text) {
  if (typeof text !== 'string' || !text.trim()) throw new AppError('CSV text is required', 400, 'VALIDATION_ERROR');
  let records;
  try { records = parse(text, { columns: h => h.map(x => String(x).trim().toLowerCase().replaceAll('-', '_')), skip_empty_lines: true, trim: true, bom: true }); }
  catch { throw new AppError('Could not read the supplier CSV file', 400, 'INVALID_CSV'); }
  if (!records.length || records.length > 10000) throw new AppError('CSV must contain 1 to 10,000 data rows.', 400, 'INVALID_CSV');
  const headers = Object.keys(records[0]);
  const mapped = Object.fromEntries(Object.entries(aliases).map(([key, names]) => [key, headers.find(h => names.includes(h))]));
  for (const field of ['product_name', 'sku', 'purchase_price', 'selling_price', 'quantity']) if (!mapped[field]) throw new AppError(`Missing required column: ${field}`, 400, 'INVALID_CSV');
  const valid = [], invalid = [], seen = new Set();
  records.forEach((r, i) => {
    const row = Object.fromEntries(Object.entries(mapped).map(([key, source]) => [key, source ? String(r[source] ?? '').trim() : '']));
    row.sku = row.sku.toUpperCase();
    let reason = '';
    const purchase = Number(row.purchase_price), price = Number(row.selling_price), quantity = Number(row.quantity), reorder = row.reorder_level === '' ? 0 : Number(row.reorder_level);
    if (!row.product_name) reason = 'Product name is required'; else if (!row.sku) reason = 'SKU is required'; else if (seen.has(row.sku)) reason = `Duplicate SKU in file: ${row.sku}`;
    else if (![purchase, price].every(n => Number.isFinite(n) && n >= 0)) reason = 'Purchase and selling prices must be numbers 0 or more';
    else if (!Number.isInteger(quantity) || quantity < 0) reason = 'Quantity must be a whole number 0 or more';
    else if (!Number.isInteger(reorder) || reorder < 0) reason = 'Reorder level must be a whole number 0 or more';
    else if (row.barcode.length > 128) reason = 'Barcode must be 128 characters or fewer';
    else if (row.date && Number.isNaN(Date.parse(row.date))) reason = 'Invalid purchase date';
    if (reason) invalid.push({ row: i + 2, reason });
    else { seen.add(row.sku); valid.push({ rowNumber: i + 2, name: row.product_name, sku: row.sku, barcode: row.barcode || '', category: row.category || 'General', cost: purchase, price, quantity, minStock: reorder, supplier: row.supplier, date: row.date }); }
  });
  const fingerprint = createHash('sha256').update(JSON.stringify(valid.map(({ rowNumber, ...r }) => r).sort((a,b) => a.sku.localeCompare(b.sku))).concat(JSON.stringify(invalid))).digest('hex');
  return { total: records.length, valid, invalid, fingerprint, mapping: mapped };
}
