import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: {
      type: String,
      required() { return !this.googleId; },
      select: false,
    },
    googleId: { type: String, unique: true, sparse: true },
    role: { type: String, enum: ['owner'], default: 'owner' },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
