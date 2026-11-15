import mongoose from 'mongoose';

const saleSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    date: { type: Date, required: true },
    quantity: { type: Number, required: true, min: 0 },
    unitPrice: { type: Number, required: true, min: 0 },
    revenue: { type: Number, required: true, min: 0 },
    importId: { type: String },
  },
  { timestamps: true }
);

saleSchema.index({ owner: 1, date: -1 });          // dashboard and "as of" lookups
saleSchema.index({ owner: 1, product: 1, date: -1 }); // per-product history

export const Sale = mongoose.model('Sale', saleSchema);
