import { Schema } from 'mongoose';
import { model } from '../config/school.js';
import { AbsenceNotificationPolicy } from '../models/AbsenceNotificationPolicy.js';

export const categories = [
  'assignment',
  'results',
  'payment',
  'timetable',
] as const;
export const personalCategories = [...categories, 'attendance'] as const;
export const Preferences = model(
  'AlertPreference',
  new Schema(
    {
      _id: { type: String, required: true },
      muted: [{ type: String, enum: personalCategories }],
      revision: { type: Number, required: true },
    },
    { timestamps: true },
  ),
);

export async function preferences(userId: string) {
  const [school, personal, attendance] = await Promise.all([
    Preferences.findById('school').lean(),
    Preferences.findById(userId).lean(),
    AbsenceNotificationPolicy.findById('absence-notifications').lean(),
  ]);
  return {
    school: { revision: school?.revision ?? 0, muted: school?.muted ?? [] },
    personal: {
      revision: personal?.revision ?? 0,
      muted: personal?.muted ?? [],
    },
    attendanceEnabled: !!(attendance?.enabled && attendance.channels?.inApp),
  };
}

export async function mutedRecipients(category: string, ids: string[]) {
  if (!ids.length) return new Set<string>();
  const muted = await Preferences.find({
    _id: { $in: ids },
    muted: category,
  }).distinct('_id');
  return new Set(muted);
}
