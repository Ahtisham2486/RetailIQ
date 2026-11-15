// Usage: npm run seed -- you@email.com [--with-sales] [--reset]
// Creates the demo products for an existing user. Without --with-sales, import the CSV in the app instead.
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Product } from '../models/Product.js';
import { Sale } from '../models/Sale.js';
import { Forecast } from '../models/Forecast.js';
import { DEMO_PRODUCTS, generateDemoSales } from './demo-data.js';

const [email, ...flags] = process.argv.slice(2);
if (!email) { console.error('Usage: npm run seed -- you@email.com [--with-sales] [--reset]'); process.exit(1); }

await mongoose.connect(process.env.MONGO_URI);
const user = await User.findOne({ email: email.toLowerCase() });
if (!user) { console.error('No such user. Register in the app first.'); process.exit(1); }

if (flags.includes('--reset')) {
  await Promise.all([Product.deleteMany({ owner: user._id }), Sale.deleteMany({ owner: user._id }), Forecast.deleteMany({ owner: user._id })]);
}
if (await Product.countDocuments({ owner: user._id })) { console.error('You already have products. Use --reset to start over.'); process.exit(1); }

const products = await Product.insertMany(DEMO_PRODUCTS.map((p) => ({
  owner: user._id, name: p.name, sku: p.sku, category: p.category, price: p.price, cost: p.cost,
  stock: p.stock, minStock: p.minStock ?? 0, leadTimeDays: p.lead,
})));
console.log(`Created ${products.length} products`);

if (flags.includes('--with-sales')) {
  const ids = new Map(products.map((p) => [p.sku, p._id]));
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const end = new Date(today.getTime() - 86400000);
  const docs = generateDemoSales({ endDate: end }).map((r) => ({
    owner: user._id, product: ids.get(r.sku), sku: r.sku, date: r.date, quantity: r.quantity,
    unitPrice: r.unitPrice, revenue: r.quantity * r.unitPrice, importId: 'demo-seed',
  }));
  for (let i = 0; i < docs.length; i += 1000) await Sale.insertMany(docs.slice(i, i + 1000));
  console.log(`Created ${docs.length} sales rows`);
}
await mongoose.disconnect();
