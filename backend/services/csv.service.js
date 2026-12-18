import { parse } from 'csv-parse/sync';
import { createHash } from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { toDay } from '../utils/helpers.js';

const ALIASES = { date: ['date', 'sale_date'], sku: ['sku'], quantity: ['quantity', 'quantity_sold'], unit_price: ['unit_price', 'unit_selling_price', 'selling_price'], revenue: ['revenue'], cost: ['unit_cost_price', 'cost_price'], discount: ['discount'], tax: ['tax'], payment_method: ['payment_method'], transaction_id: ['transaction_id'] };
const REQUIRED = ['date', 'sku', 'quantity', 'unit_price'];
export const MAX_ROWS = 50000;

function rowProblem(r, sku, skuSet) {
  const date = String(r.date ?? '');
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || toDay(parsed) !== date) return 'Invalid date (use YYYY-MM-DD)';
  if (parsed.getTime() > Date.now() + 86400000) return 'Date is in the future';
  if (!sku) return 'Missing SKU';
  if (!skuSet.has(sku)) return `Unknown SKU: ${sku}`;
  const qty = Number(r.quantity);
  if (!Number.isInteger(qty) || qty <= 0) return 'Quantity must be a whole number greater than 0';
  const price = Number(r.unit_price);
  if (!Number.isFinite(price) || price < 0) return 'unit_price must be a number, 0 or more';
  for (const field of ['cost', 'discount', 'tax']) if (r[field] !== undefined && r[field] !== '' && (!Number.isFinite(Number(r[field])) || Number(r[field]) < 0)) return `${field} must be a number, 0 or more`;
  if (r.revenue !== undefined && r.revenue !== '' && (!Number.isFinite(Number(r.revenue)) || Number(r.revenue) < 0)) return 'revenue must be a number, 0 or more';
  return null;
}

// skuSet: Set of the owner's SKUs. Returns { total, valid[], invalid[] } and never saves anything.
export function parseSalesCsv(text, skuSet) {
  if (typeof text !== 'string' || !text.trim()) throw new AppError('CSV text is required', 400, 'VALIDATION_ERROR');
  let records;
  try {
    records = parse(text, {
      columns: (header) => header.map((h) => String(h).trim().toLowerCase().replaceAll('-', '_')),
      skip_empty_lines: true, trim: true, bom: true, relax_column_count: true,
    });
  } catch {
    throw new AppError('Could not read the CSV file', 400, 'INVALID_CSV');
  }
  if (records.length === 0) throw new AppError('The CSV has no data rows', 400, 'INVALID_CSV');
  if (records.length > MAX_ROWS) throw new AppError(`Too many rows (max ${MAX_ROWS})`, 400, 'INVALID_CSV');

  const headers = Object.keys(records[0]);
  const mapped = Object.fromEntries(Object.entries(ALIASES).map(([key, names]) => [key, headers.find(h => names.includes(h))]));
  for (const c of REQUIRED) if (!mapped[c]) mapped[c] = ALIASES[c].find(a => headers.includes(a));
  const missing = REQUIRED.filter((c) => !mapped[c]);
  if (missing.length) throw new AppError(`Missing required column(s): ${missing.join(', ')}`, 400, 'INVALID_CSV');

  const valid = [];
  const invalid = [];
  const duplicateRows = [];
  const seenRows = new Map();
  records.forEach((r, i) => {
    const normalized = Object.fromEntries(Object.entries(mapped).map(([key, source]) => [key, source ? r[source] : undefined]));
    const sku = String(normalized.sku ?? '').trim().toUpperCase();
    const problem = rowProblem({ ...normalized, unit_price: normalized.unit_price }, sku, skuSet);
    if (problem) { invalid.push({ row: i + 2, reason: problem }); return; } // +2: header line + 1-based
    const quantity = Number(normalized.quantity);
    const unitPrice = Number(normalized.unit_price);
    const revenue = normalized.revenue !== undefined && normalized.revenue !== '' ? Number(normalized.revenue) : Math.round((quantity * unitPrice - Number(normalized.discount || 0) + Number(normalized.tax || 0)) * 100) / 100;
    const row = { date: new Date(`${normalized.date}T00:00:00Z`), sku, quantity, unitPrice, revenue, costPrice: normalized.cost === undefined || normalized.cost === '' ? null : Number(normalized.cost), discount: Number(normalized.discount || 0), tax: Number(normalized.tax || 0), paymentMethod: normalized.payment_method || 'other', transactionId: normalized.transaction_id || '' };
    const key = JSON.stringify([normalized.date, sku, quantity, unitPrice, revenue]);
    if (seenRows.has(key)) duplicateRows.push({ row: i + 2, duplicateOf: seenRows.get(key) });
    else seenRows.set(key, i + 2);
    valid.push(row);
  });
  const fingerprintRows = valid
    .map((row) => [toDay(row.date), row.sku, row.quantity, row.unitPrice, row.revenue, row.transactionId])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const fingerprint = createHash('sha256').update(JSON.stringify(fingerprintRows)).digest('hex');
  return { total: records.length, valid, invalid, duplicateRows, fingerprint };
}
