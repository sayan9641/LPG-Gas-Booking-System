import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  firstName: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  mobile: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['customer', 'admin', 'delivery'], default: 'customer' },
  customerProfile: {
    fatherName: String,
    gender: { type: String, enum: ['female', 'male', 'other', 'prefer_not_to_say'] },
    dateOfBirth: Date,
    address: { line1: String, city: String, state: String, postalCode: String },
    aadhaarHash: String,
    aadhaarLastFour: String,
    completedAt: Date
  },
  isEmailVerified: { type: Boolean, default: false },
  isMobileVerified: { type: Boolean, default: false },
  kyc: {
    status: { type: String, enum: ['not_started', 'pending', 'verified', 'rejected'], default: 'not_started' },
    documentType: { type: String, enum: ['aadhaar', 'pan', 'voter_id', 'driving_licence'] },
    documentNumberHash: String,
    documentLastFour: String,
    dateOfBirth: Date,
    address: {
      line1: String,
      city: String,
      state: String,
      postalCode: String
    },
    submittedAt: Date,
    reviewedAt: Date,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    rejectionReason: String
  },
  passkeys: [{
    credentialId: { type: String, required: true },
    publicKey: { type: String, required: true },
    counter: { type: Number, default: 0 },
    transports: [String],
    deviceType: String,
    backedUp: { type: Boolean, default: false },
    name: { type: String, default: 'Admin passkey' },
    createdAt: { type: Date, default: Date.now }
  }],
  refreshTokens: [{ tokenHash: String, expiresAt: Date }]
}, { timestamps: true });

userSchema.index({ 'passkeys.credentialId': 1 }, { unique: true, sparse: true });

export default mongoose.model('User', userSchema);
