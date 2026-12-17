import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Forecast } from '../models/Forecast.js';
import { AppError } from '../utils/AppError.js';
import { getAsOf, dailyByProduct } from './analytics.service.js';
import { addDays, toDay } from '../utils/helpers.js';

// Talks to the Python ML service. Node never trains models itself.
export async function requestForecast(payload) {
  const url = process.env.ML_SERVICE_URL || 'http://localhost:8000';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch(`${url}/forecast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-key': process.env.INTERNAL_API_KEY ?? '' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      const safeDetail = detail.slice(0, 240).replace(/\s+/g, ' ').trim();
      throw new AppError(
        `Forecast service returned ${res.status}${safeDetail ? `: ${safeDetail}` : ''}`,
        502,
        'ML_SERVICE_ERROR'
      );
    }
    return await res.json();
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('Forecast service is not reachable. Confirm the ML service is running and its internal key matches.', 503, 'ML_SERVICE_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

export async function generateForecasts(owner, horizonDays) {
  const [products, asOf] = await Promise.all([Product.find({ owner }).lean(), getAsOf(owner)]);
  const daily = await dailyByProduct(owner, addDays(asOf, -179), asOf);

  const items = products
    .filter((p) => daily.has(String(p._id)))
    .slice(0, 50)
    .map((p) => ({
      id: String(p._id),
      name: p.name,
      history: [...daily.get(String(p._id))].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, qty]) => ({ date, qty })),
    }));
  if (items.length === 0) throw new AppError('Import some sales data first', 400, 'NO_SALES_DATA');

  const result = await requestForecast({ horizon: horizonDays, as_of: toDay(asOf), products: items });

  const docs = result.results.map((r) => ({
    owner, product: r.id, chosenModel: r.chosen_model, mlBeatsBaseline: r.ml_beats_baseline,
    metrics: r.metrics, warnings: r.warnings, trainDays: r.train_days, testDays: r.test_days,
    horizonDays, asOf, predictions: r.forecast.map((f) => ({ date: f.date, quantity: f.qty })),
  }));
  await Forecast.insertMany(docs);
  const oldRuns = await Forecast.aggregate([
    { $match: { owner, product: { $in: docs.map((d) => new mongoose.Types.ObjectId(d.product)) } } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: { _id: '$product', ids: { $push: '$_id' } } },
    { $project: { ids: 1 } },
  ]);
  const staleIds = oldRuns.flatMap((run) => run.ids.slice(12));
  if (staleIds.length) await Forecast.deleteMany({ owner, _id: { $in: staleIds } });
  return docs.length;
}
