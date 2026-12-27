import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const paymentSchema = new Schema({
  invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true },
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  amount: { type: Number, required: true, min: 0 },
  provider: { type: String, required: true },
  approvalStatus: { type: String, enum: ['not_required', 'pending', 'approved', 'rejected'], default: 'not_required' },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reviewNote: { type: String, trim: true, maxlength: 1000 },
  transactionReference: { type: String, required: true, unique: true },
  status: { type: String, enum: ['pending', 'successful', 'failed', 'refunded'], default: 'pending' },
  paidAt: Date,
  metadata: Schema.Types.Mixed
}, { timestamps: true });

paymentSchema.index({ invoiceId: 1, createdAt: -1 });
export const Payment = model('Payment', paymentSchema);
