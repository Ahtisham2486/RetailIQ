import mongoose from 'mongoose';

const forecastSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    chosenModel: String,
    mlBeatsBaseline: Boolean,
    metrics: mongoose.Schema.Types.Mixed,   // { naive: {mae,rmse,wape}, ridge: {...}, ... }
    warnings: [String],
    trainDays: Number,
    testDays: Number,
    horizonDays: Number,
    asOf: Date,
    predictions: [{ _id: false, date: String, quantity: Number }],
  },
  { timestamps: true }
);
forecastSchema.index({ owner: 1, product: 1, createdAt: -1 });

export const Forecast = mongoose.model('Forecast', forecastSchema);
