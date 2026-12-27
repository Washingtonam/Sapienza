import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const absenceNotificationPolicySchema = new Schema({
  _id: { type: String, required: true },
  enabled: { type: Boolean, default: false },
  channels: {
    inApp: { type: Boolean, default: true },
    email: { type: Boolean, default: false },
    sms: { type: Boolean, default: false }
  },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true, versionKey: false });

export const AbsenceNotificationPolicy = model('AbsenceNotificationPolicy', absenceNotificationPolicySchema);
