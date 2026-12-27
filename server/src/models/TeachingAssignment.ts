import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const teachingAssignmentSchema = new Schema({
  staffId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
  subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

teachingAssignmentSchema.index({ staffId: 1, classId: 1, subjectId: 1 }, { unique: true });
teachingAssignmentSchema.index({ classId: 1, subjectId: 1 });

export const TeachingAssignment = model('TeachingAssignment', teachingAssignmentSchema);
