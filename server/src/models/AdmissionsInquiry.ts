import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const inquiryEventSchema = new Schema({
  type: { type: String, enum: ['submitted', 'status_changed', 'note'], required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['new', 'contacted', 'closed'] },
  note: { type: String, trim: true, maxlength: 2000 }
}, { timestamps: true });

const admissionsInquirySchema = new Schema({
  parentName: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  phone: { type: String, trim: true, maxlength: 40 },
  yearOfEntry: { type: String, trim: true, maxlength: 80 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  status: { type: String, enum: ['new', 'contacted', 'closed'], required: true, default: 'new' },
  events: { type: [inquiryEventSchema], default: [] }
}, { timestamps: true });

admissionsInquirySchema.index({ status: 1, updatedAt: -1 });
admissionsInquirySchema.index({ createdAt: -1 });

export const AdmissionsInquiry = model('AdmissionsInquiry', admissionsInquirySchema);
