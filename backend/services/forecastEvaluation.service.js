import { round } from '../utils/helpers.js';

export function buildForecastEvaluation(forecasts, actuals, asOfDay) {
  const latestByDate = new Map();
  for (const run of forecasts) {
    if (!run.product) continue;
    const productId = String(run.product._id);
    for (const prediction of run.predictions) {
      if (prediction.date > asOfDay) continue;
      const key = `${productId}:${prediction.date}`;
      if (!latestByDate.has(key)) latestByDate.set(key, {
        productId, name: run.product.name, sku: run.product.sku,
        date: prediction.date, predicted: prediction.quantity,
        actual: actuals.get(productId)?.get(prediction.date) ?? 0,
      });
    }
  }

  const byProduct = new Map();
  for (const point of latestByDate.values()) {
    if (!byProduct.has(point.productId)) byProduct.set(point.productId, []);
    byProduct.get(point.productId).push(point);
  }
  return [...byProduct.values()].map((points) => {
    points.sort((a, b) => a.date.localeCompare(b.date));
    const absoluteErrors = points.map((point) => Math.abs(point.predicted - point.actual));
    const totalAbsoluteError = absoluteErrors.reduce((total, error) => total + error, 0);
    const totalActual = points.reduce((total, point) => total + point.actual, 0);
    return {
      productId: points[0].productId, name: points[0].name, sku: points[0].sku,
      evaluatedDays: points.length,
      mae: round(totalAbsoluteError / points.length, 2),
      wape: totalActual > 0 ? round(totalAbsoluteError / totalActual, 4) : null,
      points: points.slice(-30).map((point) => ({
        ...point, absoluteError: round(Math.abs(point.predicted - point.actual), 2),
      })),
    };
  }).sort((a, b) => b.evaluatedDays - a.evaluatedDays || a.name.localeCompare(b.name));
}
