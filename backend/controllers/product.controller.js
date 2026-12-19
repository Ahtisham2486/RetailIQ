import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { Forecast } from '../models/Forecast.js';
import { StockMovement } from '../models/StockMovement.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { Invoice } from '../models/Invoice.js';
import { parseProductsCsv } from '../services/productCsv.service.js';
import { AppError } from '../utils/AppError.js';
import { asString, escapeRegex, pick, getPaging } from '../utils/helpers.js';

const FIELDS = ['name', 'sku', 'barcode', 'category', 'price', 'cost', 'stock', 'minStock', 'leadTimeDays']; // allowlist
const EDIT_FIELDS = FIELDS.filter((field) => field !== 'stock');
const SORTS = { newest: { createdAt: -1 }, name: { name: 1 }, stock: { stock: 1 }, price: { price: -1 } };

function normalizeBarcode(body) {
  if (!Object.hasOwn(body ?? {}, 'barcode')) return undefined;
  if (typeof body.barcode !== 'string') {
    throw new AppError('Barcode must be text.', 400, 'VALIDATION_ERROR');
  }
  const barcode = body.barcode.trim();
  if (barcode.length > 128) throw new AppError('Barcode must be 128 characters or fewer.', 400, 'VALIDATION_ERROR');
  return barcode || undefined;
}

function duplicateProductError(error) {
  if (error?.code === 11000) {
    throw new AppError('That SKU or barcode is already assigned to another product in your catalog.', 409, 'DUPLICATE_PRODUCT_IDENTIFIER');
  }
  throw error;
}

export const getProducts = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 10);
  const filter = { owner: req.user._id };                 // tenant isolation: ALWAYS filter by owner
  const q = asString(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');           // escape so users cannot inject regex
    filter.$or = [{ name: rx }, { sku: rx }, { barcode: rx }];
  }
  const category = asString(req.query.category);
  if (category) filter.category = category;
  const stockStatus = asString(req.query.stockStatus);
  if (stockStatus === 'out') filter.stock = { $lte: 0 };
  if (stockStatus === 'low') filter.$expr = { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$minStock'] }] };

  const [data, total] = await Promise.all([
    Product.find(filter).sort(SORTS[asString(req.query.sort)] ?? SORTS.newest).skip(skip).limit(limit).lean(),
    Product.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};

export const getProductsById = async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, owner: req.user._id });
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  res.json({ success: true, data: product });
};

export const createProduct = async (req, res) => {
  const fields = pick(req.body, FIELDS);
  const barcode = normalizeBarcode(req.body);
  if (barcode) fields.barcode = barcode;
  else delete fields.barcode;
  let product;
  try {
    product = await Product.create({ ...fields, owner: req.user._id });
  } catch (error) {
    duplicateProductError(error);
  }
  if (product.stock > 0) {
    try {
      await StockMovement.create({
        owner: req.user._id,
        product: product._id,
        sku: product.sku,
        type: 'opening',
        quantityDelta: product.stock,
        quantityBefore: 0,
        quantityAfter: product.stock,
        reason: 'Opening stock',
      });
    } catch (error) {
      await product.deleteOne();
      throw error;
    }
  }
  res.status(201).json({ success: true, data: product });
};

export const updateProduct = async (req, res) => {
  if (Object.hasOwn(req.body ?? {}, 'stock')) {
    throw new AppError('Use Inventory > Adjust stock to change stock levels so the change is recorded.', 400, 'USE_STOCK_ADJUSTMENT');
  }
  const changes = pick(req.body, EDIT_FIELDS);
  const barcode = normalizeBarcode(req.body);
  if (Object.hasOwn(req.body ?? {}, 'barcode')) {
    if (barcode) changes.barcode = barcode;
    else delete changes.barcode;
  }
  const update = {};
  if (Object.keys(changes).length) update.$set = changes;
  if (Object.hasOwn(req.body ?? {}, 'barcode') && !barcode) update.$unset = { barcode: 1 };
  let product;
  try {
    product = await Product.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      update,
      { returnDocument: 'after', runValidators: true }
    );
  } catch (error) {
    duplicateProductError(error);
  }
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  res.json({ success: true, data: product });
};

export const deleteProduct = async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, owner: req.user._id });
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  if (await PurchaseOrder.exists({
    owner: req.user._id,
    status: { $in: ['draft', 'ordered', 'partially_received'] },
    'lines.product': product._id,
  })) {
    throw new AppError('This product has an open purchase order and cannot be deleted.', 409, 'PRODUCT_IN_USE');
  }
  if (await Invoice.exists({ owner: req.user._id, 'items.product': product._id })) {
    throw new AppError('This product appears on an invoice and cannot be deleted.', 409, 'PRODUCT_IN_USE');
  }
  await product.deleteOne();
  await Promise.all([
    Sale.deleteMany({ owner: req.user._id, product: product._id }),
    Forecast.deleteMany({ owner: req.user._id, product: product._id }),
  ]);
  res.json({ success: true, data: { deleted: true } });
};

export const exportProductsCsv = async (req, res) => {
  const products = await Product.find({ owner: req.user._id })
    .sort({ sku: 1 })
    .select('name sku barcode category price cost stock minStock leadTimeDays')
    .lean();
  const escape = (value) => {
    const safe = String(value ?? '').replaceAll('"', '""');
    return `"${/^[=+\-@\t\r]/.test(safe) ? `'${safe}` : safe}"`;
  };
  const rows = [
    ['name', 'sku', 'barcode', 'category', 'price', 'cost', 'stock', 'min_stock', 'lead_time_days'],
    ...products.map((product) => [
      product.name, product.sku, product.barcode ?? '', product.category, product.price, product.cost,
      product.stock, product.minStock, product.leadTimeDays,
    ]),
  ];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="retailiq-products.csv"');
  res.send(rows.map((row) => row.map(escape).join(',')).join('\r\n'));
};

export const importProductsCsv = async (req, res) => {
  const existing = await Product.find({ owner: req.user._id })
    .select('name sku barcode category price cost stock minStock leadTimeDays').lean();
  const { total, valid, invalid } = parseProductsCsv(req.body?.csv, existing);
  const imported = [];
  const errors = [...invalid];
  let created = 0;
  let updated = 0;

  for (const row of valid) {
    const { rowNumber, action, existingProductId, providedFields, ...productFields } = row;
    let product;
    try {
      if (action === 'update') {
        const changes = { name: productFields.name, price: productFields.price };
        if (providedFields.includes('category')) changes.category = productFields.category;
        if (providedFields.includes('cost')) changes.cost = productFields.cost;
        if (providedFields.includes('min_stock')) changes.minStock = productFields.minStock;
        if (providedFields.includes('lead_time_days')) changes.leadTimeDays = productFields.leadTimeDays;
        if (providedFields.includes('barcode') && productFields.barcode) changes.barcode = productFields.barcode;
        const update = { $set: changes };
        if (providedFields.includes('barcode') && !productFields.barcode) update.$unset = { barcode: 1 };
        product = await Product.findOneAndUpdate(
          { _id: existingProductId, owner: req.user._id },
          update,
          { returnDocument: 'after', runValidators: true },
        );
        if (!product) throw new AppError('A product changed during import. Reload the catalog and retry.', 409, 'PRODUCT_CHANGED');
        updated += 1;
      } else {
        product = await Product.create({ ...productFields, owner: req.user._id });
        if (product.stock > 0) {
          await StockMovement.create({
            owner: req.user._id,
            product: product._id,
            sku: product.sku,
            type: 'opening',
            quantityDelta: product.stock,
            quantityBefore: 0,
            quantityAfter: product.stock,
            reason: 'Opening stock from product CSV import',
          });
        }
        created += 1;
      }
      imported.push(product);
    } catch (error) {
      if (product && action === 'create') {
        await StockMovement.deleteMany({ owner: req.user._id, product: product._id, type: 'opening' });
        await product.deleteOne();
      }
      if (error.code !== 11000) throw error;
      const reason = error.keyPattern?.barcode
        ? `Barcode already exists: ${row.barcode}`
        : `SKU already exists: ${row.sku}`;
      errors.push({ row: rowNumber, reason });
    }
  }

  res.status(201).json({
    success: true,
    data: { total, imported: imported.length, created, updated, rejected: errors.length, errors: errors.slice(0, 100) },
  });
};
