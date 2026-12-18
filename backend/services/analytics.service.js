import mongoose from 'mongoose';
import { Sale } from '../models/Sale.js';
import { toDay } from '../utils/helpers.js';

// All analysis is "as of" the latest sale date, so old datasets (e.g. public data) still work.
export async function getAsOf(owner) {
  const last = await Sale.findOne({ owner, status: { $ne: 'voided' } }).sort({ date: -1 }).select('date').lean();
  return last ? last.date : new Date(`${toDay(new Date())}T00:00:00Z`);
}

const dayExpr = { $dateToString: { format: '%Y-%m-%d', date: '$date' } };

// Map('YYYY-MM-DD' -> {revenue, units})
export async function salesByDay(owner, from, to) {
  const rows = await Sale.aggregate([
    { $match: { owner, status: { $ne: 'voided' }, date: { $gte: from, $lte: to } } },
    { $group: { _id: dayExpr, revenue: { $sum: '$revenue' }, units: { $sum: '$quantity' } } },
  ]);
  return new Map(rows.map((r) => [r._id, { revenue: r.revenue, units: r.units }]));
}

// [{productId, revenue, units, records}]
export async function salesByProduct(owner, from, to) {
  const rows = await Sale.aggregate([
    { $match: { owner, status: { $ne: 'voided' }, date: { $gte: from, $lte: to } } },
    { $group: { _id: '$product', revenue: { $sum: '$revenue' }, units: { $sum: '$quantity' }, records: { $sum: 1 } } },
  ]);
  return rows.map((r) => ({ productId: String(r._id), revenue: r.revenue, units: r.units, records: r.records }));
}

// Map(productId -> Map('YYYY-MM-DD' -> units))
export async function dailyByProduct(owner, from, to, productId = null) {
  const match = { owner, status: { $ne: 'voided' }, date: { $gte: from, $lte: to } };
  if (productId) match.product = new mongoose.Types.ObjectId(productId);
  const rows = await Sale.aggregate([
    { $match: match },
    { $group: { _id: { p: '$product', d: dayExpr }, units: { $sum: '$quantity' } } },
  ]);
  const out = new Map();
  for (const r of rows) {
    const id = String(r._id.p);
    if (!out.has(id)) out.set(id, new Map());
    out.get(id).set(r._id.d, r.units);
  }
  return out;
}
