import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  loginCode: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  firstName: { type: String, required: true, trim: true },
  middleName: { type: String, trim: true },
  lastName: { type: String, required: true, trim: true },
  phoneNumber: { type: String, trim: true, maxlength: 40 },
  whatsappNumber: { type: String, trim: true, maxlength: 40 },
  whatsappSameAsPhone: { type: Boolean, default: false },
  householdAddress: { type: String, trim: true, maxlength: 300 },
  status: { type: String, enum: ['active', 'suspended', 'archived'], default: 'active' },
  mustChangePassword: { type: Boolean, default: false },
  authVersion: { type: Number, default: 0 },
  roleIds: [{ type: Schema.Types.ObjectId, ref: 'Role', required: true }],
  lastLoginAt: Date
}, { timestamps: true });

export const User = model('User', userSchema);
