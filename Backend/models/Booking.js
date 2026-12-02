import mongoose from 'mongoose';

const eventSchema = new mongoose.Schema({
  status: { type: String, required: true },
  note: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  reference: { type: String, required: true, unique: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  consumerNumber: { type: String, required: true, trim: true, uppercase: true },
  distributor: {
    sapCode: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true }
  },
  registeredMobile: { type: String, required: true, trim: true },
  product: { type: String, enum: ['domestic_14_2'], default: 'domestic_14_2' },
  quantity: { type: Number, enum: [1], default: 1 },
  paymentMethod: { type: String, enum: ['cash_on_delivery'], default: 'cash_on_delivery' },
  status: { type: String, enum: ['confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'], default: 'confirmed', index: true },
  deliveryAgent: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  deliveryOtpHash: String,
  deliveryOtpEncrypted: String,
  deliveryOtpAttempts: { type: Number, default: 0 },
  deliveryProofPath: String,
  deliveryProofMimeType: String,
  deliveredAt: Date,
  address: {
    line1: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true }
  },
  events: { type: [eventSchema], default: [] }
}, { timestamps: true });

export default mongoose.model('Booking', bookingSchema);
