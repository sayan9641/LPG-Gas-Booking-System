import mongoose from 'mongoose';

const inventorySchema = new mongoose.Schema({
  product: { type: String, enum: ['domestic_14_2'], unique: true, required: true },
  name: { type: String, default: 'Domestic LPG cylinder, 14.2 kg' },
  available: { type: Number, default: 0, min: 0, required: true },
  lowStockThreshold: { type: Number, default: 5, min: 0, required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

export default mongoose.model('Inventory', inventorySchema);
