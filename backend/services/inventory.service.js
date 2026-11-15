import { Product } from '../models/Product.js';
import { Forecast } from '../models/Forecast.js';
import { getAsOf, dailyByProduct } from './analytics.service.js';
import { toDay, addDays, mean, sum, std, round } from '../utils/helpers.js';

// ---------- Pure functions (no database): easy to test and explain ----------

// dailyQty = Map('YYYY-MM-DD' -> units sold that day)
export function computeMetrics(product, dailyQty, asOf) {
  const day = (offset) => dailyQty.get(toDay(addDays(asOf, -offset))) ?? 0;
  const last30 = Array.from({ length: 30 }, (_, i) => day(i));
  const prev30 = Array.from({ length: 30 }, (_, i) => day(i + 30));
  const sold30 = sum(last30);
  const soldPrev30 = sum(prev30);
  const sold90 = sum(Array.from({ length: 90 }, (_, i) => day(i)));
  const avgDaily = sold30 / 30;
  const daysLeft = avgDaily > 0 ? product.stock / avgDaily : null;

  // Stock-out risk: compare days of stock left with the supplier lead time.
  let risk;
  if (avgDaily === 0) risk = 'None'; // no recent demand, so nothing to run out of
  else if (product.stock === 0 || daysLeft <= product.leadTimeDays) risk = 'High';
  else if (daysLeft <= 1.5 * product.leadTimeDays) risk = 'Medium';
  else risk = 'Low';

  // Movement status.
  let status = 'ok';
  if (product.stock > 0 && sold90 === 0) status = 'dead';
  else if (product.stock > 0 && (sold30 < 0.1 * product.stock || (soldPrev30 > 0 && sold30 < 0.5 * soldPrev30))) status = 'slow';

  let daysSinceLastSale = null;
  for (let i = 0; i < 90; i += 1) if (day(i) > 0) { daysSinceLastSale = i; break; }

  return {
    sold30, soldPrev30, sold90,
    avgDaily: round(avgDaily, 2),
    stdDaily: round(std(last30), 2),
    daysLeft: daysLeft === null ? null : round(daysLeft, 1),
    risk, status, daysSinceLastSale,
    inventoryValue: round(product.stock * (product.cost ?? 0), 2),
  };
}

// Reorder formula (decision support, never an automatic purchase).
export function reorderSuggestion({ stock, leadTimeDays, minStock = 0, demandPerDay, stdDaily = 0,
  reviewDays = 7, z = 1.65, demandSource = '' }) {
  const L = Math.max(1, leadTimeDays);
  const safetyStock = z * stdDaily * Math.sqrt(L);
  const reorderPoint = demandPerDay * L + safetyStock;
  const target = demandPerDay * (L + reviewDays) + safetyStock;
  let qty = Math.max(0, target - stock);
  if (stock + qty < minStock) qty = minStock - stock;
  return {
    safetyStock: round(safetyStock), reorderPoint: round(reorderPoint),
    suggestedQty: Math.ceil(qty), belowReorderPoint: stock <= reorderPoint,
    assumptions: { z, reviewDays, leadTimeDays: L, demandPerDay: round(demandPerDay, 2), demandSource },
  };
}

// ---------- Database part ----------

async function latestForecasts(owner) {
  const docs = await Forecast.find({ owner }).sort({ createdAt: -1 }).lean();
  const map = new Map();
  for (const d of docs) if (!map.has(String(d.product))) map.set(String(d.product), d);
  return map;
}

export async function getInventory(owner) {
  const [products, asOf] = await Promise.all([Product.find({ owner }).lean(), getAsOf(owner)]);
  const [daily, forecasts] = await Promise.all([
    dailyByProduct(owner, addDays(asOf, -89), asOf),
    latestForecasts(owner),
  ]);
  const items = products.map((p) => {
    const metrics = computeMetrics(p, daily.get(String(p._id)) ?? new Map(), asOf);
    const fc = forecasts.get(String(p._id));
    const forecastDaily = fc ? mean(fc.predictions.map((x) => x.quantity)) : null;
    const reorder = reorderSuggestion({
      stock: p.stock, leadTimeDays: p.leadTimeDays, minStock: p.minStock,
      demandPerDay: forecastDaily ?? metrics.avgDaily, stdDaily: metrics.stdDaily,
      demandSource: fc ? 'ML forecast' : 'last 30 days average',
    });
    return { product: p, metrics, reorder, forecastDaily: forecastDaily === null ? null : round(forecastDaily, 2) };
  });
  return { asOf, items };
}
