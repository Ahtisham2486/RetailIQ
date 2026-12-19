import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { Forecast } from '../models/Forecast.js';
import { StockImport } from '../models/StockImport.js';
import { StockMovement } from '../models/StockMovement.js';
import { User } from '../models/User.js';
import { previewStockCsv, importStockCsv } from '../controllers/supplier.controller.js';
import { deleteProduct, importProductsCsv } from '../controllers/product.controller.js';
import { recordSale } from '../controllers/sale.controller.js';
import { generateForecasts } from '../services/forecast.service.js';
import { testDatabaseUri } from '../testDatabase.js';

const response = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

test('supplier CSV to catalog, sale stock deduction, transaction details, and owner isolation', { skip: !testDatabaseUri }, async () => {
  const suffix = randomUUID(); let ownerId, otherOwnerId;
  await mongoose.connect(testDatabaseUri);
  try {
    await Promise.all([Product.init(), Sale.init(), StockImport.init()]);
    const [owner, other] = await Promise.all([
      User.create({ name: 'Commerce Integration', email: `commerce-${suffix}@retailiq.local`, password: `Commerce-${suffix}-Pass!` }),
      User.create({ name: 'Other Store', email: `other-${suffix}@retailiq.local`, password: `Other-${suffix}-Pass!` }),
    ]);
    ownerId = owner._id; otherOwnerId = other._id;
    const catalogCsv = 'name,sku,barcode,price,category,cost,stock,min_stock,lead_time_days\nCatalog Tea,CATALOG-1,CAT-001,10,Beverages,3,6,2,4';
    const catalogCreate = response();
    await importProductsCsv({ user: owner, body: { csv: catalogCsv } }, catalogCreate);
    assert.deepEqual(
      [catalogCreate.body.data.created, catalogCreate.body.data.updated, catalogCreate.body.data.imported],
      [1, 0, 1],
    );
    const catalogUpdate = response();
    await importProductsCsv({
      user: owner,
      body: { csv: 'name,sku,price,stock\nUpdated Catalog Tea,CATALOG-1,12,99' },
    }, catalogUpdate);
    assert.deepEqual(
      [catalogUpdate.body.data.created, catalogUpdate.body.data.updated, catalogUpdate.body.data.imported],
      [0, 1, 1],
    );
    const catalogProduct = await Product.findOne({ owner: ownerId, sku: 'CATALOG-1' }).lean();
    assert.deepEqual(
      [catalogProduct.name, catalogProduct.price, catalogProduct.stock, catalogProduct.barcode, catalogProduct.cost],
      ['Updated Catalog Tea', 12, 6, 'CAT-001', 3],
    );
    assert.equal(await StockMovement.countDocuments({ owner: ownerId, product: catalogProduct._id }), 1);

    const firstCsv = 'product_name,sku,barcode,category,purchase_price,selling_price,quantity,reorder_level,supplier,date\nTea 250g,TEA-250,890000000001,Tea,5,12,12,4,Local Foods,2026-12-01';
    const preview = response();
    await previewStockCsv({ user: owner, body: { csv: firstCsv, fileName: 'supplier.csv' } }, preview);
    assert.equal(preview.body.data.sample[0].action, 'create');
    const imported = response();
    await importStockCsv({ user: owner, body: { csv: firstCsv, fileName: 'supplier.csv' } }, imported);
    assert.equal(imported.body.data.imported, 1);
    await assert.rejects(importStockCsv({ user: owner, body: { csv: firstCsv } }, response()), /already imported/);

    const updateCsv = 'product_name,sku,barcode,category,purchase_price,selling_price,quantity,reorder_level,supplier,date\nTea 250g,TEA-250,890000000001,Tea,6,14,5,4,Local Foods,2026-12-02';
    const updatePreview = response();
    await previewStockCsv({ user: owner, body: { csv: updateCsv } }, updatePreview);
    assert.equal(updatePreview.body.data.sample[0].action, 'update');
    await importStockCsv({ user: owner, body: { csv: updateCsv } }, response());

    const product = await Product.findOne({ owner: ownerId, sku: 'TEA-250' }).lean();
    assert.equal(product.stock, 17);
    assert.equal(product.price, 14);
    assert.equal(product.cost, 6);
    assert.equal(await Product.countDocuments({ owner: otherOwnerId }), 0);

    const saleResponse = response();
    await recordSale({ user: owner, body: { items: [{ productId: String(product._id), quantity: 3 }], discount: 3, tax: 2, paymentMethod: 'upi' } }, saleResponse);
    assert.equal(saleResponse.statusCode, 201);
    assert.equal(saleResponse.body.data.total, 41);
    const afterSale = await Product.findById(product._id).lean();
    assert.equal(afterSale.stock, 14);
    const sale = await Sale.findOne({ owner: ownerId, product: product._id }).lean();
    assert.equal(sale.quantity, 3);
    assert.equal(sale.paymentMethod, 'upi');
    assert.equal(sale.costPrice, 6);
    assert.equal(sale.profit, 21);
    assert.equal(await generateForecasts(ownerId, 7), 1);
    const forecast = await Forecast.findOne({ owner: ownerId, product: product._id }).sort({ createdAt: -1 }).lean();
    assert.ok(['naive', 'moving_avg_7', 'seasonal_naive', 'ridge', 'moving_avg_7_fallback'].includes(forecast.chosenModel));
    assert.equal(forecast.predictions.length, 7);
    assert.equal(forecast.horizonDays, 7);
    assert.ok(forecast.predictions.every((point, index) => Number.isFinite(point.quantity) && point.quantity >= 0 && point.date > (index ? forecast.predictions[index - 1].date : '')));
    const movements = await StockMovement.find({ owner: ownerId, product: product._id }).lean();
    assert.deepEqual(movements.map((movement) => movement.quantityDelta).sort((a, b) => a - b), [-3, 5, 12]);
    assert.deepEqual(movements.map((movement) => [movement.quantityBefore, movement.quantityAfter]).sort((a, b) => a[0] - b[0]), [[0, 12], [12, 17], [17, 14]]);
    await assert.rejects(recordSale({ user: owner, body: { items: [{ productId: String(product._id), quantity: 15 }] } }, response()), /Insufficient stock/);
    assert.equal((await Product.findById(product._id).lean()).stock, 14);
    assert.equal(await Sale.countDocuments({ owner: ownerId }), 1);

    const foreignSale = await Sale.create({
      owner: otherOwnerId,
      product: product._id,
      sku: product.sku,
      date: new Date(),
      quantity: 1,
      unitPrice: 1,
      revenue: 1,
    });
    const foreignForecast = await Forecast.create({
      owner: otherOwnerId,
      product: product._id,
      predictions: [],
    });
    await deleteProduct({ user: owner, params: { id: String(product._id) } }, response());
    assert.ok(await Sale.exists({ _id: foreignSale._id }));
    assert.ok(await Forecast.exists({ _id: foreignForecast._id }));
  } finally {
    if (ownerId || otherOwnerId) {
      const owners = [ownerId, otherOwnerId].filter(Boolean);
      await Promise.all([
        StockImport.deleteMany({ owner: { $in: owners } }), StockMovement.deleteMany({ owner: { $in: owners } }),
        Sale.deleteMany({ owner: { $in: owners } }), Forecast.deleteMany({ owner: { $in: owners } }), Product.deleteMany({ owner: { $in: owners } }),
        User.deleteMany({ _id: { $in: owners } }),
      ]);
    }
    await mongoose.disconnect();
  }
});
