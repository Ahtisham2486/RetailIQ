import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true }, // tenant key
    name: { type: String, required: true, trim: true },
    sku: { type: String, required: true, trim: true, uppercase: true },
    barcode: { type: String, trim: true, maxlength: 128 },
    category: { type: String, trim: true, default: 'General' },
    price: { type: Number, required: true, min: 0 },
    cost: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    minStock: { type: Number, default: 0, min: 0 },
    leadTimeDays: { type: Number, default: 7, min: 1 },
  },
  { timestamps: true }
);

// SKU must be unique PER OWNER, not globally.
productSchema.index({ owner: 1, sku: 1 }, { unique: true });
productSchema.index(
  { owner: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } },
);

export const Product = mongoose.model('Product', productSchema);
