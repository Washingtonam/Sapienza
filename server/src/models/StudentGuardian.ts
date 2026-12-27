import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const studentGuardianSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  guardianId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  relationship: { type: String, required: true, trim: true },
  phoneNumber: { type: String, trim: true, maxlength: 40 },
  isPrimaryContact: { type: Boolean, default: false }
}, { timestamps: true });

studentGuardianSchema.index({ studentId: 1, guardianId: 1 }, { unique: true });
export const StudentGuardian = model('StudentGuardian', studentGuardianSchema);
