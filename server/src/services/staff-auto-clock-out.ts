import { AuditLog } from '../models/AuditLog.js';
import { SchoolSettings } from '../models/SchoolSettings.js';
import { StaffClockRecord } from '../models/StaffClockRecord.js';

export type StaffClockSettings = {
  enabled: boolean;
  autoClockOutTime: string;
  timeZone: string;
};

export const defaultStaffClockSettings: StaffClockSettings = {
  enabled: true,
  autoClockOutTime: '18:00',
  timeZone: 'Africa/Lagos'
};

export async function getStaffClockSettings(): Promise<StaffClockSettings> {
  const saved = await SchoolSettings.findOne({ status: 'published' })
    .select('staffClockEnabled staffClockAutoOutTime staffClockTimeZone')
    .lean();
  return {
    enabled: saved?.staffClockEnabled ?? defaultStaffClockSettings.enabled,
    autoClockOutTime: saved?.staffClockAutoOutTime ?? defaultStaffClockSettings.autoClockOutTime,
    timeZone: saved?.staffClockTimeZone ?? defaultStaffClockSettings.timeZone
  };
}

function localDateParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day)
  };
}

function localClockParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    hour: Number(values.hour),
    minute: Number(values.minute)
  };
}

export function schoolTimeToUtc(date: Date, localTime: string, timeZone: string) {
  const dateParts = localDateParts(date, timeZone);
  return schoolDateTimeToUtc(dateParts, localTime, timeZone);
}

function schoolDateTimeToUtc(dateParts: { year: number; month: number; day: number }, localTime: string, timeZone: string) {
  const [hour, minute] = localTime.split(':').map(Number);
  const desiredUtcValue = Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day, hour, minute);
  let candidate = desiredUtcValue;
  for (let attempt = 0; attempt < 3; attempt++) {
    const localDate = localDateParts(new Date(candidate), timeZone);
    const localClock = localClockParts(new Date(candidate), timeZone);
    const displayedAsUtc = Date.UTC(localDate.year, localDate.month - 1, localDate.day, localClock.hour, localClock.minute);
    const adjusted = desiredUtcValue - (displayedAsUtc - candidate);
    if (adjusted === candidate) break;
    candidate = adjusted;
  }
  return new Date(candidate);
}

export function staffShiftAutoClockOutAt(clockInAt: Date, localTime: string, timeZone: string) {
  const firstCutoff = schoolTimeToUtc(clockInAt, localTime, timeZone);
  if (clockInAt <= firstCutoff) return firstCutoff;
  const localStartDate = localDateParts(clockInAt, timeZone);
  const nextDate = new Date(Date.UTC(localStartDate.year, localStartDate.month - 1, localStartDate.day + 1));
  return schoolDateTimeToUtc({
    year: nextDate.getUTCFullYear(),
    month: nextDate.getUTCMonth() + 1,
    day: nextDate.getUTCDate()
  }, localTime, timeZone);
}

export async function autoClockOutStaffShifts(now = new Date()) {
  const settings = await getStaffClockSettings();
  const activeShifts = await StaffClockRecord.find({ isActive: true })
    .select('_id clockInAt')
    .lean();
  let closedCount = 0;
  for (const shift of activeShifts) {
    const cutoff = staffShiftAutoClockOutAt(shift.clockInAt, settings.autoClockOutTime, settings.timeZone);
    if (now < cutoff) continue;
    const closed = await StaffClockRecord.findOneAndUpdate(
      { _id: shift._id, isActive: true },
      { $set: { clockOutAt: cutoff, isActive: false } },
      { new: true, runValidators: true }
    ).lean();
    if (!closed) continue;
    await AuditLog.create({
      action: 'staff.auto_clocked_out',
      entityType: 'StaffClockRecord',
      entityId: String(shift._id),
      before: { clockInAt: shift.clockInAt, isActive: true },
      after: { clockOutAt: cutoff, isActive: false, reason: 'scheduled_auto_clock_out' }
    });
    closedCount++;
  }
  return closedCount;
}
