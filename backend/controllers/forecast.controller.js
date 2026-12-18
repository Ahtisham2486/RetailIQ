import { Product } from '../models/Product.js';
import { Forecast } from '../models/Forecast.js';
import { AppError } from '../utils/AppError.js';
import { generateForecasts } from '../services/forecast.service.js';
import { buildForecastEvaluation } from '../services/forecastEvaluation.service.js';
import { getAsOf, dailyByProduct } from '../services/analytics.service.js';
import { addDays, toDay, mean, round } from '../utils/helpers.js';

export const generate = async (req, res) => {
  const horizonDays = Math.min(30, Math.max(1, parseInt(req.body?.horizonDays, 10) || 7));
  const generated = await generateForecasts(req.user._id, horizonDays);
  res.status(201).json({ success: true, data: { generated, horizonDays } });
};

export const list = async (req, res) => {
  const docs = await Forecast.find({ owner: req.user._id }).populate('product', 'name sku')
    .sort({ createdAt: -1, _id: -1 }).lean();
  const latestByProduct = new Map();
  for (const doc of docs) {
    if (doc.product && !latestByProduct.has(String(doc.product._id))) {
      latestByProduct.set(String(doc.product._id), doc);
    }
  }
  const rows = [...latestByProduct.values()].map((d) => {
    const m = d.metrics ?? {};
    const baselineWapes = ['naive', 'moving_avg_7', 'seasonal_naive'].map((k) => m[k]?.wape).filter((x) => x != null);
    return {
      productId: d.product._id, name: d.product.name, sku: d.product.sku,
      chosenModel: d.chosenModel, mlBeatsBaseline: d.mlBeatsBaseline, warnings: d.warnings,
      ridgeWape: m.ridge?.wape ?? null, bestBaselineWape: baselineWapes.length ? Math.min(...baselineWapes) : null,
      chosenWape: m[d.chosenModel]?.wape ?? null,
      historyDays: d.trainDays === null || d.trainDays === undefined ? null : d.trainDays + (d.testDays ?? 0),
      forecastStart: d.predictions[0]?.date ?? null,
      forecastEnd: d.predictions.at(-1)?.date ?? null,
      avgDaily: round(mean(d.predictions.map((p) => p.quantity)), 1), horizonDays: d.horizonDays, createdAt: d.createdAt,
    };
  });
  res.json({ success: true, data: rows });
};

export const getOne = async (req, res) => {
  const owner = req.user._id;
  const product = await Product.findOne({ _id: req.params.productId, owner }).lean(); // ownership check
  if (!product) throw new AppError('Product not found', 404, 'PRODUCT_NOT_FOUND');
  const forecast = await Forecast.findOne({ owner, product: product._id })
    .sort({ createdAt: -1, _id: -1 }).lean();
  if (!forecast) throw new AppError('No forecast yet for this product', 404, 'FORECAST_NOT_FOUND');

  const asOf = await getAsOf(owner);
  const daily = (await dailyByProduct(owner, addDays(asOf, -59), asOf, String(product._id))).get(String(product._id)) ?? new Map();
  const history = Array.from({ length: 60 }, (_, i) => {
    const date = toDay(addDays(asOf, -59 + i));
    return { date, qty: daily.get(date) ?? 0 };
  });
  res.json({ success: true, data: { product: { id: product._id, name: product.name, sku: product.sku }, forecast, history } });
};

export const evaluation = async (req, res) => {
  const owner = req.user._id;
  const asOf = await getAsOf(owner);
  const asOfDay = toDay(asOf);
  const forecasts = await Forecast.find({ owner })
    .populate('product', 'name sku')
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  const earliestDay = forecasts.reduce((earliest, run) => {
    const firstDate = run.predictions.find((prediction) => prediction.date <= asOfDay)?.date;
    return firstDate && (!earliest || firstDate < earliest) ? firstDate : earliest;
  }, null);
  if (!earliestDay) {
    res.json({ success: true, data: { asOf: asOfDay, products: [] } });
    return;
  }

  const actuals = await dailyByProduct(owner, new Date(`${earliestDay}T00:00:00Z`), asOf);
  const products = buildForecastEvaluation(forecasts, actuals, asOfDay);
  res.json({ success: true, data: { asOf: asOfDay, products } });
};
