import { parse } from 'csv-parse/sync';
import { AppError } from '../utils/AppError.js';

const REQUIRED = ['name', 'sku', 'price'];
const OPTIONAL_NUMBERS = ['cost', 'stock', 'min_stock', 'lead_time_days'];
export const MAX_PRODUCT_ROWS = 5000;

export function parseProductsCsv(text, existingProducts = []) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new AppError('CSV text is required', 400, 'VALIDATION_ERROR');
  }
  let records;
  try {
    records = parse(text, {
      columns: (header) => header.map((value) => String(value).trim().toLowerCase()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: true,
    });
  } catch {
    throw new AppError('Could not read the product CSV file', 400, 'INVALID_CSV');
  }
  if (records.length === 0) throw new AppError('The CSV has no product rows', 400, 'INVALID_CSV');
  if (records.length > MAX_PRODUCT_ROWS) {
    throw new AppError(`Too many product rows (max ${MAX_PRODUCT_ROWS})`, 400, 'INVALID_CSV');
  }
  const missing = REQUIRED.filter((column) => !Object.hasOwn(records[0], column));
  if (missing.length) {
    throw new AppError(`Missing required column(s): ${missing.join(', ')}`, 400, 'INVALID_CSV');
  }

  const productsBySku = new Map(existingProducts.map((product) => [product.sku.toUpperCase(), product]));
  const productsByBarcode = new Map(existingProducts.filter((product) => product.barcode)
    .map((product) => [product.barcode, product]));
  const seen = new Set();
  const seenBarcodes = new Set();
  const headers = new Set(Object.keys(records[0]));
  const valid = [];
  const invalid = [];
  records.forEach((row, index) => {
    const sku = String(row.sku ?? '').trim().toUpperCase();
    const barcode = String(row.barcode ?? '').trim();
    const name = String(row.name ?? '').trim();
    const existing = productsBySku.get(sku);
    const barcodeOwner = barcode ? productsByBarcode.get(barcode) : null;
    let reason = '';
    if (!name) reason = 'Name is required';
    else if (!sku) reason = 'SKU is required';
    else if (seen.has(sku)) reason = `Duplicate SKU in file: ${sku}`;
    else if (barcodeOwner && String(barcodeOwner._id) !== String(existing?._id)) {
      reason = `Barcode already belongs to SKU ${barcodeOwner.sku}`;
    }
    else if (barcode && seenBarcodes.has(barcode)) reason = `Duplicate barcode in file: ${barcode}`;
    else if (barcode.length > 128) reason = 'Barcode must be 128 characters or fewer';

    const numbers = {};
    for (const field of ['price', ...OPTIONAL_NUMBERS]) {
      const value = row[field] === undefined || row[field] === '' ? null : Number(row[field]);
      if (field === 'price' && value === null) reason ||= 'Price is required';
      else if (value !== null && (!Number.isFinite(value) || value < 0 ||
          (['stock', 'min_stock', 'lead_time_days'].includes(field) && !Number.isInteger(value)) ||
          (field === 'lead_time_days' && value < 1))) {
        reason ||= `${field} must be a valid ${['stock', 'min_stock', 'lead_time_days'].includes(field) ? 'whole number' : 'number'}${field === 'lead_time_days' ? ' at least 1' : ' 0 or more'}`;
      } else if (value !== null) numbers[field] = value;
    }

    if (reason) {
      invalid.push({ row: index + 2, reason });
      return;
    }
    seen.add(sku);
    if (barcode) seenBarcodes.add(barcode);
    valid.push({
      rowNumber: index + 2,
      action: existing ? 'update' : 'create',
      existingProductId: existing ? String(existing._id) : null,
      providedFields: ['barcode', 'category', 'cost', 'min_stock', 'lead_time_days', 'stock']
        .filter((field) => headers.has(field)),
      name,
      sku,
      ...(barcode ? { barcode } : {}),
      category: String(row.category ?? '').trim() || 'General',
      price: numbers.price,
      cost: numbers.cost ?? 0,
      stock: numbers.stock ?? 0,
      minStock: numbers.min_stock ?? 0,
      leadTimeDays: numbers.lead_time_days && numbers.lead_time_days > 0 ? numbers.lead_time_days : 7,
    });
  });
  return { total: records.length, valid, invalid };
}
