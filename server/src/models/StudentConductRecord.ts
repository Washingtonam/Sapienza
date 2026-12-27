import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const studentConductRecordSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class' },
  recordType: { type: String, enum: ['discipline', 'commendation'], required: true },
  category: { type: String, required: true, trim: true, maxlength: 100 },
  occurredAt: { type: Date, required: true, default: Date.now },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  actionTaken: { type: String, trim: true, maxlength: 2000 },
  guardianSummary: { type: String, required: true, trim: true, maxlength: 2000 },
  internalNotes: { type: String, trim: true, maxlength: 3000 },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

studentConductRecordSchema.index({ studentId: 1, occurredAt: -1 });
studentConductRecordSchema.index({ classId: 1, occurredAt: -1 });
export const StudentConductRecord = model('StudentConductRecord', studentConductRecordSchema);
