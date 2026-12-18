import mongoose from 'mongoose';

const stockMovementSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    type: { type: String, enum: ['opening', 'adjustment', 'receipt', 'sale', 'sale_reversal'], required: true },
    quantityDelta: { type: Number, required: true },
    quantityBefore: { type: Number, required: true },
    quantityAfter: { type: Number, required: true },
    reason: { type: String, required: true, trim: true },
    reference: { type: String, trim: true, default: '' },
    supplier: { type: String, trim: true, default: '' },
    occurredAt: { type: Date },
  },
  { timestamps: true }
);

stockMovementSchema.index({ owner: 1, createdAt: -1 });
stockMovementSchema.index({ owner: 1, product: 1, createdAt: -1 });

export const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
