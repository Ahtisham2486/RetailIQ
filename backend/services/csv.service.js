import { parse } from 'csv-parse/sync';
import { createHash } from 'node:crypto';
import { AppError } from '../utils/AppError.js';
import { toDay } from '../utils/helpers.js';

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
  if (!Number.isFinite(qty) || qty <= 0) return 'Quantity must be a number greater than 0';
  const price = Number(r.unit_price);
  if (!Number.isFinite(price) || price < 0) return 'unit_price must be a number, 0 or more';
  if (r.revenue !== undefined && r.revenue !== '' && (!Number.isFinite(Number(r.revenue)) || Number(r.revenue) < 0)) return 'revenue must be a number, 0 or more';
  return null;
}

// skuSet: Set of the owner's SKUs. Returns { total, valid[], invalid[] } and never saves anything.
export function parseSalesCsv(text, skuSet) {
  if (typeof text !== 'string' || !text.trim()) throw new AppError('CSV text is required', 400, 'VALIDATION_ERROR');
  let records;
  try {
    records = parse(text, {
      columns: (header) => header.map((h) => String(h).trim().toLowerCase()),
      skip_empty_lines: true, trim: true, bom: true, relax_column_count: true,
    });
  } catch {
    throw new AppError('Could not read the CSV file', 400, 'INVALID_CSV');
  }
  if (records.length === 0) throw new AppError('The CSV has no data rows', 400, 'INVALID_CSV');
  if (records.length > MAX_ROWS) throw new AppError(`Too many rows (max ${MAX_ROWS})`, 400, 'INVALID_CSV');

  const missing = REQUIRED.filter((c) => !Object.keys(records[0]).includes(c));
  if (missing.length) throw new AppError(`Missing required column(s): ${missing.join(', ')}`, 400, 'INVALID_CSV');

  const valid = [];
  const invalid = [];
  const duplicateRows = [];
  const seenRows = new Map();
  records.forEach((r, i) => {
    const sku = String(r.sku ?? '').trim().toUpperCase();
    const problem = rowProblem(r, sku, skuSet);
    if (problem) { invalid.push({ row: i + 2, reason: problem }); return; } // +2: header line + 1-based
    const quantity = Number(r.quantity);
    const unitPrice = Number(r.unit_price);
    const revenue = r.revenue !== undefined && r.revenue !== '' ? Number(r.revenue) : Math.round(quantity * unitPrice * 100) / 100;
    const row = { date: new Date(`${r.date}T00:00:00Z`), sku, quantity, unitPrice, revenue };
    const key = JSON.stringify([r.date, sku, quantity, unitPrice, revenue]);
    if (seenRows.has(key)) duplicateRows.push({ row: i + 2, duplicateOf: seenRows.get(key) });
    else seenRows.set(key, i + 2);
    valid.push(row);
  });
  const fingerprintRows = valid
    .map((row) => [toDay(row.date), row.sku, row.quantity, row.unitPrice, row.revenue])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const fingerprint = createHash('sha256').update(JSON.stringify(fingerprintRows)).digest('hex');
  return { total: records.length, valid, invalid, duplicateRows, fingerprint };
}
