import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    question: String,
    answer: String,
    intent: String,
    mode: String, // 'llm' or 'template'
    facts: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);
schema.index({ owner: 1, createdAt: -1 });

export const AiConversation = mongoose.model('AiConversation', schema);
