import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SalesImport } from '../models/SalesImport.js';
import { StockMovement } from '../models/StockMovement.js';
import { getAsOf, salesByDay, salesByProduct } from '../services/analytics.service.js';
import { getInventory } from '../services/inventory.service.js';
import { getBillingAnalytics } from '../services/billingAnalytics.service.js';
import { addDays, toDay, round, sum } from '../utils/helpers.js';

export const getDashboard = async (req, res) => {
  const owner = req.user._id;
  const asOf = await getAsOf(owner);
  const from = addDays(asOf, -29);
  const previousFrom = addDays(asOf, -59);

  const today = new Date(`${toDay(new Date())}T00:00:00Z`);
  const overdueFilter = { owner, status: { $in: ['ordered', 'partially_received'] }, expectedAt: { $lt: today } };
  const importIssueFilter = { owner, status: 'imported', rejected: { $gt: 0 } };
  const [byDay, byProduct, previousByProduct, inventory, productCount, overdueOrders, overdueOrderCount, recentMovements, importIssues, importIssueCount, periodSales, billing] = await Promise.all([
    salesByDay(owner, previousFrom, asOf), salesByProduct(owner, from, asOf),
    salesByProduct(owner, previousFrom, addDays(from, -1)), getInventory(owner), Product.countDocuments({ owner }),
    PurchaseOrder.find(overdueFilter)
      .sort({ expectedAt: 1 }).limit(5).select('orderNumber status expectedAt').lean(),
    PurchaseOrder.countDocuments(overdueFilter),
    StockMovement.find({ owner }).sort({ createdAt: -1 }).limit(5)
      .populate('product', 'name').select('sku type quantityDelta quantityAfter reason createdAt product').lean(),
    SalesImport.find(importIssueFilter).sort({ createdAt: -1 }).limit(5)
      .select('importId fileName rejected createdAt').lean(),
    SalesImport.countDocuments(importIssueFilter),
    Sale.find({ owner, status: { $ne: 'voided' }, date: { $gte: from, $lte: asOf } }).select('product quantity revenue profit costPrice').lean(),
    getBillingAnalytics(owner),
  ]);

  const trend = Array.from({ length: 30 }, (_, i) => {
    const date = toDay(addDays(from, i));
    const v = byDay.get(date);
    return { date, revenue: round(v?.revenue ?? 0, 2), units: v?.units ?? 0 };
  });

  const names = new Map(inventory.items.map((i) => [String(i.product._id), i.product.name]));
  const products = new Map(inventory.items.map((i) => [String(i.product._id), i.product]));
  const topProducts = [...byProduct].sort((a, b) => b.revenue - a.revenue).slice(0, 5)
    .map((r) => ({
      name: names.get(r.productId) ?? 'Unknown', sku: products.get(r.productId)?.sku,
      revenue: round(r.revenue, 2), units: r.units,
    }));

  const previous = {
    revenue: sum(previousByProduct.map((r) => r.revenue)),
    units: sum(previousByProduct.map((r) => r.units)),
  };
  const current = {
    revenue: sum(byProduct.map((r) => r.revenue)),
    units: sum(byProduct.map((r) => r.units)),
  };
  const change = (value, baseline) => baseline > 0 ? round(((value - baseline) / baseline) * 100, 1) : null;
  const productCosts = new Map(inventory.items.map(i => [String(i.product._id), i.product.cost]));
  const grossProfit30 = round(periodSales.reduce((total, sale) => total + (Number.isFinite(sale.profit) && sale.profit !== 0 ? sale.profit : sale.revenue - (sale.costPrice ?? productCosts.get(String(sale.product)) ?? 0) * sale.quantity), 0), 2);
  const weekStart = addDays(asOf, -6);
  const weekRevenue = round([...byDay].filter(([date]) => date >= toDay(weekStart)).reduce((s, [, v]) => s + v.revenue, 0), 2);

  const categoryTotals = new Map();
  for (const row of byProduct) {
    const category = products.get(row.productId)?.category ?? 'General';
    const total = categoryTotals.get(category) ?? { category, revenue: 0, units: 0 };
    total.revenue += row.revenue;
    total.units += row.units;
    categoryTotals.set(category, total);
  }
  const categories = [...categoryTotals.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5)
    .map((category) => ({ ...category, revenue: round(category.revenue, 2) }));

  const riskCounts = { High: 0, Medium: 0, Low: 0, None: 0 };
  inventory.items.forEach((i) => { riskCounts[i.metrics.risk] += 1; });
  const atRisk = inventory.items.filter((i) => ['High', 'Medium'].includes(i.metrics.risk))
    .sort((a, b) => (a.metrics.daysLeft ?? 0) - (b.metrics.daysLeft ?? 0)).slice(0, 5)
    .map((i) => ({ name: i.product.name, stock: i.product.stock, daysLeft: i.metrics.daysLeft, risk: i.metrics.risk }));
  const slowMoving = inventory.items.filter((i) => ['slow', 'dead'].includes(i.metrics.status))
    .sort((a, b) => b.metrics.inventoryValue - a.metrics.inventoryValue).slice(0, 5)
    .map((i) => ({
      name: i.product.name, sku: i.product.sku, status: i.metrics.status,
      inventoryValue: i.metrics.inventoryValue,
    }));
  const lowStock = inventory.items
    .filter((i) => i.product.stock <= i.product.minStock)
    .sort((a, b) => a.product.stock - b.product.stock)
    .slice(0, 5)
    .map((i) => ({
      name: i.product.name, sku: i.product.sku, stock: i.product.stock,
      minStock: i.product.minStock,
    }));

  res.json({
    success: true,
    data: {
      asOf,
      kpis: {
        revenue30: round(current.revenue, 2),
        grossProfit30,
        profitMargin30: current.revenue > 0 ? round(grossProfit30 / current.revenue * 100, 1) : 0,
        revenue7: weekRevenue,
        revenueMonth: round(current.revenue, 2),
        revenueChange: change(current.revenue, previous.revenue),
        units30: current.units,
        unitsChange: change(current.units, previous.units),
        salesRecords30: sum(byProduct.map((r) => r.records)),
        productCount,
        inventoryValue: round(sum(inventory.items.map((i) => i.metrics.inventoryValue)), 2),
        highRiskCount: riskCounts.High,
        slowMovingCount: slowMoving.length,
      },
      trend, topProducts, categories, riskCounts, atRisk, slowMoving, billing,
      actions: {
        lowStockCount: inventory.items.filter((i) => i.product.stock <= i.product.minStock).length,
        lowStock,
        overdueOrders,
        overdueOrderCount,
        recentMovements: recentMovements.map((movement) => ({
          sku: movement.sku, productName: movement.product?.name ?? 'Product removed',
          type: movement.type, quantityDelta: movement.quantityDelta,
          quantityAfter: movement.quantityAfter, reason: movement.reason,
          createdAt: movement.createdAt,
        })),
        importIssues,
        importIssueCount,
      },
    },
  });
};
