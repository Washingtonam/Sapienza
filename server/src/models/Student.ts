import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const studentSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  admissionNumber: { type: String, required: true, unique: true, uppercase: true, trim: true },
  dateOfBirth: Date,
  gender: { type: String, enum: ['female', 'male', 'other', 'undisclosed'] },
  address: String,
  classId: { type: Schema.Types.ObjectId, ref: 'Class' },
  enrollmentStatus: { type: String, enum: ['active', 'withdrawn', 'graduated'], default: 'active' },
  graduationDate: Date,
  graduationYear: Number,
  formerClass: String,
  photoUrl: String,
  photoPublicId: String,
  admissionDate: { type: Date, required: true }
}, { timestamps: true });

export const Student = model('Student', studentSchema);
