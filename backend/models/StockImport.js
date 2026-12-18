import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  importId: { type: String, required: true }, fingerprint: { type: String, required: true },
  fileName: { type: String, trim: true, default: '' }, imported: { type: Number, required: true },
  rejected: { type: Number, required: true }, rowIssues: [{ row: Number, reason: String }],
}, { timestamps: true });
schema.index({ owner: 1, fingerprint: 1 }, { unique: true });
export const StockImport = mongoose.model('StockImport', schema);
