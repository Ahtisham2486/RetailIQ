import mongoose from 'mongoose';

const videoAnalysisSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sourceType: { type: String, enum: ['upload', 'live'], required: true },
    sourceLabel: { type: String, required: true, trim: true },
    sessionId: { type: String, default: null },
    status: { type: String, enum: ['complete', 'starting', 'running', 'stopped', 'failed'], required: true },
    metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
    errorMessage: { type: String, default: '' },
  },
  { timestamps: true }
);

videoAnalysisSchema.index({ owner: 1, createdAt: -1 });
videoAnalysisSchema.index({ owner: 1, sessionId: 1 });

export const VideoAnalysis = mongoose.model('VideoAnalysis', videoAnalysisSchema);
