import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { SalesImport } from '../models/SalesImport.js';
import { Forecast } from '../models/Forecast.js';
import { parseSalesCsv } from '../services/csv.service.js';
import { asString, toDay, getPaging } from '../utils/helpers.js';
import { AppError } from '../utils/AppError.js';

const skuMap = async (owner) => {
  const products = await Product.find({ owner }).select('sku').lean();
  return new Map(products.map((p) => [p.sku, p._id]));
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

  const docs = valid.map((v) => ({ owner, product: skus.get(v.sku), importId, ...v }));
  try {
    for (let i = 0; i < docs.length; i += 1000) await Sale.insertMany(docs.slice(i, i + 1000)); // batches
    await SalesImport.create({
      owner, importId, fingerprint, fileName: asString(req.body?.fileName).slice(0, 200),
      imported: docs.length, rejected: invalid.length, rowIssues: invalid.slice(0, 500),
    });
  } catch (error) {
    await Sale.deleteMany({ owner, importId });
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
  const [data, total] = await Promise.all([
    Sale.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    Sale.countDocuments(filter),
  ]);
  res.json({ success: true, data, page, limit, total });
};
