import mongoose from 'mongoose';

const passkeyChallengeSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  purpose: { type: String, enum: ['registration', 'authentication'], required: true },
  challenge: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
}, { timestamps: true });

export default mongoose.model('PasskeyChallenge', passkeyChallengeSchema);
