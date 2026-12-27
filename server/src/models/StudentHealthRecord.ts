import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const studentHealthRecordSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  visitedAt: { type: Date, required: true, default: Date.now },
  visitReason: { type: String, required: true, trim: true, maxlength: 1000 },
  medication: { type: String, trim: true, maxlength: 1000 },
  allergyNote: { type: String, trim: true, maxlength: 1000 },
  guardianSummary: { type: String, required: true, trim: true, maxlength: 2000 },
  internalNotes: { type: String, trim: true, maxlength: 3000 },
  loggedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

studentHealthRecordSchema.index({ studentId: 1, visitedAt: -1 });
export const StudentHealthRecord = model('StudentHealthRecord', studentHealthRecordSchema);
