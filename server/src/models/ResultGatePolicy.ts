import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const ruleSchema = new Schema({
  scope: { type: String, enum: ['global', 'class', 'category', 'class_category'], required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class' },
  category: { type: String, trim: true },
  minimumPaidPercent: { type: Number, min: 0, max: 100, required: true }
}, { _id: false });

const resultGatePolicySchema = new Schema({
  _id: { type: String, required: true },
  rules: { type: [ruleSchema], required: true, default: [] },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true, versionKey: false });

export const ResultGatePolicy = model('ResultGatePolicy', resultGatePolicySchema);
