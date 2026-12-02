import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  recipient: { type: String, required: true },
  channel: { type: String, enum: ['email', 'sms'], required: true },
  subject: String,
  message: { type: String, required: true },
  status: { type: String, enum: ['sent', 'failed', 'queued'], default: 'queued' },
  providerId: String,
  error: String
}, { timestamps: true });

export default mongoose.model('Notification', notificationSchema);
