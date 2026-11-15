import mongoose from 'mongoose';

const supplierSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    contactName: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    paymentTerms: { type: String, trim: true, default: '' },
    leadTimeDays: { type: Number, min: 1, default: 7 },
    notes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

supplierSchema.index({ owner: 1, name: 1 }, { unique: true });

export const Supplier = mongoose.model('Supplier', supplierSchema);
