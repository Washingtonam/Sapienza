import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const notificationDeliverySchema = new Schema({
  dedupeKey: { type: String, required: true, unique: true },
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  triggeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  channel: { type: String, enum: ['in_app', 'email', 'sms'], required: true },
  status: { type: String, enum: ['attempting', 'delivered', 'accepted', 'failed', 'skipped'], required: true },
  outcome: { type: String, trim: true },
  attemptedAt: Date,
  attempts: [{
    attemptedAt: { type: Date, required: true },
    status: { type: String, enum: ['attempting', 'delivered', 'accepted', 'failed', 'skipped'], required: true },
    outcome: { type: String, trim: true }
  }]
}, { timestamps: true });

notificationDeliverySchema.index({ studentId: 1, createdAt: -1 });
export const NotificationDelivery = model('NotificationDelivery', notificationDeliverySchema);
