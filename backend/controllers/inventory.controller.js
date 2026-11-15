import { getInventory } from '../services/inventory.service.js';
import { round } from '../utils/helpers.js';

const ORDER = { High: 0, Medium: 1, Low: 2, None: 3 };

const shape = ({ product: p, metrics, reorder, forecastDaily }) => ({
  id: p._id, name: p.name, sku: p.sku, category: p.category, stock: p.stock,
  leadTimeDays: p.leadTimeDays, ...metrics, forecastDaily, reorder,
});

export const getRisks = async (req, res) => {
  const { asOf, items } = await getInventory(req.user._id);
  const rows = items.map(shape).sort((a, b) => ORDER[a.risk] - ORDER[b.risk] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
  res.json({ success: true, data: { asOf, items: rows } });
};

export const getSlowMoving = async (req, res) => {
  const { asOf, items } = await getInventory(req.user._id);
  const rows = items.filter((i) => i.metrics.status !== 'ok').map(shape).sort((a, b) => b.inventoryValue - a.inventoryValue);
  res.json({ success: true, data: { asOf, totalValueTied: round(rows.reduce((s, r) => s + r.inventoryValue, 0), 2), items: rows } });
};
