import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const subjectSchema = new Schema({
  name: { type: String, required: true, trim: true },
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  description: String
}, { timestamps: true });

export const Subject = model('Subject', subjectSchema);
