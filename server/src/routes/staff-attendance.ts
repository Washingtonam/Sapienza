import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { Staff } from '../models/Staff.js';
import { StaffClockRecord } from '../models/StaffClockRecord.js';
import { SchoolSettings } from '../models/SchoolSettings.js';
import { writeAuditLog } from '../services/audit.js';
import { defaultStaffClockSettings, getStaffClockSettings } from '../services/staff-auto-clock-out.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);
const clockSettingsInput = z.object({
  enabled: z.boolean(),
  autoClockOutTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timeZone: z.string().trim().min(1).max(64).refine((value) => {
    try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return true; }
    catch { return false; }
  }, 'Provide a valid IANA timezone')
});

router.get('/settings', requirePermission(['staff:clock', 'staff:clock:manage']), async (_request, response, next) => {
  try { response.json({ settings: await getStaffClockSettings() }); }
  catch (error) { next(error); }
});

router.put('/settings', requirePermission('staff:clock:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = clockSettingsInput.parse(request.body);
    const settings = await SchoolSettings.findOneAndUpdate(
      { status: 'published' },
      {
        $set: {
          staffClockEnabled: input.enabled,
          staffClockAutoOutTime: input.autoClockOutTime,
          staffClockTimeZone: input.timeZone
        },
        $setOnInsert: { status: 'published' }
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    const savedSettings = {
      enabled: settings.staffClockEnabled ?? defaultStaffClockSettings.enabled,
      autoClockOutTime: settings.staffClockAutoOutTime ?? defaultStaffClockSettings.autoClockOutTime,
      timeZone: settings.staffClockTimeZone ?? defaultStaffClockSettings.timeZone
    };
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'staff_clock.settings_updated',
      entityType: 'SchoolSettings',
      entityId: settings.id,
      after: savedSettings
    });
    response.json({ settings: savedSettings });
  } catch (error) { next(error); }
});

router.get('/me', requirePermission('staff:clock'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const [activeShift, recentShifts] = await Promise.all([
      StaffClockRecord.findOne({ userId: request.user!.id, isActive: true }).sort({ clockInAt: -1 }).lean(),
      StaffClockRecord.find({ userId: request.user!.id }).sort({ clockInAt: -1 }).limit(30).lean()
    ]);
    response.json({ activeShift, recentShifts });
  } catch (error) { next(error); }
});

router.post('/clock-in', requirePermission('staff:clock'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const settings = await getStaffClockSettings();
    if (!settings.enabled) {
      response.status(403).json({ error: 'Staff clock-in is currently paused by a school administrator' });
      return;
    }
    const userId = request.user!.id;
    const staff = await Staff.findOne({ userId }).select('_id employmentStatus').lean();
    if (staff && staff.employmentStatus !== 'active') {
      response.status(403).json({ error: 'Only active staff can clock in' });
      return;
    }
    const record = await StaffClockRecord.create({ userId, ...(staff ? { staffId: staff._id } : {}), clockInAt: new Date(), isActive: true });
    await writeAuditLog({ request, actorId: userId, action: 'staff.clocked_in', entityType: 'StaffClockRecord', entityId: record.id, after: { clockInAt: record.clockInAt } });
    response.status(201).json({ record });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      response.status(409).json({ error: 'You are already clocked in. Clock out before starting another shift.' });
      return;
    }
    next(error);
  }
});

router.post('/clock-out', requirePermission('staff:clock'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const userId = request.user!.id;
    const before = await StaffClockRecord.findOne({ userId, isActive: true }).sort({ clockInAt: -1 }).lean();
    if (!before) {
      response.status(409).json({ error: 'There is no active shift to clock out from' });
      return;
    }
    const record = await StaffClockRecord.findOneAndUpdate(
      { _id: before._id, userId, isActive: true },
      { $set: { clockOutAt: new Date(), isActive: false } },
      { new: true, runValidators: true }
    );
    if (!record) {
      response.status(409).json({ error: 'This shift was already closed' });
      return;
    }
    await writeAuditLog({ request, actorId: userId, action: 'staff.clocked_out', entityType: 'StaffClockRecord', entityId: record.id, before: { clockInAt: before.clockInAt, clockOutAt: before.clockOutAt }, after: { clockInAt: record.clockInAt, clockOutAt: record.clockOutAt } });
    response.json({ record });
  } catch (error) { next(error); }
});

router.get('/recent', requirePermission('staff:attendance:read'), async (request, response, next) => {
  try {
    const hours = z.coerce.number().int().min(1).max(168).default(24).parse(request.query.hours);
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);
    const records = await StaffClockRecord.find({
      $or: [{ isActive: true }, { clockInAt: { $gte: since } }]
    })
      .populate('userId', 'firstName lastName email')
      .populate('staffId', 'employeeNumber jobTitle department')
      .sort({ clockInAt: -1 })
      .limit(500)
      .lean();
    response.json({
      since,
      records,
      currentlyClockedIn: records.filter((record) => record.isActive).length
    });
  } catch (error) { next(error); }
});

export default router;
