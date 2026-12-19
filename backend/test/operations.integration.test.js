import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { createPurchaseOrder, createSupplier, placePurchaseOrder, receivePurchaseOrder, adjustStock } from '../controllers/supplier.controller.js';
import { Product } from '../models/Product.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { StockMovement } from '../models/StockMovement.js';
import { Supplier } from '../models/Supplier.js';
import { User } from '../models/User.js';
import { getProducts } from '../controllers/product.controller.js';
import { testDatabaseUri } from '../testDatabase.js';

const response = () => ({
  statusCode: 200,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

test('purchase order receipts and stock adjustments update stock and the movement ledger', {
  skip: !testDatabaseUri,
}, async () => {
  const suffix = randomUUID();
  await mongoose.connect(testDatabaseUri);
  let ownerId;
  try {
    await Product.init();
    const owner = await User.create({
      name: 'Operations Integration Test',
      email: `operations-${suffix}@retailiq.local`,
      password: `Integration-${suffix}-Pass!`,
    });
    ownerId = owner._id;
    const product = await Product.create({
      owner: ownerId,
      name: 'Integration Test Product',
      sku: `OPS-${suffix.slice(0, 8)}`,
      barcode: `000000${suffix.slice(0, 7)}`,
      price: 12,
      cost: 4,
      stock: 10,
      minStock: 12,
      leadTimeDays: 5,
    });
    await assert.rejects(Product.create({
      owner: ownerId,
      name: 'Duplicate Barcode Product',
      sku: `DUPE-${suffix.slice(0, 8)}`,
      barcode: product.barcode,
      price: 1,
    }), (error) => error.code === 11000);
    const barcodeSearchResponse = response();
    await getProducts({
      user: owner,
      query: { q: product.barcode, stockStatus: 'low' },
    }, barcodeSearchResponse);
    assert.equal(barcodeSearchResponse.body.data.length, 1);
    assert.equal(String(barcodeSearchResponse.body.data[0]._id), String(product._id));

    const supplierResponse = response();
    await createSupplier({ user: owner, body: { name: `Integration Supplier ${suffix}` } }, supplierResponse);
    const supplier = supplierResponse.body.data;
    const orderResponse = response();
    await createPurchaseOrder({
      user: owner,
      body: {
        supplierId: String(supplier._id),
        orderNumber: `PO-${suffix}`,
        lines: [{ productId: String(product._id), quantity: 5, unitCost: 5 }],
      },
    }, orderResponse);
    const order = orderResponse.body.data;
    const orderId = String(order._id);
    const lineId = String(order.lines[0]._id);

    const placedResponse = response();
    await placePurchaseOrder({ user: owner, params: { id: orderId } }, placedResponse);
    assert.equal(placedResponse.body.data.status, 'ordered');

    await assert.rejects(receivePurchaseOrder({
      user: owner,
      params: { id: orderId },
      body: { receipts: [{ lineId, quantity: 6 }] },
    }, response()), /outstanding order quantities/);

    const partialResponse = response();
    await receivePurchaseOrder({
      user: owner,
      params: { id: orderId },
      body: { receipts: [{ lineId, quantity: 2 }] },
    }, partialResponse);
    assert.equal(partialResponse.body.data.status, 'partially_received');

    const finalResponse = response();
    await receivePurchaseOrder({
      user: owner,
      params: { id: orderId },
      body: { receipts: [{ lineId, quantity: 3 }] },
    }, finalResponse);
    assert.equal(finalResponse.body.data.status, 'received');

    const adjustmentResponse = response();
    await adjustStock({
      user: owner,
      body: { productId: String(product._id), quantityDelta: -1, reason: 'damaged', notes: 'Test adjustment' },
    }, adjustmentResponse);

    const updatedProduct = await Product.findById(product._id).lean();
    assert.equal(updatedProduct.stock, 14);
    assert.equal(updatedProduct.cost, 5);
    const movements = await StockMovement.find({ owner: ownerId, product: product._id }).sort({ createdAt: 1 }).lean();
    assert.equal(movements.length, 3);
    assert.equal(movements.filter((movement) => movement.type === 'receipt').length, 2);
    assert.equal(movements.filter((movement) => movement.type === 'adjustment').length, 1);
    assert.deepEqual(
      movements.map((movement) => [movement.quantityBefore, movement.quantityAfter]).sort((a, b) => a[0] - b[0]),
      [[10, 12], [12, 15], [15, 14]],
    );
  } finally {
    if (ownerId) {
      await Promise.all([
        PurchaseOrder.deleteMany({ owner: ownerId }),
        StockMovement.deleteMany({ owner: ownerId }),
        Supplier.deleteMany({ owner: ownerId }),
        Product.deleteMany({ owner: ownerId }),
        User.deleteOne({ _id: ownerId }),
      ]);
    }
    await mongoose.disconnect();
  }
});
