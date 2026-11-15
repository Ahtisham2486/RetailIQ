// Usage: npm run demo-csv   ->  writes sample-data/sales_demo.csv (120 days ending yesterday)
// The last 3 rows are deliberately WRONG so you can see the import error report.
import { writeFileSync } from 'node:fs';
import { generateDemoSales } from './demo-data.js';

const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
const end = new Date(today.getTime() - 86400000);
const day = (d) => d.toISOString().slice(0, 10);

const lines = ['date,sku,quantity,unit_price'];
for (const r of generateDemoSales({ endDate: end })) lines.push(`${day(r.date)},${r.sku},${r.quantity},${r.unitPrice}`);
lines.push('2026-13-45,RICE-5,3,620');          // bad date
lines.push(`${day(end)},OIL-1,-2,150`);          // negative quantity
lines.push(`${day(end)},GHOST-1,4,99`);          // unknown SKU

writeFileSync(new URL('../sample-data/sales_demo.csv', import.meta.url), `${lines.join('\n')}\n`);
console.log(`Wrote ${lines.length - 1} rows to sample-data/sales_demo.csv`);
