import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Invoice } from '../models/Invoice.js';
import { InvoiceSequence } from '../models/InvoiceSequence.js';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { StockMovement } from '../models/StockMovement.js';
import { User } from '../models/User.js';
import { getInvoice, listInvoices } from '../controllers/billing.controller.js';
import { deleteProduct } from '../controllers/product.controller.js';
import { getBillingAnalytics } from '../services/billingAnalytics.service.js';
import { salesByDay } from '../services/analytics.service.js';
import { createInvoice, voidInvoice } from '../services/billing.service.js';
import { testDatabaseUri } from '../testDatabase.js';

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const cashCheckout = (product, overrides = {}) => ({
  items: [{ productId: String(product._id), quantity: 1, discountAmount: 0, taxRate: 0 }],
  taxMode: 'exclusive',
  paymentMethod: 'cash',
  amountReceived: 100,
  ...overrides,
});

test('POS checkout calculates tax, is idempotent, isolates owners, and voids stock once', {
  skip: !testDatabaseUri,
}, async () => {
  const suffix = randomUUID();
  await mongoose.connect(testDatabaseUri);
  let ownerId;
  let otherOwnerId;
  try {
    await Promise.all([
      Invoice.init(), InvoiceSequence.init(), Product.init(), Sale.init(), StockMovement.init(),
    ]);
    const [owner, otherOwner] = await Promise.all([
      User.create({
        name: 'POS Integration Store',
        email: `pos-${suffix}@retailiq.local`,
        password: `POS-${suffix}-Password!`,
      }),
      User.create({
        name: 'Other POS Store',
        email: `pos-other-${suffix}@retailiq.local`,
        password: `Other-${suffix}-Password!`,
      }),
    ]);
    ownerId = owner._id;
    otherOwnerId = otherOwner._id;

    const product = await Product.create({
      owner: ownerId, name: 'Taxed item', sku: `POS-${suffix.slice(0, 8)}`,
      price: 100, cost: 40, stock: 10,
    });
    const checkout = {
      items: [{ productId: String(product._id), quantity: 2, discountAmount: 10, taxRate: 18 }],
      taxMode: 'exclusive',
      paymentMethod: 'cash',
      amountReceived: 220,
      billDiscount: 10,
      customerName: 'Test customer',
      customerPhone: '5550100',
    };
    await assert.rejects(createInvoice({
      owner: ownerId,
      user: owner,
      body: { ...checkout, customerName: {} },
      idempotencyKey: `checkout-${suffix}-invalid-customer`,
    }), (error) => error.code === 'VALIDATION_ERROR');
    await assert.rejects(createInvoice({
      owner: ownerId,
      user: owner,
      body: { ...checkout, amountReceived: true },
      idempotencyKey: `checkout-${suffix}-invalid-tender`,
    }), (error) => error.code === 'VALIDATION_ERROR');

    const first = await createInvoice({
      owner: ownerId, user: owner, body: checkout, idempotencyKey: `checkout-${suffix}-1`,
    });
    assert.equal(first.invoice.invoiceNumber, 'INV-000001');
    assert.equal(first.invoice.subtotal, 200);
    assert.equal(first.invoice.discountTotal, 20);
    assert.equal(first.invoice.taxAmount, 32.4);
    assert.equal(first.invoice.total, 212.4);
    assert.equal(first.invoice.amountReceived, 220);
    assert.equal(first.invoice.change, 7.6);
    assert.equal((await Product.findById(product._id).lean()).stock, 8);
    assert.equal(await Sale.countDocuments({ owner: ownerId, invoice: first.invoice._id }), 1);
    const movement = await StockMovement.findOne({ owner: ownerId, reference: String(first.invoice._id) }).lean();
    assert.deepEqual([movement.quantityDelta, movement.quantityBefore, movement.quantityAfter], [-2, 10, 8]);

    const repeated = await createInvoice({
      owner: ownerId, user: owner, body: checkout, idempotencyKey: `checkout-${suffix}-1`,
    });
    assert.equal(repeated.duplicate, true);
    assert.equal(String(repeated.invoice._id), String(first.invoice._id));
    assert.equal((await Product.findById(product._id).lean()).stock, 8);
    await assert.rejects(createInvoice({
      owner: ownerId,
      user: owner,
      body: { ...checkout, amountReceived: 221 },
      idempotencyKey: `checkout-${suffix}-1`,
    }), (error) => error.code === 'IDEMPOTENCY_KEY_REUSED');

    const foreignGet = response();
    await getInvoice({ user: otherOwner, params: { id: String(first.invoice._id) } }, foreignGet)
      .then(() => assert.fail('foreign invoice must not be visible'))
      .catch((error) => assert.equal(error.code, 'INVOICE_NOT_FOUND'));
    const foreignList = response();
    await listInvoices({ user: otherOwner, query: {} }, foreignList);
    assert.equal(foreignList.body.total, 0);
    await assert.rejects(voidInvoice({
      owner: otherOwnerId,
      invoiceId: String(first.invoice._id),
      userId: otherOwnerId,
    }), (error) => error.code === 'INVOICE_NOT_FOUND');

    const blockedDelete = response();
    await deleteProduct({ user: owner, params: { id: String(product._id) } }, blockedDelete)
      .then(() => assert.fail('a product referenced by an invoice must not be deleted'))
      .catch((error) => assert.equal(error.code, 'PRODUCT_IN_USE'));

    const voided = await voidInvoice({
      owner: ownerId,
      invoiceId: String(first.invoice._id),
      userId: ownerId,
      reason: 'Customer return',
    });
    assert.equal(voided.invoice.status, 'voided');
    assert.equal((await Product.findById(product._id).lean()).stock, 10);
    assert.equal(await Sale.countDocuments({ owner: ownerId, invoice: first.invoice._id, status: 'voided' }), 1);
    const reversal = await StockMovement.findOne({
      owner: ownerId, reference: String(first.invoice._id), type: 'sale_reversal',
    }).lean();
    assert.deepEqual([reversal.quantityDelta, reversal.quantityBefore, reversal.quantityAfter], [2, 8, 10]);
    const repeatedVoid = await voidInvoice({
      owner: ownerId, invoiceId: String(first.invoice._id), userId: ownerId,
    });
    assert.equal(repeatedVoid.duplicate, true);
    assert.equal((await Product.findById(product._id).lean()).stock, 10);
    assert.equal(await StockMovement.countDocuments({ owner: ownerId, reference: String(first.invoice._id), type: 'sale_reversal' }), 1);

    const inclusiveProduct = await Product.create({
      owner: ownerId, name: 'Inclusive GST item', sku: `INC-${suffix.slice(0, 8)}`,
      price: 112, cost: 50, stock: 5,
    });
    const inclusive = await createInvoice({
      owner: ownerId,
      user: owner,
      body: {
        items: [{ productId: String(inclusiveProduct._id), quantity: 1, taxRate: 12 }],
        taxMode: 'inclusive',
        paymentMethod: 'card',
        amountReceived: 112,
      },
      idempotencyKey: `checkout-${suffix}-2`,
    });
    assert.equal(inclusive.invoice.items[0].taxableAmount, 100);
    assert.equal(inclusive.invoice.items[0].tax, 12);
    assert.equal(inclusive.invoice.total, 112);

    const rates = [0, 5, 12, 18, 28];
    const rateProducts = await Promise.all(rates.map((rate, index) => Product.create({
      owner: ownerId,
      name: `GST ${rate} item`,
      sku: `GST-${rate}-${suffix.slice(0, 6)}-${index}`,
      price: 100,
      cost: 25,
      stock: 2,
    })));
    const withAllRates = await createInvoice({
      owner: ownerId,
      user: owner,
      body: {
        items: rateProducts.map((item, index) => ({
          productId: String(item._id), quantity: 1, taxRate: rates[index],
        })),
        taxMode: 'exclusive',
        paymentMethod: 'upi',
        amountReceived: 563,
      },
      idempotencyKey: `checkout-${suffix}-3`,
    });
    assert.equal(withAllRates.invoice.taxAmount, 63);
    assert.equal(withAllRates.invoice.total, 563);

    const scarce = await Product.create({
      owner: ownerId, name: 'One unit left', sku: `RACE-${suffix.slice(0, 8)}`,
      price: 20, cost: 10, stock: 1,
    });
    const raceBody = cashCheckout(scarce);
    const race = await Promise.allSettled([
      createInvoice({ owner: ownerId, user: owner, body: raceBody, idempotencyKey: `race-${suffix}-a` }),
      createInvoice({ owner: ownerId, user: owner, body: raceBody, idempotencyKey: `race-${suffix}-b` }),
    ]);
    assert.equal(race.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(race.filter((result) => result.status === 'rejected' && result.reason.code === 'INSUFFICIENT_STOCK').length, 1);
    assert.equal((await Product.findById(scarce._id).lean()).stock, 0);

    const sameKeyProduct = await Product.create({
      owner: ownerId, name: 'Concurrent retry item', sku: `SAME-${suffix.slice(0, 8)}`,
      price: 20, cost: 10, stock: 2,
    });
    const sameKey = `same-key-${suffix}`;
    const sameKeyResults = await Promise.all([
      createInvoice({ owner: ownerId, user: owner, body: cashCheckout(sameKeyProduct), idempotencyKey: sameKey }),
      createInvoice({ owner: ownerId, user: owner, body: cashCheckout(sameKeyProduct), idempotencyKey: sameKey }),
    ]);
    assert.equal(new Set(sameKeyResults.map((result) => String(result.invoice._id))).size, 1);
    assert.equal(await Invoice.countDocuments({ owner: ownerId, idempotencyKey: sameKey }), 1);
    assert.equal((await Product.findById(sameKeyProduct._id).lean()).stock, 1);

    const analytics = await getBillingAnalytics(ownerId, new Date(inclusive.invoice.createdAt));
    assert.equal(analytics.today.invoiceCount, 4);
    assert.equal(analytics.today.revenue, 715);
    assert.equal(analytics.paymentMethods.find((item) => item.method === 'cash').invoiceCount, 2);
    assert.ok(analytics.topProducts.some((item) => item.sku === inclusiveProduct.sku));
    assert.equal((await Invoice.findOne({ owner: ownerId, invoiceNumber: 'INV-000002' }).lean()).status, 'issued');
    const now = new Date(inclusive.invoice.createdAt);
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const sales = await salesByDay(ownerId, todayStart, new Date(todayStart.getTime() + 86400000 - 1));
    assert.equal([...sales.values()].reduce((sum, item) => sum + item.revenue, 0), 715);

    const filteredList = response();
    await listInvoices({
      user: owner,
      query: {
        status: 'issued',
        q: 'INV-000002',
        from: todayStart.toISOString().slice(0, 10),
        to: todayStart.toISOString().slice(0, 10),
      },
    }, filteredList);
    assert.equal(filteredList.body.total, 1);
  } finally {
    const owners = [ownerId, otherOwnerId].filter(Boolean);
    if (owners.length) {
      await Promise.all([
        Invoice.deleteMany({ owner: { $in: owners } }),
        InvoiceSequence.deleteMany({ owner: { $in: owners } }),
        Sale.deleteMany({ owner: { $in: owners } }),
        StockMovement.deleteMany({ owner: { $in: owners } }),
        Product.deleteMany({ owner: { $in: owners } }),
        User.deleteMany({ _id: { $in: owners } }),
      ]);
    }
    await mongoose.disconnect();
  }
});
