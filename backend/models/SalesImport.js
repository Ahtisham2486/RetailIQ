import mongoose from 'mongoose';

const salesImportSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    importId: { type: String, required: true },
    fingerprint: { type: String, required: true },
    fileName: { type: String, trim: true, default: '' },
    imported: { type: Number, required: true },
    rejected: { type: Number, required: true },
    rowIssues: [{ row: Number, reason: String }],
    status: { type: String, enum: ['imported', 'undone'], default: 'imported' },
  },
  { timestamps: true }
);

salesImportSchema.index({ owner: 1, importId: 1 }, { unique: true });
salesImportSchema.index(
  { owner: 1, fingerprint: 1 },
  { unique: true, partialFilterExpression: { status: 'imported' } }
);
salesImportSchema.index({ owner: 1, createdAt: -1 });

export const SalesImport = mongoose.model('SalesImport', salesImportSchema);
