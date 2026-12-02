import mongoose from 'mongoose';

const otpSchema = new mongoose.Schema({
  identifier: { type: String, required: true }, // email or mobile
  otpHash: { type: String, required: true },
  otpEncrypted: String,
  type: { type: String, enum: ['email', 'mobile'], required: true },
  purpose: { type: String, enum: ['verification', 'password-reset'], default: 'verification' },
  expiry: { type: Date, required: true },
  attempts: { type: Number, default: 0 }
}, { timestamps: true });

otpSchema.index({ expiry: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('OTP', otpSchema);
