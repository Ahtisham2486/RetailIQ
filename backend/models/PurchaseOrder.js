import mongoose from 'mongoose';

const purchaseOrderLineSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  sku: { type: String, required: true },
  name: { type: String, required: true },
  quantity: { type: Number, required: true, min: 1 },
  receivedQuantity: { type: Number, default: 0, min: 0 },
  unitCost: { type: Number, required: true, min: 0 },
}, { timestamps: false });

const purchaseOrderSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', required: true },
    orderNumber: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['draft', 'ordered', 'partially_received', 'received', 'cancelled'],
      default: 'draft',
    },
    expectedAt: { type: Date, default: null },
    notes: { type: String, trim: true, default: '' },
    lines: { type: [purchaseOrderLineSchema], validate: (lines) => lines.length > 0 },
    receiptLockAt: { type: Date, default: null, select: false },
  },
  { timestamps: true }
);

purchaseOrderSchema.index({ owner: 1, orderNumber: 1 }, { unique: true });
purchaseOrderSchema.index({ owner: 1, status: 1, createdAt: -1 });

export const PurchaseOrder = mongoose.model('PurchaseOrder', purchaseOrderSchema);
