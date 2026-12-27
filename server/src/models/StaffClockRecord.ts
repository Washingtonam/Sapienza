import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const staffClockRecordSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  staffId: { type: Schema.Types.ObjectId, ref: 'Staff' },
  clockInAt: { type: Date, required: true, default: Date.now },
  clockOutAt: Date,
  isActive: { type: Boolean, required: true, default: true }
}, { timestamps: true });

staffClockRecordSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
staffClockRecordSchema.index({ clockInAt: -1 });

export const StaffClockRecord = model('StaffClockRecord', staffClockRecordSchema);
