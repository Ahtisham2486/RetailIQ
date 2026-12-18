import mongoose from 'mongoose';
import { Product } from '../models/Product.js';
import { Forecast } from '../models/Forecast.js';
import { AppError } from '../utils/AppError.js';
import { getAsOf, dailyByProduct } from './analytics.service.js';
import { addDays, toDay } from '../utils/helpers.js';

const MODELS = new Set(['naive', 'moving_avg_7', 'seasonal_naive', 'ridge']);

export function fallbackResults(items, horizonDays, asOfDay) {
  return items.map((item) => {
    const byDate = new Map(item.history.map((point) => [point.date, point.qty]));
    const lastObserved = item.history.reduce((last, point) => point.date > last ? point.date : last, item.history[0].date);
    const start = new Date(`${item.history.reduce((first, point) => point.date < first ? point.date : first, item.history[0].date)}T00:00:00Z`);
    const end = new Date(`${asOfDay > lastObserved ? asOfDay : lastObserved}T00:00:00Z`);
    const values = [];
    for (let date = start; date <= end; date = addDays(date, 1)) values.push(byDate.get(toDay(date)) ?? 0);
    const recent = values.slice(-7);
    const average = recent.reduce((sum, value) => sum + value, 0) / Math.max(1, recent.length);
    return {
      id: item.id,
      chosen_model: 'moving_avg_7_fallback',
      ml_beats_baseline: null,
      metrics: {},
      warnings: ['The forecasting service is unavailable. Showing a 7-day average based on recorded sales; this is not an ML forecast.'],
      train_days: null,
      test_days: null,
      forecast: Array.from({ length: horizonDays }, (_, index) => ({
        date: toDay(addDays(end, index + 1)),
        qty: Math.round(average * 10) / 10,
      })),
    };
  });
}

export function validateForecastResponse(result, items, horizonDays, asOfDay) {
  if (!result || result.as_of !== asOfDay || !Array.isArray(result.results) || result.results.length !== items.length) {
    throw new AppError('Forecast service returned an incomplete response.', 502, 'INVALID_ML_RESPONSE');
  }
  const expectedIds = new Set(items.map((item) => item.id));
  const seenIds = new Set();
  for (const row of result.results) {
    if (!expectedIds.has(row?.id) || seenIds.has(row.id) || !MODELS.has(row.chosen_model) || !Array.isArray(row.forecast) || row.forecast.length !== horizonDays) {
      throw new AppError('Forecast service returned invalid product or prediction data.', 502, 'INVALID_ML_RESPONSE');
    }
    seenIds.add(row.id);
    for (const [index, prediction] of row.forecast.entries()) {
      const expectedDate = toDay(addDays(new Date(`${asOfDay}T00:00:00Z`), index + 1));
      if (prediction.date !== expectedDate || !Number.isFinite(prediction.qty) || prediction.qty < 0) {
        throw new AppError('Forecast service returned an invalid date or demand value.', 502, 'INVALID_ML_RESPONSE');
      }
    }
  }
  return result;
}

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
      if (res.status >= 500) throw new AppError('Forecast service is temporarily unavailable.', 503, 'ML_SERVICE_UNAVAILABLE');
      throw new AppError(`Forecast service rejected the request (${res.status}).`, 502, 'ML_SERVICE_ERROR');
    }
    try { return await res.json(); }
    catch { throw new AppError('Forecast service returned invalid JSON.', 502, 'INVALID_ML_RESPONSE'); }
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
    .map((p) => ({
      id: String(p._id),
      name: p.name,
      history: [...daily.get(String(p._id))].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, qty]) => ({ date, qty })),
    }));
  if (items.length === 0) throw new AppError('Import some sales data first', 400, 'NO_SALES_DATA');

  const asOfDay = toDay(asOf);
  const resultGroups = [];
  for (let offset = 0; offset < items.length; offset += 50) {
    const batch = items.slice(offset, offset + 50);
    try {
      const result = await requestForecast({ horizon: horizonDays, as_of: asOfDay, products: batch });
      resultGroups.push(validateForecastResponse(result, batch, horizonDays, asOfDay).results);
    } catch (error) {
      if (error?.code !== 'ML_SERVICE_UNAVAILABLE') throw error;
      resultGroups.push(fallbackResults(batch, horizonDays, asOfDay));
    }
  }
  const results = resultGroups.flat();

  const docs = results.map((r) => ({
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
