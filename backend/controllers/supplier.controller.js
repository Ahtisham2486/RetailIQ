import { randomUUID } from 'node:crypto';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { Supplier } from '../models/Supplier.js';
import { Product } from '../models/Product.js';
import { StockMovement } from '../models/StockMovement.js';
import { AppError } from '../utils/AppError.js';
import { getPaging } from '../utils/helpers.js';
import { parseSupplierCsv } from '../services/supplierCsv.service.js';
import { StockImport } from '../models/StockImport.js';

const FIELDS = ['name', 'contactName', 'email', 'phone', 'paymentTerms', 'leadTimeDays', 'notes'];

export const previewStockCsv = async (req, res) => {
  const parsed = parseSupplierCsv(req.body?.csv);
  const [products, previousImport] = await Promise.all([
    Product.find({ owner: req.user._id }).select('sku barcode').lean(),
    StockImport.findOne({ owner: req.user._id, fingerprint: parsed.fingerprint }).select('importId fileName createdAt imported').lean(),
  ]);
  const skuSet = new Set(products.map(p => p.sku.toUpperCase())); const barcodeSet = new Set(products.map(p => p.barcode).filter(Boolean));
  const valid = parsed.valid.map(row => ({ ...row, action: skuSet.has(row.sku) || (row.barcode && barcodeSet.has(row.barcode)) ? 'update' : 'create' }));
  res.json({ success: true, data: { ...parsed, validCount: valid.length, invalidCount: parsed.invalid.length, sample: valid.slice(0, 15), errors: parsed.invalid, valid, previousImport } });
};

export const importStockCsv = async (req, res) => {
  const owner = req.user._id; const parsed = parseSupplierCsv(req.body?.csv);
  if (await StockImport.exists({ owner, fingerprint: parsed.fingerprint })) throw new AppError('This supplier file was already imported.', 409, 'IMPORT_ALREADY_EXISTS');
  const existing = await Product.find({ owner }).select('sku barcode stock').lean();
  const bySku = new Map(existing.map(p => [p.sku.toUpperCase(), p])); const byBarcode = new Map(existing.filter(p => p.barcode).map(p => [p.barcode, p]));
  const errors = [...parsed.invalid]; const changed = []; const created = []; let imported = 0;
  const importId = randomUUID();
  try {
    for (const row of parsed.valid) {
      let product = bySku.get(row.sku) || (row.barcode ? byBarcode.get(row.barcode) : null);
      try {
        if (product && row.barcode && product.barcode && product.barcode !== row.barcode) throw new AppError(`Barcode conflicts with SKU ${product.sku}`, 409, 'IDENTIFIER_CONFLICT');
        if (!product && row.barcode && byBarcode.has(row.barcode)) product = byBarcode.get(row.barcode);
        let before = 0;
        if (!product) {
          const doc = await Product.create({ owner, name: row.name, sku: row.sku, ...(row.barcode ? { barcode: row.barcode } : {}), category: row.category, cost: row.cost, price: row.price, stock: row.quantity, minStock: row.minStock });
          product = { _id: doc._id, sku: doc.sku }; created.push(doc._id);
        } else {
          const updated = await Product.findOneAndUpdate({ _id: product._id, owner }, { $inc: { stock: row.quantity }, $set: { name: row.name, category: row.category, cost: row.cost, price: row.price, minStock: row.minStock, ...(row.barcode && !product.barcode ? { barcode: row.barcode } : {}) } }, { returnDocument: 'after', runValidators: true });
          if (!updated) throw new Error('Product disappeared during import');
          before = updated.stock - row.quantity;
        }
        changed.push({ product, before, quantity: row.quantity, row });
        if (row.quantity > 0) await StockMovement.create({ owner, product: product._id, sku: product.sku, type: created.includes(product._id) ? 'opening' : 'receipt', quantityDelta: row.quantity, quantityBefore: before, quantityAfter: before + row.quantity, reason: 'Supplier CSV stock receipt', supplier: row.supplier, occurredAt: row.date ? new Date(row.date) : new Date(), reference: importId });
        imported += 1;
      } catch (error) {
        if (error?.code === 11000) errors.push({ row: row.rowNumber, reason: `SKU or barcode already exists: ${row.sku}` });
        else throw error;
      }
    }
    await StockImport.create({ owner, importId, fingerprint: parsed.fingerprint, fileName: String(req.body?.fileName ?? '').slice(0, 200), imported, rejected: errors.length, rowIssues: errors.slice(0, 500) });
  } catch (error) {
    await StockMovement.deleteMany({ owner, reference: importId });
    for (const c of changed) if (!created.includes(c.product._id)) await Product.updateOne({ _id: c.product._id, owner }, { $inc: { stock: -c.quantity } });
    if (created.length) await Product.deleteMany({ owner, _id: { $in: created } });
    await StockImport.deleteOne({ owner, importId });
    if (error?.code === 11000) throw new AppError('This supplier file was already imported.', 409, 'IMPORT_ALREADY_EXISTS');
    throw error;
  }
  res.status(201).json({ success: true, data: { importId, imported, rejected: errors.length, errors: errors.slice(0, 100) } });
};

export const listSuppliers = async (req, res) => {
  const suppliers = await Supplier.find({ owner: req.user._id }).sort({ name: 1 }).lean();
  res.json({ success: true, data: suppliers });
};

export const createSupplier = async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) throw new AppError('Supplier name is required.', 400, 'VALIDATION_ERROR');
  const supplier = await Supplier.create({ ...Object.fromEntries(FIELDS.filter((field) => field !== 'name' && Object.hasOwn(req.body, field)).map((field) => [field, req.body[field]])), name, owner: req.user._id });
  res.status(201).json({ success: true, data: supplier });
};

export const updateSupplier = async (req, res) => {
  const changes = Object.fromEntries(FIELDS.filter((field) => Object.hasOwn(req.body ?? {}, field)).map((field) => [field, req.body[field]]));
  if (Object.hasOwn(changes, 'name') && !String(changes.name).trim()) {
    throw new AppError('Supplier name is required.', 400, 'VALIDATION_ERROR');
  }
  const supplier = await Supplier.findOneAndUpdate(
    { _id: req.params.id, owner: req.user._id },
    changes,
    { returnDocument: 'after', runValidators: true },
  );
  if (!supplier) throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
  res.json({ success: true, data: supplier });
};

export const deleteSupplier = async (req, res) => {
  const supplier = await Supplier.findOne({ _id: req.params.id, owner: req.user._id });
  if (!supplier) throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
  if (await PurchaseOrder.exists({ owner: req.user._id, supplier: supplier._id })) {
    throw new AppError('This supplier has purchase order history and cannot be deleted.', 409, 'SUPPLIER_IN_USE');
  }
  await supplier.deleteOne();
  res.json({ success: true, data: { deleted: true } });
};

export const listPurchaseOrders = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 10);
  const filter = { owner: req.user._id };
  const status = String(req.query.status ?? '').trim();
  if (['draft', 'ordered', 'partially_received', 'received', 'cancelled'].includes(status)) {
    filter.status = status;
  }
  const [data, total] = await Promise.all([
    PurchaseOrder.find(filter).populate('supplier', 'name email phone').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    PurchaseOrder.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};

export const createPurchaseOrder = async (req, res) => {
  const { supplierId, orderNumber, expectedAt, notes, lines } = req.body ?? {};
  if (typeof supplierId !== 'string' || !Array.isArray(lines) || lines.length === 0 || lines.length > 200) {
    throw new AppError('Select a supplier and add between 1 and 200 order lines.', 400, 'VALIDATION_ERROR');
  }
  const supplier = await Supplier.findOne({ _id: supplierId, owner: req.user._id });
  if (!supplier) throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');

  const ids = lines.map((line) => line?.productId);
  if (ids.some((id) => typeof id !== 'string') || new Set(ids).size !== ids.length) {
    throw new AppError('Each product must appear once and use a valid product ID.', 400, 'VALIDATION_ERROR');
  }
  const products = await Product.find({ owner: req.user._id, _id: { $in: ids } }).lean();
  if (products.length !== ids.length) throw new AppError('One or more products were not found.', 404, 'PRODUCT_NOT_FOUND');
  const productById = new Map(products.map((product) => [String(product._id), product]));
  const orderLines = lines.map((line) => {
    const product = productById.get(line.productId);
    const quantity = Number(line.quantity);
    const unitCost = line.unitCost === '' || line.unitCost === undefined ? product.cost : Number(line.unitCost);
    if (!Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitCost) || unitCost < 0) {
      throw new AppError(`Invalid quantity or cost for ${product.name}.`, 400, 'VALIDATION_ERROR');
    }
    return {
      product: product._id,
      sku: product.sku,
      name: product.name,
      quantity,
      receivedQuantity: 0,
      unitCost,
    };
  });
  const safeOrderNumber = typeof orderNumber === 'string' && orderNumber.trim()
    ? orderNumber.trim().slice(0, 60)
    : `PO-${Date.now()}`;
  const expectedDate = expectedAt ? new Date(expectedAt) : null;
  if (expectedDate && Number.isNaN(expectedDate.getTime())) {
    throw new AppError('Expected arrival date is invalid.', 400, 'VALIDATION_ERROR');
  }
  const order = await PurchaseOrder.create({
    owner: req.user._id,
    supplier: supplier._id,
    orderNumber: safeOrderNumber,
    expectedAt: expectedDate,
    notes: typeof notes === 'string' ? notes.slice(0, 2000) : '',
    lines: orderLines,
  });
  res.status(201).json({ success: true, data: order });
};

export const placePurchaseOrder = async (req, res) => {
  const order = await PurchaseOrder.findOneAndUpdate(
    { _id: req.params.id, owner: req.user._id, status: 'draft' },
    { $set: { status: 'ordered' } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!order) throw new AppError('Only a draft order can be marked as ordered.', 409, 'INVALID_ORDER_STATE');
  res.json({ success: true, data: order });
};

export const cancelPurchaseOrder = async (req, res) => {
  const order = await PurchaseOrder.findOneAndUpdate(
    { _id: req.params.id, owner: req.user._id, status: { $in: ['draft', 'ordered', 'partially_received'] }, receiptLockAt: null },
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!order) throw new AppError('This order cannot be cancelled.', 409, 'INVALID_ORDER_STATE');
  res.json({ success: true, data: order });
};

export const receivePurchaseOrder = async (req, res) => {
  const now = new Date();
  const lockExpiredAt = new Date(now.getTime() - 5 * 60 * 1000);
  const order = await PurchaseOrder.findOneAndUpdate(
    {
      _id: req.params.id,
      owner: req.user._id,
      status: { $in: ['ordered', 'partially_received'] },
      $or: [{ receiptLockAt: null }, { receiptLockAt: { $lt: lockExpiredAt } }],
    },
    { $set: { receiptLockAt: now } },
    { returnDocument: 'after', runValidators: true },
  ).select('+receiptLockAt');
  if (!order) throw new AppError('Order is not receivable, or another receipt is being processed.', 409, 'INVALID_ORDER_STATE');
  const originalStatus = order.status;

  const rawReceipts = req.body?.receipts;
  if (!Array.isArray(rawReceipts) || rawReceipts.length === 0) {
    order.receiptLockAt = null;
    await order.save();
    throw new AppError('Enter at least one received quantity.', 400, 'VALIDATION_ERROR');
  }
  const receiptByLine = new Map();
  for (const receipt of rawReceipts) {
    if (typeof receipt?.lineId !== 'string' || receiptByLine.has(receipt.lineId) ||
        !Number.isInteger(Number(receipt.quantity)) || Number(receipt.quantity) < 1) {
      order.receiptLockAt = null;
      await order.save();
      throw new AppError('Receipt quantities must be positive whole numbers for unique order lines.', 400, 'VALIDATION_ERROR');
    }
    receiptByLine.set(receipt.lineId, Number(receipt.quantity));
  }
  const receiveLines = order.lines.filter((line) => receiptByLine.has(String(line._id)));
  const unknownLine = [...receiptByLine.keys()].some((lineId) => !order.lines.some((line) => String(line._id) === lineId));
  if (unknownLine || receiveLines.some((line) => line.receivedQuantity + receiptByLine.get(String(line._id)) > line.quantity)) {
    order.receiptLockAt = null;
    await order.save();
    throw new AppError('Received quantities cannot exceed outstanding order quantities.', 400, 'RECEIPT_EXCEEDS_ORDER');
  }

  const changedProducts = [];
  const movements = [];
  const receiptReference = `${order.orderNumber}/receipt/${randomUUID()}`;
  try {
    for (const line of receiveLines) {
      const quantity = receiptByLine.get(String(line._id));
      const productBefore = await Product.findOne({ _id: line.product, owner: req.user._id }).select('cost').lean();
      if (!productBefore) throw new AppError(`Product ${line.sku} is no longer available.`, 409, 'PRODUCT_NOT_FOUND');
      const updated = await Product.findOneAndUpdate(
        { _id: line.product, owner: req.user._id },
        { $inc: { stock: quantity }, $set: { cost: line.unitCost } },
        { returnDocument: 'after', runValidators: true },
      );
      if (!updated) throw new AppError(`Product ${line.sku} is no longer available.`, 409, 'PRODUCT_NOT_FOUND');
      changedProducts.push({
        product: updated,
        line,
        quantity,
        before: updated.stock - quantity,
        oldCost: productBefore.cost,
        oldReceivedQuantity: line.receivedQuantity,
      });
      line.receivedQuantity += quantity;
      movements.push({
        owner: req.user._id,
        product: updated._id,
        sku: line.sku,
        type: 'receipt',
        quantityDelta: quantity,
        quantityBefore: updated.stock - quantity,
        quantityAfter: updated.stock,
        reason: 'Purchase order receipt',
        reference: receiptReference,
      });
    }
    await StockMovement.insertMany(movements);
    order.status = order.lines.every((line) => line.receivedQuantity === line.quantity)
      ? 'received'
      : 'partially_received';
    order.receiptLockAt = null;
    await order.save();
  } catch (error) {
    for (const change of changedProducts) {
      await Product.updateOne(
        { _id: change.product._id, owner: req.user._id },
        { $inc: { stock: -change.quantity }, $set: { cost: change.oldCost } },
      );
      change.line.receivedQuantity = change.oldReceivedQuantity;
    }
    await StockMovement.deleteMany({ owner: req.user._id, reference: receiptReference, type: 'receipt' });
    order.status = originalStatus;
    order.receiptLockAt = null;
    await order.save();
    throw error;
  }
  res.json({ success: true, data: order });
};

export const adjustStock = async (req, res) => {
  const { productId, quantityDelta, reason, notes } = req.body ?? {};
  const delta = Number(quantityDelta);
  const allowedReasons = ['count_correction', 'damaged', 'lost', 'return', 'other'];
  if (typeof productId !== 'string' || !Number.isInteger(delta) || delta === 0 ||
      !allowedReasons.includes(reason) || (reason === 'other' && (typeof notes !== 'string' || !notes.trim()))) {
    throw new AppError('Choose a product, a non-zero whole-number adjustment, and a reason.', 400, 'VALIDATION_ERROR');
  }
  const filter = { _id: productId, owner: req.user._id };
  if (delta < 0) filter.stock = { $gte: Math.abs(delta) };
  const updated = await Product.findOneAndUpdate(
    filter,
    { $inc: { stock: delta } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) {
    const exists = await Product.exists({ _id: productId, owner: req.user._id });
    if (!exists) throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    throw new AppError('Stock cannot be adjusted below zero.', 400, 'INSUFFICIENT_STOCK');
  }
  try {
    await StockMovement.create({
      owner: req.user._id,
      product: updated._id,
      sku: updated.sku,
      type: 'adjustment',
      quantityDelta: delta,
      quantityBefore: updated.stock - delta,
      quantityAfter: updated.stock,
      reason,
      reference: reason === 'other' ? notes.trim().slice(0, 200) : String(notes ?? '').trim().slice(0, 200),
    });
  } catch (error) {
    await Product.updateOne({ _id: updated._id, owner: req.user._id }, { $inc: { stock: -delta } });
    throw error;
  }
  res.status(201).json({ success: true, data: updated });
};

export const listStockMovements = async (req, res) => {
  const { page, limit, skip } = getPaging(req.query, 20);
  const filter = { owner: req.user._id };
  if (typeof req.query.productId === 'string') filter.product = req.query.productId;
  const [data, total] = await Promise.all([
    StockMovement.find(filter).populate('product', 'name').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    StockMovement.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};
