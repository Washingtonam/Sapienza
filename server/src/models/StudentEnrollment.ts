import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const studentEnrollmentSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  schoolYearId: { type: Schema.Types.ObjectId, ref: 'SchoolYear', required: true },
  additionalTerms: [{ type: Schema.Types.ObjectId, ref: 'Term' }],
  termId: { type: Schema.Types.ObjectId, ref: 'Term', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
  progressionDecision: { type: String, enum: ['promoted', 'retained'] },
  enrolledAt: { type: Date, required: true, default: Date.now },
  registeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

studentEnrollmentSchema.index({ studentId: 1, schoolYearId: 1 }, { unique: true });
studentEnrollmentSchema.index({ classId: 1, schoolYearId: 1 });

export const StudentEnrollment = model('StudentEnrollment', studentEnrollmentSchema);