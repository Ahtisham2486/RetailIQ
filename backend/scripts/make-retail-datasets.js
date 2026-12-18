import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const products = [
  ['RICE-5','Basmati Rice 5 kg','Grocery',480,620],['OIL-1','Sunflower Oil 1 L','Grocery',120,150],['TEA-250','Assam Tea 250 g','Beverages',95,130],['SOAP-4','Bath Soap 4 pack','Personal Care',110,160],['DET-1','Detergent Powder 1 kg','Household',160,210],['BISC-12','Glucose Biscuits Family Pack','Snacks',45,60],['JUICE-1','Mango Juice 1 L','Beverages',80,110],['SPICE-100','Garam Masala 100 g','Grocery',30,45],['SHAM-200','Herbal Shampoo 200 ml','Personal Care',130,180],['DAL-1','Toor Dal 1 kg','Grocery',125,165],['SUGAR-1','Sugar 1 kg','Grocery',42,52],['MILK-1','Toned Milk 1 L','Dairy',54,64],['NOOD-70','Instant Noodles 70 g','Snacks',12,18],['COFF-100','Filter Coffee 100 g','Beverages',105,145],['PASTE-150','Toothpaste 150 g','Personal Care',82,115],['CLEAN-500','Floor Cleaner 500 ml','Household',88,125],['CHIPS-50','Masala Chips 50 g','Snacks',16,25],['BAT-2','AA Batteries 2 pack','Electronics',34,49],['PEN-10','Ball Pens 10 pack','Stationery',42,60],['BREAD-400','Whole Wheat Bread 400 g','Bakery',32,45],
];
const suppliers = ['Shree Ganesh Wholesale','Metro Cash & Carry','FreshMart Distributors','Bharat Consumer Supply'];
let seed = 34129; const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const end = new Date('2026-12-17T00:00:00Z'); const start = new Date(end.getTime() - 119 * 86400000);
const qty = new Map(products.map(p => [p[0], 0]));
const sales = ['transaction_id,sale_date,sku,product_name,quantity_sold,unit_selling_price,unit_cost_price,discount,tax,payment_method'];
for (let i = 0; i < 120; i++) {
  const date = new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10);
  const daily = Math.floor(7 + random() * 6);
  for (let j = 0; j < daily; j++) {
    const p = products[Math.floor(random() * products.length)]; const quantity = 1 + Math.floor(random() * 4); qty.set(p[0], qty.get(p[0]) + quantity);
    const discount = random() < .12 ? Math.round(p[4] * quantity * .05) : 0; const tax = 0;
    const method = ['cash','upi','card','cash','upi'][Math.floor(random() * 5)];
    sales.push(`TX-${date.replaceAll('-','')}-${String(j+1).padStart(2,'0')},${date},${p[0]},"${p[1]}",${quantity},${p[4]},${p[3]},${discount},${tax},${method}`);
  }
}
const inventory = ['supplier_id,supplier_name,product_name,sku,barcode,category,purchase_price,selling_price,quantity,reorder_level,purchase_date'];
products.forEach((p, i) => { const supplier = i % suppliers.length; const barcode = `890${String(100000000000 + i).slice(-12)}`; inventory.push(`SUP-${String(supplier+1).padStart(3,'0')},"${suppliers[supplier]}","${p[1]}",${p[0]},${barcode},${p[2]},${p[3]},${p[4]},${qty.get(p[0]) + 30},${Math.max(8, Math.ceil(qty.get(p[0]) / 15))},2026-06-20`); });
const root = resolve(fileURLToPath(new URL('../sample-data/', import.meta.url)));
const publicDir = resolve(root, '../../frontend/public/sample-data');
for (const [name, data] of [['supplier_inventory.csv', `${inventory.join('\r\n')}\r\n`], ['store_sales.csv', `${sales.join('\r\n')}\r\n`]]) {
  writeFileSync(resolve(root, name), data); writeFileSync(resolve(publicDir, name), data);
}
writeFileSync(resolve(root, 'supplier_inventory_template.csv'), 'supplier_id,supplier_name,product_name,sku,barcode,category,purchase_price,selling_price,quantity,reorder_level,purchase_date\r\n');
writeFileSync(resolve(root, 'store_sales_template.csv'), 'transaction_id,sale_date,sku,product_name,quantity_sold,unit_selling_price,unit_cost_price,discount,tax,payment_method\r\n');
console.log(`Generated ${inventory.length - 1} supplier stock rows and ${sales.length - 1} sales lines (20 shared SKUs).`);
