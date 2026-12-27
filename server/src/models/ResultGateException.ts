import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const resultGateExceptionSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  schoolYearId: { type: Schema.Types.ObjectId, ref: 'SchoolYear', required: true },
  term: { type: String, required: true, trim: true },
  reason: { type: String, required: true, trim: true },
  grantedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  revokedAt: Date,
  revokedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

resultGateExceptionSchema.index({ studentId: 1, schoolYearId: 1, term: 1 }, { unique: true });
export const ResultGateException = model('ResultGateException', resultGateExceptionSchema);
