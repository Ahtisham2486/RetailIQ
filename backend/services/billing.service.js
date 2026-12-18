import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { Forecast } from '../models/Forecast.js';
import { Invoice } from '../models/Invoice.js';
import { InvoiceSequence } from '../models/InvoiceSequence.js';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { StockMovement } from '../models/StockMovement.js';
import { AppError } from '../utils/AppError.js';

const TAX_RATES = new Set([0, 5, 12, 18, 28]);
const PAYMENT_METHODS = new Set(['cash', 'upi', 'card', 'other']);
const MONEY_LIMIT = 10_000_000;

function validation(message) {
  throw new AppError(message, 400, 'VALIDATION_ERROR');
}

function toPaise(value, field, { required = false } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
    if (required) validation(`${field} is required.`);
    return 0;
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    validation(`${field} must be a valid amount.`);
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > MONEY_LIMIT) {
    validation(`${field} must be a non-negative amount no greater than ${MONEY_LIMIT}.`);
  }
  return Math.round(amount * 100);
}

function fromPaise(value) {
  return value / 100;
}

function roundRatio(numerator, denominator) {
  return Math.floor((numerator + denominator / 2) / denominator);
}

function allocateDiscount(discount, lines) {
  const total = lines.reduce((sum, line) => sum + line.grossPaise, 0);
  if (discount > total) validation('Bill discount cannot exceed the items total.');
  if (discount === 0 || total === 0) return lines.map(() => 0);

  const denominator = BigInt(total);
  const allocations = lines.map((line) => Number(BigInt(discount) * BigInt(line.grossPaise) / denominator));
  let remainder = discount - allocations.reduce((sum, amount) => sum + amount, 0);
  const order = lines.map((line, index) => ({
    index,
    fraction: BigInt(discount) * BigInt(line.grossPaise) % denominator,
    capacity: line.grossPaise - allocations[index],
  })).sort((a, b) => (a.fraction === b.fraction ? a.index - b.index : a.fraction > b.fraction ? -1 : 1));

  for (const entry of order) {
    if (remainder === 0) break;
    if (entry.capacity > 0) {
      allocations[entry.index] += 1;
      remainder -= 1;
    }
  }
  return allocations;
}

function priceLine(grossPaise, taxRate, taxMode) {
  if (taxMode === 'inclusive') {
    const taxablePaise = roundRatio(grossPaise * 100, 100 + taxRate);
    return {
      taxablePaise,
      taxPaise: grossPaise - taxablePaise,
      totalPaise: grossPaise,
    };
  }
  const taxPaise = roundRatio(grossPaise * taxRate, 100);
  return {
    taxablePaise: grossPaise,
    taxPaise,
    totalPaise: grossPaise + taxPaise,
  };
}

function normalizeCheckout(body) {
  if (!body || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
    validation('Add between 1 and 100 products to the invoice.');
  }
  const taxMode = body.taxMode;
  if (!['exclusive', 'inclusive'].includes(taxMode)) validation('Choose tax-inclusive or tax-exclusive pricing.');
  const paymentMethod = body.paymentMethod;
  if (!PAYMENT_METHODS.has(paymentMethod)) validation('Choose a valid payment method.');
  const hasAmountReceived = body.amountReceived !== undefined &&
    body.amountReceived !== null &&
    !(typeof body.amountReceived === 'string' && !body.amountReceived.trim());
  if (hasAmountReceived) {
    toPaise(body.amountReceived, 'Amount received');
  }

  const seenProducts = new Set();
  const items = body.items.map((item) => {
    const productId = typeof item?.productId === 'string' ? item.productId.trim() : '';
    if (!mongoose.isValidObjectId(productId)) validation('Each invoice item must reference a valid product.');
    if (seenProducts.has(productId)) validation('Each product can appear only once in the invoice.');
    seenProducts.add(productId);
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
      validation('Each product quantity must be a whole number between 1 and 10,000.');
    }
    const taxRate = Number(item.taxRate);
    if (!TAX_RATES.has(taxRate)) validation('GST rate must be 0%, 5%, 12%, 18%, or 28%.');
    return {
      productId,
      quantity,
      taxRate,
      itemDiscountPaise: toPaise(item.discountAmount ?? 0, 'Item discount'),
    };
  });

  if (body.customerName !== undefined && typeof body.customerName !== 'string') {
    validation('Customer name must be text.');
  }
  if (body.customerPhone !== undefined && typeof body.customerPhone !== 'string') {
    validation('Customer phone must be text.');
  }
  const customerName = body.customerName?.trim() ?? '';
  const customerPhone = body.customerPhone?.trim() ?? '';
  if (customerName.length > 150) validation('Customer name must be 150 characters or fewer.');
  if (customerPhone.length > 32) validation('Customer phone must be 32 characters or fewer.');

  return {
    items,
    taxMode,
    paymentMethod,
    billDiscountPaise: toPaise(body.billDiscount ?? 0, 'Bill discount'),
    amountReceivedPaise: hasAmountReceived ? toPaise(body.amountReceived, 'Amount received') : 0,
    hasAmountReceived,
    customerName,
    customerPhone,
  };
}

function checkoutHash(checkout) {
  return createHash('sha256').update(JSON.stringify(checkout)).digest('hex');
}

function calculateInvoiceLines(checkout, products) {
  const byId = new Map(products.map((product) => [String(product._id), product]));
  if (byId.size !== checkout.items.length) {
    throw new AppError('One or more products were not found in your catalog.', 404, 'PRODUCT_NOT_FOUND');
  }

  const prepared = checkout.items.map((item) => {
    const product = byId.get(item.productId);
    const unitPricePaise = toPaise(product.price, 'Product selling price', { required: true });
    const unitCostPaise = toPaise(product.cost ?? 0, 'Product cost');
    const subtotalPaise = unitPricePaise * item.quantity;
    if (!Number.isSafeInteger(subtotalPaise)) validation('Invoice amount is too large.');
    if (item.itemDiscountPaise > subtotalPaise) {
      validation(`Discount cannot exceed the line total for ${product.name}.`);
    }
    const grossPaise = subtotalPaise - item.itemDiscountPaise;
    return { ...item, product, unitPricePaise, unitCostPaise, subtotalPaise, grossPaise };
  });
  const discounts = allocateDiscount(checkout.billDiscountPaise, prepared);

  const lines = prepared.map((line, index) => {
    const billDiscountPaise = discounts[index];
    const priced = priceLine(line.grossPaise - billDiscountPaise, line.taxRate, checkout.taxMode);
    return {
      product: line.product._id,
      name: line.product.name,
      sku: line.product.sku,
      barcode: line.product.barcode ?? '',
      quantity: line.quantity,
      unitPrice: fromPaise(line.unitPricePaise),
      unitCost: fromPaise(line.unitCostPaise),
      itemDiscount: fromPaise(line.itemDiscountPaise),
      billDiscount: fromPaise(billDiscountPaise),
      taxRate: line.taxRate,
      taxableAmount: fromPaise(priced.taxablePaise),
      tax: fromPaise(priced.taxPaise),
      total: fromPaise(priced.totalPaise),
      productRecord: line.product,
      unitCostPaise: line.unitCostPaise,
      subtotalPaise: line.subtotalPaise,
      itemDiscountPaise: line.itemDiscountPaise,
      billDiscountPaise,
      taxablePaise: priced.taxablePaise,
      taxPaise: priced.taxPaise,
      totalPaise: priced.totalPaise,
    };
  });
  const totalPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0);
  if (!Number.isSafeInteger(totalPaise)) validation('Invoice amount is too large.');

  let amountReceivedPaise = checkout.hasAmountReceived ? checkout.amountReceivedPaise : totalPaise;
  if (checkout.paymentMethod === 'cash' && !checkout.hasAmountReceived) {
    validation('Enter the amount received for a cash payment.');
  }
  if (amountReceivedPaise < totalPaise) {
    validation('Amount received must cover the invoice total.');
  }
  if (checkout.paymentMethod !== 'cash' && amountReceivedPaise !== totalPaise) {
    validation('For non-cash payments, amount received must equal the invoice total.');
  }

  return {
    lines,
    subtotalPaise: lines.reduce((sum, line) => sum + line.subtotalPaise, 0),
    itemDiscountPaise: lines.reduce((sum, line) => sum + line.itemDiscountPaise, 0),
    billDiscountPaise: checkout.billDiscountPaise,
    taxablePaise: lines.reduce((sum, line) => sum + line.taxablePaise, 0),
    taxPaise: lines.reduce((sum, line) => sum + line.taxPaise, 0),
    totalPaise,
    amountReceivedPaise,
  };
}

function toInvoiceItem(line) {
  return {
    product: line.product,
    name: line.name,
    sku: line.sku,
    barcode: line.barcode,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    unitCost: line.unitCost,
    itemDiscount: line.itemDiscount,
    billDiscount: line.billDiscount,
    taxRate: line.taxRate,
    taxableAmount: line.taxableAmount,
    tax: line.tax,
    total: line.total,
  };
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function isTransactionUnavailable(error) {
  return error?.code === 20 && /transaction numbers are only allowed|replica set|mongos/i.test(error.message);
}

function rethrowTransactionError(error) {
  if (isTransactionUnavailable(error)) {
    throw new AppError(
      'Billing requires MongoDB replica-set transactions. Configure MongoDB Atlas or enable the local replica set.',
      503,
      'TRANSACTIONS_REQUIRED'
    );
  }
  throw error;
}

async function findIdempotentInvoice(owner, idempotencyKey, requestHash) {
  const existing = await Invoice.findOne({ owner, idempotencyKey }).lean();
  if (!existing) return null;
  if (existing.requestHash !== requestHash) {
    throw new AppError('This idempotency key was already used for a different checkout.', 409, 'IDEMPOTENCY_KEY_REUSED');
  }
  return existing;
}

export async function createInvoice({ owner, user, body, idempotencyKey }) {
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 128) {
    validation('A valid Idempotency-Key header is required.');
  }
  const checkout = normalizeCheckout(body);
  const requestHash = checkoutHash(checkout);
  const previous = await findIdempotentInvoice(owner, idempotencyKey, requestHash);
  if (previous) return { invoice: previous, duplicate: true };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      let invoice;
      let duplicate = false;
      await session.withTransaction(async () => {
        const existing = await Invoice.findOne({ owner, idempotencyKey }).session(session).lean();
        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new AppError('This idempotency key was already used for a different checkout.', 409, 'IDEMPOTENCY_KEY_REUSED');
          }
          invoice = existing;
          duplicate = true;
          return;
        }

        const productIds = checkout.items.map((item) => item.productId);
        const products = await Product.find({ owner, _id: { $in: productIds } }).session(session).lean();
        const calculation = calculateInvoiceLines(checkout, products);
        const sequence = await InvoiceSequence.findOneAndUpdate(
          { owner },
          { $inc: { nextValue: 1 } },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session }
        );
        if (!sequence) throw new Error('Unable to allocate an invoice number.');
        const invoiceNumber = `INV-${String(sequence.nextValue).padStart(6, '0')}`;
        const invoiceId = new mongoose.Types.ObjectId();
        const issuedAt = new Date();
        const movementDocs = [];

        for (const line of calculation.lines) {
          const product = line.productRecord;
          const updated = await Product.findOneAndUpdate(
            { _id: product._id, owner, stock: { $gte: line.quantity } },
            { $inc: { stock: -line.quantity } },
            { returnDocument: 'after', session }
          );
          if (!updated) {
            throw new AppError(`Insufficient stock for ${product.name}.`, 409, 'INSUFFICIENT_STOCK');
          }
          movementDocs.push({
            owner,
            product: product._id,
            sku: product.sku,
            type: 'sale',
            quantityDelta: -line.quantity,
            quantityBefore: updated.stock + line.quantity,
            quantityAfter: updated.stock,
            reason: `POS checkout ${invoiceNumber}`,
            reference: String(invoiceId),
            occurredAt: issuedAt,
          });
        }

        const [created] = await Invoice.create([{
          _id: invoiceId,
          owner,
          invoiceNumber,
          idempotencyKey,
          requestHash,
          storeName: String(user?.name ?? 'RetailIQ Store').trim().slice(0, 150) || 'RetailIQ Store',
          customerName: checkout.customerName,
          customerPhone: checkout.customerPhone,
          items: calculation.lines.map(toInvoiceItem),
          taxMode: checkout.taxMode,
          paymentMethod: checkout.paymentMethod,
          subtotal: fromPaise(calculation.subtotalPaise),
          itemDiscount: fromPaise(calculation.itemDiscountPaise),
          billDiscount: fromPaise(calculation.billDiscountPaise),
          discountTotal: fromPaise(calculation.itemDiscountPaise + calculation.billDiscountPaise),
          taxableAmount: fromPaise(calculation.taxablePaise),
          taxAmount: fromPaise(calculation.taxPaise),
          total: fromPaise(calculation.totalPaise),
          amountReceived: fromPaise(calculation.amountReceivedPaise),
          change: fromPaise(calculation.amountReceivedPaise - calculation.totalPaise),
          createdAt: issuedAt,
          updatedAt: issuedAt,
        }], { session });

        const sales = calculation.lines.map((line) => ({
          owner,
          product: line.product,
          invoice: created._id,
          sku: line.sku,
          date: issuedAt,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          revenue: line.total,
          transactionId: invoiceNumber,
          costPrice: line.unitCost,
          profit: fromPaise(line.taxablePaise - line.unitCostPaise * line.quantity),
          discount: line.itemDiscount + line.billDiscount,
          tax: line.tax,
          paymentMethod: checkout.paymentMethod,
          status: 'completed',
        }));
        await Sale.insertMany(sales, { session });
        await StockMovement.insertMany(movementDocs, { session });
        await Forecast.deleteMany({ owner }, { session });
        invoice = created.toObject();
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
      return { invoice, duplicate };
    } catch (error) {
      if (isDuplicateKey(error)) {
        const duplicate = await findIdempotentInvoice(owner, idempotencyKey, requestHash);
        if (duplicate) return { invoice: duplicate, duplicate: true };
        if (attempt < 2) continue;
      }
      rethrowTransactionError(error);
    } finally {
      await session.endSession();
    }
  }
  throw new AppError('Checkout could not be completed. Please retry with the same idempotency key.', 503, 'CHECKOUT_RETRY');
}

export async function voidInvoice({ owner, invoiceId, userId, reason }) {
  if (!mongoose.isValidObjectId(invoiceId)) {
    throw new AppError('Invoice not found.', 404, 'INVOICE_NOT_FOUND');
  }
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
  const session = await mongoose.startSession();
  try {
    let invoice;
    let duplicate = false;
    await session.withTransaction(async () => {
      const current = await Invoice.findOne({ _id: invoiceId, owner }).session(session);
      if (!current) throw new AppError('Invoice not found.', 404, 'INVOICE_NOT_FOUND');
      if (current.status === 'voided') {
        invoice = current.toObject();
        duplicate = true;
        return;
      }

      const quantities = new Map();
      for (const item of current.items) {
        const productId = String(item.product);
        quantities.set(productId, (quantities.get(productId) ?? 0) + item.quantity);
      }
      const movementDocs = [];
      for (const [productId, quantity] of quantities) {
        const updated = await Product.findOneAndUpdate(
          { _id: productId, owner },
          { $inc: { stock: quantity } },
          { returnDocument: 'after', session }
        );
        if (!updated) {
          throw new AppError(
            `Product ${current.items.find((item) => String(item.product) === productId)?.sku ?? productId} is missing; restore it before voiding this invoice.`,
            409,
            'INVOICE_PRODUCT_MISSING'
          );
        }
        movementDocs.push({
          owner,
          product: updated._id,
          sku: updated.sku,
          type: 'sale_reversal',
          quantityDelta: quantity,
          quantityBefore: updated.stock - quantity,
          quantityAfter: updated.stock,
          reason: `Voided invoice ${current.invoiceNumber}`,
          reference: String(current._id),
          occurredAt: new Date(),
        });
      }

      const salesUpdate = await Sale.updateMany(
        { owner, invoice: current._id, status: 'completed' },
        { $set: { status: 'voided' } },
        { session }
      );
      if (salesUpdate.modifiedCount !== current.items.length) {
        throw new AppError('Invoice sales records are inconsistent; the invoice was not voided.', 409, 'INVOICE_SALES_INCONSISTENT');
      }
      await StockMovement.insertMany(movementDocs, { session });
      current.status = 'voided';
      current.voidedAt = new Date();
      current.voidedBy = userId;
      current.voidReason = cleanReason;
      await current.save({ session });
      await Forecast.deleteMany({ owner }, { session });
      invoice = current.toObject();
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
    return { invoice, duplicate };
  } catch (error) {
    rethrowTransactionError(error);
  } finally {
    await session.endSession();
  }
}
