import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DAY_MS = 86_400_000;
const SALES_DAYS = 120;
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const dataDir = resolve(repoRoot, 'sample-data');
const publicDir = resolve(repoRoot, 'frontend/public/sample-data');

const products = [
  ['RICE-5', 'Basmati Rice 5 kg', 'Grocery', 480, 620],
  ['OIL-1', 'Sunflower Oil 1 L', 'Grocery', 120, 150],
  ['TEA-250', 'Assam Tea 250 g', 'Beverages', 95, 130],
  ['SOAP-4', 'Bath Soap 4 pack', 'Personal Care', 110, 160],
  ['DET-1', 'Detergent Powder 1 kg', 'Household', 160, 210],
  ['BISC-12', 'Glucose Biscuits Family Pack', 'Snacks', 45, 60],
  ['JUICE-1', 'Mango Juice 1 L', 'Beverages', 80, 110],
  ['SPICE-100', 'Garam Masala 100 g', 'Grocery', 30, 45],
  ['SHAM-200', 'Herbal Shampoo 200 ml', 'Personal Care', 130, 180],
  ['DAL-1', 'Toor Dal 1 kg', 'Grocery', 125, 165],
  ['SUGAR-1', 'Sugar 1 kg', 'Grocery', 42, 52],
  ['MILK-1', 'Toned Milk 1 L', 'Dairy', 54, 64],
  ['NOOD-70', 'Instant Noodles 70 g', 'Snacks', 12, 18],
  ['COFF-100', 'Filter Coffee 100 g', 'Beverages', 105, 145],
  ['PASTE-150', 'Toothpaste 150 g', 'Personal Care', 82, 115],
  ['CLEAN-500', 'Floor Cleaner 500 ml', 'Household', 88, 125],
  ['CHIPS-50', 'Masala Chips 50 g', 'Snacks', 16, 25],
  ['BAT-2', 'AA Batteries 2 pack', 'Electronics', 34, 49],
  ['PEN-10', 'Ball Pens 10 pack', 'Stationery', 42, 60],
  ['BREAD-400', 'Whole Wheat Bread 400 g', 'Bakery', 32, 45],
].map(([sku, name, category, cost, price]) => ({ sku, name, category, cost, price }));

const suppliers = [
  { id: 'SUP-001', name: 'Shree Ganesh Wholesale', contact: 'Demo Contact 1', email: 'orders@shreeganesh.example', terms: 'Net 15', lead: 5 },
  { id: 'SUP-002', name: 'Metro Cash and Carry Demo', contact: 'Demo Contact 2', email: 'orders@metro-demo.example', terms: 'Net 30', lead: 7 },
  { id: 'SUP-003', name: 'FreshMart Distributors Demo', contact: 'Demo Contact 3', email: 'orders@freshmart-demo.example', terms: 'Due on receipt', lead: 3 },
  { id: 'SUP-004', name: 'Bharat Consumer Supply Demo', contact: 'Demo Contact 4', email: 'orders@bharat-demo.example', terms: 'Net 15', lead: 6 },
];

let seed = 34129;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const utcToday = new Date();
const today = new Date(Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth(), utcToday.getUTCDate()));
const yesterday = new Date(today.getTime() - DAY_MS);
const startDate = new Date(yesterday.getTime() - (SALES_DAYS - 1) * DAY_MS);
const dayText = (date) => date.toISOString().slice(0, 10);
const addDays = (date, count) => new Date(date.getTime() + count * DAY_MS);

function ean13Barcode(index) {
  const body = `890${String(index + 1).padStart(9, '0')}`;
  const sum = [...body].reduce((total, digit, position) => total + Number(digit) * (position % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csv(rows) {
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function money(paise) {
  return (paise / 100).toFixed(2);
}

const soldBySku = new Map(products.map((product) => [product.sku, 0]));
const salesRows = [[
  'transaction_id', 'sale_date', 'sku', 'product_name', 'quantity_sold',
  'unit_selling_price', 'unit_cost_price', 'discount', 'tax', 'payment_method',
]];
const history = new Map();
for (let day = 0; day < SALES_DAYS; day += 1) {
  const date = addDays(startDate, day);
  const dateString = dayText(date);
  const dailyLines = 7 + Math.floor(random() * 6);
  for (let line = 0; line < dailyLines; line += 1) {
    const product = products[Math.floor(random() * products.length)];
    const quantity = 1 + Math.floor(random() * 4);
    const discount = random() < 0.12 ? Math.round(product.price * quantity * 0.05) : 0;
    const payment = ['cash', 'upi', 'card', 'cash', 'upi', 'bank_transfer'][Math.floor(random() * 6)];
    const transactionId = `TX-${dateString.replaceAll('-', '')}-${String(line + 1).padStart(3, '0')}`;
    salesRows.push([
      transactionId, dateString, product.sku, product.name, quantity,
      product.price, product.cost, discount, 0, payment,
    ]);
    soldBySku.set(product.sku, soldBySku.get(product.sku) + quantity);

    const key = `${dateString}|${product.sku}`;
    const record = history.get(key) ?? {
      date: dateString, product, quantity: 0, revenue: 0, profit: 0, transactions: 0,
    };
    record.quantity += quantity;
    record.revenue += quantity * product.price - discount;
    record.profit += quantity * (product.price - product.cost) - discount;
    record.transactions += 1;
    history.set(key, record);
  }
}

const inventoryRows = [[
  'supplier_id', 'supplier_name', 'product_name', 'sku', 'barcode', 'category',
  'purchase_price', 'selling_price', 'quantity', 'reorder_level', 'purchase_date',
]];
const catalogRows = [[
  'name', 'sku', 'barcode', 'price', 'category', 'cost', 'stock', 'min_stock', 'lead_time_days',
]];
const lowStockRows = [['sku', 'name', 'category', 'stock', 'min_stock', 'status']];
const inventory = products.map((product, index) => {
  const minStock = Math.max(8, Math.ceil(soldBySku.get(product.sku) / 15));
  const closingStock = index < 6 ? Math.max(1, minStock - 2) : minStock + 15;
  const quantity = soldBySku.get(product.sku) + closingStock;
  const barcode = ean13Barcode(index);
  const supplier = suppliers[index % suppliers.length];
  const row = { ...product, barcode, quantity, minStock, closingStock, leadTimeDays: supplier.lead, supplier };

  inventoryRows.push([
    supplier.id, supplier.name, product.name, product.sku, barcode, product.category,
    product.cost, product.price, quantity, minStock, dayText(addDays(startDate, -30)),
  ]);
  catalogRows.push([
    product.name, product.sku, barcode, product.price, product.category,
    product.cost, quantity, minStock, supplier.lead,
  ]);
  if (closingStock <= minStock) {
    lowStockRows.push([product.sku, product.name, product.category, closingStock, minStock, 'reorder']);
  }
  return row;
});

const supplierRows = [[
  'supplier_id', 'name', 'contact_name', 'email', 'phone', 'payment_terms', 'lead_time_days', 'notes',
]];
suppliers.forEach((supplier) => supplierRows.push([
  supplier.id, supplier.name, supplier.contact, supplier.email, '', supplier.terms, supplier.lead,
  'Synthetic presentation data; create supplier records manually in RetailIQ.',
]));

const orderRows = [[
  'order_number', 'supplier_id', 'sku', 'product_name', 'quantity', 'received_quantity',
  'unit_cost', 'status', 'expected_at',
]];
const orderStatuses = ['ordered', 'partially_received', 'draft', 'received'];
suppliers.forEach((supplier, supplierIndex) => {
  const status = orderStatuses[supplierIndex];
  inventory.filter((item) => item.supplier.id === supplier.id).forEach((item, lineIndex) => {
    const quantity = 12 + lineIndex;
    const received = status === 'received' ? quantity : status === 'partially_received' ? Math.floor(quantity / 2) : 0;
    orderRows.push([
      `DEMO-PO-${String(supplierIndex + 1).padStart(3, '0')}`, supplier.id,
      item.sku, item.name, quantity, received, item.cost, status, dayText(addDays(today, 7)),
    ]);
  });
});

const customerRows = [['customer_ref', 'customer_name', 'phone', 'notes']];
const customers = Array.from({ length: 10 }, (_, index) => ({
  id: `DEMO-CUST-${String(index + 1).padStart(3, '0')}`,
  name: `Demo Customer ${String(index + 1).padStart(2, '0')}`,
}));
customers.forEach((customer) => customerRows.push([
  customer.id, customer.name, '', 'Fictional reference only; no customer contact data.',
]));

const billingRows = [[
  'invoice_ref', 'invoice_date', 'customer_ref', 'customer_name', 'sku', 'product_name',
  'quantity', 'unit_price', 'item_discount', 'tax_rate', 'tax_mode', 'payment_method',
  'subtotal', 'tax', 'total', 'amount_received', 'change', 'status',
]];
const taxRates = [0, 5, 12, 18, 28];
const billingPayments = ['cash', 'upi', 'card', 'other'];
for (let index = 0; index < 12; index += 1) {
  const product = products[(index * 7) % products.length];
  const quantity = 1 + (index % 3);
  const discount = index % 4 === 0 ? 1 : 0;
  const taxRate = taxRates[index % taxRates.length];
  const taxMode = index % 2 === 0 ? 'exclusive' : 'inclusive';
  const paymentMethod = billingPayments[index % billingPayments.length];
  const subtotalPaise = product.price * quantity * 100;
  const grossPaise = subtotalPaise - discount * 100;
  const taxablePaise = taxMode === 'inclusive'
    ? Math.floor((grossPaise * 100 + (100 + taxRate) / 2) / (100 + taxRate))
    : grossPaise;
  const taxPaise = taxMode === 'inclusive'
    ? grossPaise - taxablePaise
    : Math.floor((grossPaise * taxRate + 50) / 100);
  const totalPaise = taxMode === 'inclusive' ? grossPaise : grossPaise + taxPaise;
  const changePaise = paymentMethod === 'cash' ? 1000 : 0;
  billingRows.push([
    `SAMPLE-ONLY-${String(index + 1).padStart(4, '0')}`, dayText(today),
    customers[index % customers.length].id, customers[index % customers.length].name,
    product.sku, product.name, quantity, money(product.price * 100), money(discount * 100),
    taxRate, taxMode, paymentMethod, money(subtotalPaise), money(taxPaise),
    money(totalPaise), money(totalPaise + changePaise), money(changePaise), 'reference-only',
  ]);
}

const historyRows = [[
  'date', 'sku', 'product_name', 'quantity_sold', 'net_revenue',
  'unit_cost_price', 'gross_profit', 'transaction_count',
]];
[...history.values()].sort((a, b) => a.date.localeCompare(b.date) || a.product.sku.localeCompare(b.product.sku))
  .forEach((record) => historyRows.push([
    record.date, record.product.sku, record.product.name, record.quantity,
    money(record.revenue * 100), record.product.cost, money(record.profit * 100), record.transactions,
  ]));

const invalidSupplierRows = [[
  'supplier_id', 'supplier_name', 'product_name', 'sku', 'barcode', 'category',
  'purchase_price', 'selling_price', 'quantity', 'reorder_level', 'purchase_date',
], [
  'SUP-DEMO', 'Demo Supplier', 'Valid preview example', 'DEMO-VALID-01', ean13Barcode(50),
  'Demo', 10, 20, 5, 1, dayText(yesterday),
], [
  'SUP-DEMO', 'Demo Supplier', '', 'DEMO-MISSING-NAME', ean13Barcode(51),
  'Demo', 10, 20, 5, 1, dayText(yesterday),
], [
  'SUP-DEMO', 'Demo Supplier', 'Invalid price example', 'DEMO-BAD-PRICE', ean13Barcode(52),
  'Demo', 'not-a-number', 20, 5, 1, dayText(yesterday),
], [
  'SUP-DEMO', 'Demo Supplier', 'Negative quantity example', 'DEMO-NEGATIVE-QTY', ean13Barcode(53),
  'Demo', 10, 20, -2, 1, dayText(yesterday),
], [
  'SUP-DEMO', 'Demo Supplier', 'Invalid date example', 'DEMO-BAD-DATE', ean13Barcode(54),
  'Demo', 10, 20, 5, 1, 'not-a-date',
], [
  'SUP-DEMO', 'Demo Supplier', 'Duplicate first row', 'DEMO-DUPLICATE', ean13Barcode(55),
  'Demo', 10, 20, 5, 1, dayText(yesterday),
], [
  'SUP-DEMO', 'Demo Supplier', 'Duplicate second row', 'DEMO-DUPLICATE', ean13Barcode(56),
  'Demo', 10, 20, 5, 1, dayText(yesterday),
]];

const sampleProduct = products[0];
const invalidSalesRows = [[
  'transaction_id', 'sale_date', 'sku', 'product_name', 'quantity_sold',
  'unit_selling_price', 'unit_cost_price', 'discount', 'tax', 'payment_method',
], [
  'PREVIEW-VALID-01', dayText(yesterday), sampleProduct.sku, sampleProduct.name,
  1, sampleProduct.price, sampleProduct.cost, 0, 0, 'cash',
], [
  'PREVIEW-BAD-DATE', '2026-13-45', sampleProduct.sku, sampleProduct.name,
  1, sampleProduct.price, sampleProduct.cost, 0, 0, 'cash',
], [
  'PREVIEW-NEGATIVE-QTY', dayText(yesterday), sampleProduct.sku, sampleProduct.name,
  -2, sampleProduct.price, sampleProduct.cost, 0, 0, 'cash',
], [
  'PREVIEW-UNKNOWN-SKU', dayText(yesterday), 'GHOST-999', 'Unknown SKU example',
  1, 99, 50, 0, 0, 'cash',
], [
  'PREVIEW-BAD-PRICE', dayText(yesterday), sampleProduct.sku, sampleProduct.name,
  1, 'not-a-number', sampleProduct.cost, 0, 0, 'cash',
], [
  'PREVIEW-NEGATIVE-DISCOUNT', dayText(yesterday), sampleProduct.sku, sampleProduct.name,
  1, sampleProduct.price, sampleProduct.cost, -1, 0, 'cash',
]];

const datasetFiles = {
  'suppliers.csv': supplierRows,
  'supplier_inventory.csv': inventoryRows,
  'purchase_orders.csv': orderRows,
  'sales.csv': salesRows,
  'sales_history.csv': historyRows,
  'billing_transactions.csv': billingRows,
  'billing_customers.csv': customerRows,
  'low_stock_products.csv': lowStockRows,
  'product_catalog.csv': catalogRows,
  'invalid_supplier_import.csv': invalidSupplierRows,
  'invalid_sales_import.csv': invalidSalesRows,
};

const templates = {
  'supplier_inventory_template.csv': [
    'product_name', 'sku', 'purchase_price', 'selling_price', 'quantity',
    'barcode', 'category', 'supplier', 'date', 'reorder_level',
  ],
  'sales_template.csv': [
    'date', 'sku', 'quantity', 'unit_price', 'cost', 'discount', 'tax',
    'payment_method', 'transaction_id',
  ],
};

mkdirSync(dataDir, { recursive: true });
mkdirSync(publicDir, { recursive: true });
const rendered = new Map();
for (const [name, rows] of Object.entries(datasetFiles)) {
  const contents = csv(rows);
  rendered.set(name, contents);
  writeFileSync(resolve(dataDir, name), contents, 'utf8');
}
for (const [name, headers] of Object.entries(templates)) {
  const contents = csv([headers]);
  rendered.set(name, contents);
  writeFileSync(resolve(dataDir, name), contents, 'utf8');
}

for (const [source, target] of [
  ['supplier_inventory.csv', 'supplier_inventory.csv'],
  ['sales.csv', 'store_sales.csv'],
  ['supplier_inventory_template.csv', 'supplier_inventory_template.csv'],
  ['sales_template.csv', 'store_sales_template.csv'],
]) {
  writeFileSync(resolve(publicDir, target), rendered.get(source), 'utf8');
}

console.log(`Generated ${products.length} products, ${salesRows.length - 1} sales lines across ${SALES_DAYS} days, and ${Object.keys(datasetFiles).length} presentation datasets.`);
