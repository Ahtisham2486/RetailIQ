import { Invoice } from '../models/Invoice.js';

const PAYMENT_METHODS = ['cash', 'upi', 'card', 'other'];

function utcDayStart(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function formatDay(date) {
  return date.toISOString().slice(0, 10);
}

function formatMonth(date) {
  return date.toISOString().slice(0, 7);
}

export async function getBillingAnalytics(owner, now = new Date()) {
  const today = utcDayStart(now);
  const tomorrow = new Date(today.getTime() + 86400000);
  const thirtyDaysAgo = new Date(today.getTime() - 29 * 86400000);
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
  const issuedToday = { owner, status: 'issued', createdAt: { $gte: today, $lt: tomorrow } };

  const [todayRows, paymentRows, dailyRows, monthlyRows, productRows] = await Promise.all([
    Invoice.aggregate([
      { $match: issuedToday },
      { $group: { _id: null, revenue: { $sum: '$total' }, invoiceCount: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: issuedToday },
      { $group: { _id: '$paymentMethod', revenue: { $sum: '$total' }, invoiceCount: { $sum: 1 } } },
    ]),
    Invoice.aggregate([
      { $match: { owner, status: 'issued', createdAt: { $gte: thirtyDaysAgo, $lt: tomorrow } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          revenue: { $sum: '$total' },
          invoiceCount: { $sum: 1 },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: { owner, status: 'issued', createdAt: { $gte: monthStart, $lt: tomorrow } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } },
          revenue: { $sum: '$total' },
          invoiceCount: { $sum: 1 },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: { owner, status: 'issued', createdAt: { $gte: thirtyDaysAgo, $lt: tomorrow } } },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.product',
          name: { $first: '$items.name' },
          sku: { $first: '$items.sku' },
          units: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.total' },
        },
      },
      { $sort: { revenue: -1, units: -1 } },
      { $limit: 5 },
    ]),
  ]);

  const todayTotals = todayRows[0] ?? { revenue: 0, invoiceCount: 0 };
  const payments = new Map(paymentRows.map((row) => [row._id, row]));
  const daily = new Map(dailyRows.map((row) => [row._id, row]));
  const monthly = new Map(monthlyRows.map((row) => [row._id, row]));
  const dailyTrend = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(thirtyDaysAgo.getTime() + index * 86400000);
    const key = formatDay(date);
    const row = daily.get(key);
    return { date: key, revenue: row?.revenue ?? 0, invoiceCount: row?.invoiceCount ?? 0 };
  });
  const monthlyTrend = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + index, 1));
    const key = formatMonth(date);
    const row = monthly.get(key);
    return { month: key, revenue: row?.revenue ?? 0, invoiceCount: row?.invoiceCount ?? 0 };
  });

  return {
    today: {
      revenue: todayTotals.revenue,
      invoiceCount: todayTotals.invoiceCount,
      averageBillValue: todayTotals.invoiceCount ? todayTotals.revenue / todayTotals.invoiceCount : 0,
    },
    paymentMethods: PAYMENT_METHODS.map((method) => {
      const row = payments.get(method);
      return { method, revenue: row?.revenue ?? 0, invoiceCount: row?.invoiceCount ?? 0 };
    }),
    topProducts: productRows.map(({ _id, ...product }) => ({ productId: _id, ...product })),
    dailyTrend,
    monthlyTrend,
  };
}
