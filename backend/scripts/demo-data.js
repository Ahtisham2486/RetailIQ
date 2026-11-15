// SYNTHETIC demo data (not real shop data). Deterministic: everyone gets the same numbers.
// Each product is designed to show one feature: High risk, Medium risk, healthy, slow, dead...
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// base = average units per weekday, weekend = weekend multiplier, trend = change per day,
// activeDays = sells only during the first N days (so it becomes "dead stock").
export const DEMO_PRODUCTS = [
  { sku: 'RICE-5', name: 'Basmati Rice 5kg', category: 'Grocery', price: 620, cost: 480, base: 12, weekend: 1.5, trend: 0.003, stock: 22, minStock: 40, lead: 5 },
  { sku: 'OIL-1', name: 'Sunflower Oil 1L', category: 'Grocery', price: 150, cost: 120, base: 9, weekend: 1.4, trend: 0.002, stock: 95, minStock: 35, lead: 7 },
  { sku: 'TEA-250', name: 'Tea Powder 250g', category: 'Beverages', price: 130, cost: 95, base: 7, weekend: 1.2, trend: 0, stock: 400, minStock: 40, lead: 7 },
  { sku: 'SOAP-4', name: 'Bath Soap 4-pack', category: 'Personal Care', price: 160, cost: 110, base: 5, weekend: 1.3, trend: 0, stock: 150, minStock: 25, lead: 7 },
  { sku: 'DET-1', name: 'Detergent 1kg', category: 'Household', price: 210, cost: 160, base: 4, weekend: 1.1, trend: 0.001, stock: 90, minStock: 25, lead: 6 },
  { sku: 'BISC-12', name: 'Biscuit Family Pack', category: 'Grocery', price: 60, cost: 45, base: 15, weekend: 1.6, trend: 0, stock: 600, minStock: 75, lead: 4 },
  { sku: 'JUICE-1', name: 'Fruit Juice 1L', category: 'Beverages', price: 110, cost: 80, base: 6, weekend: 1.3, trend: -0.008, stock: 260, minStock: 40, lead: 7 },
  { sku: 'SPICE-100', name: 'Spice Mix 100g', category: 'Grocery', price: 45, cost: 30, base: 1.2, weekend: 1.0, trend: 0, stock: 400, minStock: 10, lead: 10 },
  { sku: 'MASK-50', name: 'Face Masks 50-pack', category: 'Personal Care', price: 300, cost: 220, base: 6, weekend: 1.0, trend: 0, stock: 120, minStock: 25, lead: 7, activeDays: 25 },
  { sku: 'SHAM-200', name: 'Shampoo 200ml', category: 'Personal Care', price: 180, cost: 130, base: 3, weekend: 1.3, trend: 0, stock: 40, minStock: 20, lead: 7 },
];

// endDate: a Date at UTC midnight (the last day of sales).
export function generateDemoSales({ days = 120, endDate }) {
  const rand = rng(2026);
  const rows = [];
  for (let i = 0; i < days; i += 1) {
    const date = new Date(endDate.getTime() - (days - 1 - i) * 86400000);
    const weekend = [0, 6].includes(date.getUTCDay());
    for (const p of DEMO_PRODUCTS) {
      if (p.activeDays && i >= p.activeDays) continue;
      const level = Math.max(0, p.base * (1 + p.trend * i) * (weekend ? p.weekend : 1));
      const quantity = Math.round(level * (0.75 + 0.5 * rand()));
      if (quantity > 0) rows.push({ date, sku: p.sku, quantity, unitPrice: p.price });
    }
  }
  return rows;
}
