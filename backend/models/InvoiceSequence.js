import mongoose from 'mongoose';

const invoiceSequenceSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    nextValue: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true }
);

invoiceSequenceSchema.index({ owner: 1 }, { unique: true });

export const InvoiceSequence = mongoose.model('InvoiceSequence', invoiceSequenceSchema);
