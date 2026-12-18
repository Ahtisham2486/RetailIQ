import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { SalesImport } from '../models/SalesImport.js';
import { Forecast } from '../models/Forecast.js';
import { parseSalesCsv } from '../services/csv.service.js';
import { asString, toDay, getPaging } from '../utils/helpers.js';
import { AppError } from '../utils/AppError.js';
import { StockMovement } from '../models/StockMovement.js';
import { randomUUID } from 'node:crypto';

export const recordSale = async (req, res) => {
  const owner = req.user._id;
  const { items, discount = 0, tax = 0, paymentMethod = 'cash', date } = req.body ?? {};
  const safeDiscount = Number(discount), safeTax = Number(tax);
  const methods = ['cash', 'card', 'upi', 'bank_transfer', 'other'];
  if (!Array.isArray(items) || items.length < 1 || items.length > 100 || !Number.isFinite(safeDiscount) || safeDiscount < 0 || !Number.isFinite(safeTax) || safeTax < 0 || !methods.includes(paymentMethod)) {
    throw new AppError('Add sale items and valid discount, tax, and payment details.', 400, 'VALIDATION_ERROR');
  }
  const soldAt = date ? new Date(date) : new Date();
  if (Number.isNaN(soldAt.getTime()) || soldAt > new Date(Date.now() + 86400000)) throw new AppError('Sale date is invalid.', 400, 'VALIDATION_ERROR');
  const byId = new Map();
  for (const item of items) {
    const quantity = Number(item.quantity);
    if (typeof item.productId !== 'string' || !Number.isInteger(quantity) || quantity < 1) throw new AppError('Each item needs a product and positive whole-number quantity.', 400, 'VALIDATION_ERROR');
    byId.set(item.productId, (byId.get(item.productId) ?? 0) + quantity);
  }
  const products = await Product.find({ owner, _id: { $in: [...byId.keys()] } }).lean();
  if (products.length !== byId.size) throw new AppError('One or more products were not found.', 404, 'PRODUCT_NOT_FOUND');
  const productMap = new Map(products.map((p) => [String(p._id), p]));
  const subtotal = [...byId].reduce((sum, [id, qty]) => sum + productMap.get(id).price * qty, 0);
  if (safeDiscount > subtotal) throw new AppError('Discount cannot exceed the subtotal.', 400, 'VALIDATION_ERROR');
  const transactionId = randomUUID();
  const changed = [];
  try {
    for (const [id, quantity] of byId) {
      const product = productMap.get(id);
      const updated = await Product.findOneAndUpdate({ _id: id, owner, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { returnDocument: 'after' });
      if (!updated) throw new AppError(`Insufficient stock for ${product.name}.`, 409, 'INSUFFICIENT_STOCK');
      changed.push({ product, quantity, after: updated.stock });
    }
    const lines = [...byId].map(([id, quantity]) => {
      const p = productMap.get(id); const lineDiscount = subtotal > 0 ? safeDiscount * (p.price * quantity / subtotal) : 0;
      const revenue = Math.round((p.price * quantity - lineDiscount + safeTax * (p.price * quantity - lineDiscount) / Math.max(1, subtotal - safeDiscount)) * 100) / 100;
      return { owner, product: p._id, sku: p.sku, date: soldAt, quantity, unitPrice: p.price, revenue, transactionId, costPrice: p.cost, profit: Math.round((p.price * quantity - lineDiscount - p.cost * quantity) * 100) / 100, discount: Math.round(lineDiscount * 100) / 100, tax: Math.round((revenue - (p.price * quantity - lineDiscount)) * 100) / 100, paymentMethod };
    });
    await Sale.insertMany(lines);
    await StockMovement.insertMany(changed.map(({ product, quantity, after }) => ({ owner, product: product._id, sku: product.sku, type: 'sale', quantityDelta: -quantity, quantityBefore: after + quantity, quantityAfter: after, reason: 'Recorded sale', reference: transactionId })));
    await Forecast.deleteMany({ owner });
    res.status(201).json({ success: true, data: { transactionId, subtotal, discount: safeDiscount, tax: safeTax, total: Math.round(lines.reduce((s, l) => s + l.revenue, 0) * 100) / 100, items: lines.length } });
  } catch (error) {
    await Sale.deleteMany({ owner, transactionId });
    await StockMovement.deleteMany({ owner, reference: transactionId });
    for (const c of changed) await Product.updateOne({ _id: c.product._id, owner }, { $inc: { stock: c.quantity } });
    throw error;
  }
};

const skuMap = async (owner) => {
  const products = await Product.find({ owner }).select('sku cost').lean();
  return new Map(products.map((p) => [p.sku, p]));
};

// Step 1: validate only. Nothing is saved.
export const previewImport = async (req, res) => {
  const { total, valid, invalid, duplicateRows, fingerprint } = parseSalesCsv(req.body?.csv, await skuMap(req.user._id));
  const previousImport = await SalesImport.findOne({
    owner: req.user._id, fingerprint, status: 'imported',
  }).select('importId fileName createdAt imported').lean();
  res.json({
    success: true,
    data: {
      total, validCount: valid.length, invalidCount: invalid.length,
      sample: valid.slice(0, 10).map((v) => ({ ...v, date: toDay(v.date) })),
      errors: invalid.slice(0, 50),
      duplicateRows,
      previousImport,
    },
  });
};

// Step 2: validate AGAIN (never trust the preview) and save the valid rows.
export const importSales = async (req, res) => {
  const owner = req.user._id;
  const skus = await skuMap(owner);
  const { valid, invalid, duplicateRows, fingerprint } = parseSalesCsv(req.body?.csv, skus);
  if (duplicateRows.length && req.body?.allowDuplicateRows !== true) {
    throw new AppError('Confirm that identical rows represent separate sales before importing', 400, 'DUPLICATE_ROWS');
  }
  const previousImport = await SalesImport.findOne({ owner, fingerprint, status: 'imported' }).select('importId').lean();
  if (previousImport) {
    throw new AppError('This file matches a successful import. Undo that import before importing it again.', 409, 'IMPORT_ALREADY_EXISTS');
  }
  const importId = new mongoose.Types.ObjectId().toString();
  const docs = valid.map((v) => {
    const catalog = skus.get(v.sku); const costPrice = v.costPrice ?? catalog.cost;
    return { owner, product: catalog._id, importId, ...v, transactionId: v.transactionId || importId, costPrice, profit: Math.round((v.revenue - costPrice * v.quantity) * 100) / 100 };
  });
  const products = await Product.find({ owner, _id: { $in: [...new Set(docs.map(d => d.product))] } }).lean();
  const byId = new Map(products.map(p => [String(p._id), p]));
  const quantities = new Map();
  for (const doc of docs) quantities.set(String(doc.product), (quantities.get(String(doc.product)) ?? 0) + doc.quantity);
  const changed = [];
  try {
    for (const [id, quantity] of quantities) {
      const p = byId.get(id);
      const updated = await Product.findOneAndUpdate({ _id: id, owner, stock: { $gte: quantity } }, { $inc: { stock: -quantity } }, { returnDocument: 'after' });
      if (!updated) throw new AppError(`Insufficient stock for ${p?.name ?? id}.`, 409, 'INSUFFICIENT_STOCK');
      changed.push({ product: p, quantity, after: updated.stock });
    }
    for (let i = 0; i < docs.length; i += 1000) await Sale.insertMany(docs.slice(i, i + 1000)); // batches
    await StockMovement.insertMany(changed.map(({ product, quantity, after }) => ({ owner, product: product._id, sku: product.sku, type: 'sale', quantityDelta: -quantity, quantityBefore: after + quantity, quantityAfter: after, reason: 'Historical sales CSV import', reference: importId })));
    await SalesImport.create({
      owner, importId, fingerprint, fileName: asString(req.body?.fileName).slice(0, 200),
      imported: docs.length, rejected: invalid.length, rowIssues: invalid.slice(0, 500),
    });
  } catch (error) {
    await Sale.deleteMany({ owner, importId });
    await StockMovement.deleteMany({ owner, reference: importId, type: 'sale' });
    for (const c of changed) await Product.updateOne({ _id: c.product._id, owner }, { $inc: { stock: c.quantity } });
    if (error?.code === 11000) {
      throw new AppError('This file matches a successful import. Undo that import before importing it again.', 409, 'IMPORT_ALREADY_EXISTS');
    }
    throw error;
  }

  res.status(201).json({ success: true, data: { importId, imported: docs.length, rejected: invalid.length, errors: invalid.slice(0, 50) } });
};

export const listImports = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 10);
  const filter = { owner: req.user._id };
  const [data, total] = await Promise.all([
    SalesImport.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select('importId fileName imported rejected rowIssues status createdAt').lean(),
    SalesImport.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};

export const undoImport = async (req, res) => {
  const owner = req.user._id;
  const batch = await SalesImport.findOne({ owner, importId: req.params.importId });
  if (!batch) throw new AppError('Sales import not found', 404, 'IMPORT_NOT_FOUND');
  if (batch.status !== 'imported') throw new AppError('This sales import is not available to undo', 409, 'IMPORT_NOT_UNDOABLE');

  const result = await Sale.deleteMany({ owner, importId: batch.importId });
  const movements = await StockMovement.find({ owner, reference: batch.importId, type: 'sale' }).lean();
  for (const movement of movements) await Product.updateOne({ _id: movement.product, owner }, { $inc: { stock: -movement.quantityDelta } });
  await StockMovement.deleteMany({ owner, reference: batch.importId, type: 'sale' });
  await Forecast.deleteMany({ owner });
  batch.status = 'undone';
  await batch.save();
  res.json({ success: true, data: { importId: batch.importId, removed: result.deletedCount, status: batch.status } });
};

export const listSales = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 10);
  const filter = { owner: req.user._id };
  const sku = asString(req.query.sku).toUpperCase();
  if (sku) filter.sku = sku;
  if (req.query.category) {
    const categoryProducts = await Product.find({ owner: req.user._id, category: asString(req.query.category) }).select('_id').lean();
    filter.product = { $in: categoryProducts.map(p => p._id) };
  }
  if (req.query.productId) filter.product = req.query.productId;
  if (req.query.paymentMethod) filter.paymentMethod = asString(req.query.paymentMethod);
  const status = asString(req.query.status);
  if (status) {
    if (!['completed', 'voided'].includes(status)) throw new AppError('Sale status filter is invalid.', 400, 'VALIDATION_ERROR');
    filter.status = status;
  }
  if (req.query.from || req.query.to) filter.date = { ...(req.query.from ? { $gte: new Date(req.query.from) } : {}), ...(req.query.to ? { $lte: new Date(`${req.query.to}T23:59:59.999Z`) } : {}) };
  const [data, total] = await Promise.all([
    Sale.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Sale.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};
