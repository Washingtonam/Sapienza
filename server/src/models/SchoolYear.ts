import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const schoolYearSchema = new Schema({
  weekdays: { type: [Number], default: undefined },
  name: { type: String, required: true, unique: true, trim: true },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  status: { type: String, enum: ['planned', 'active', 'closed'], default: 'planned' }
}, { timestamps: true });

export const SchoolYear = model('SchoolYear', schoolYearSchema);
