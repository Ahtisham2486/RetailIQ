import mongoose from 'mongoose';

const invoiceItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    sku: { type: String, required: true },
    barcode: { type: String, default: '' },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    itemDiscount: { type: Number, required: true, min: 0 },
    billDiscount: { type: Number, required: true, min: 0 },
    taxRate: { type: Number, enum: [0, 5, 12, 18, 28], required: true },
    taxableAmount: { type: Number, required: true, min: 0 },
    tax: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    invoiceNumber: { type: String, required: true },
    idempotencyKey: { type: String, required: true },
    requestHash: { type: String, required: true },
    storeName: { type: String, required: true },
    customerName: { type: String, default: '' },
    customerPhone: { type: String, default: '' },
    items: { type: [invoiceItemSchema], required: true },
    taxMode: { type: String, enum: ['exclusive', 'inclusive'], required: true },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'card', 'other'], required: true },
    subtotal: { type: Number, required: true, min: 0 },
    itemDiscount: { type: Number, required: true, min: 0 },
    billDiscount: { type: Number, required: true, min: 0 },
    discountTotal: { type: Number, required: true, min: 0 },
    taxableAmount: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    amountReceived: { type: Number, required: true, min: 0 },
    change: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['issued', 'voided'], default: 'issued', required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    voidReason: { type: String, default: '' },
  },
  { timestamps: true }
);

invoiceSchema.index({ owner: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ owner: 1, idempotencyKey: 1 }, { unique: true });
invoiceSchema.index({ owner: 1, createdAt: -1 });
invoiceSchema.index({ owner: 1, status: 1, createdAt: -1 });

export const Invoice = mongoose.model('Invoice', invoiceSchema);
