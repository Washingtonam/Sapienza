import { finishSavedAttempts } from '../services/cbt-marks.js';
import inbox from './inbox.js';
import { schoolInsights } from '../services/school-insights.js';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { SchoolClass } from '../models/Class.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { CbtAttempt } from '../models/CbtAttempt.js';
import { Invoice } from '../models/Invoice.js';
import { Notification } from '../models/Notification.js';
import { AbsenceNotificationPolicy } from '../models/AbsenceNotificationPolicy.js';
import { NotificationDelivery } from '../models/NotificationDelivery.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { MaintenanceRequest } from '../models/MaintenanceRequest.js';
import { StaffClockRecord } from '../models/StaffClockRecord.js';
import { AdmissionsInquiry } from '../models/AdmissionsInquiry.js';
import { Student } from '../models/Student.js';
import { User } from '../models/User.js';
import { formatAttendanceReportRecord } from '../services/attendance-report.js';
import { createNotification } from '../services/notifications.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);
router.use('/inbox', inbox);

const notificationInput = z.object({ recipientId: z.string(), type: z.string().min(1), title: z.string().min(1), message: z.string().min(1), data: z.unknown().optional() });
const absenceNotificationPolicyInput = z.object({
  enabled: z.boolean(),
  channels: z.object({ inApp: z.boolean(), email: z.boolean(), sms: z.boolean() })
});

function csvEscape(value: unknown) {
  const rawText = value === null || value === undefined ? '' : String(value);
  const text = /^[\t\r ]*[=+\-@]/.test(rawText) ? `'${rawText}` : rawText;
  return `"${text.replaceAll('"', '""')}"`;
}

function csvResponse(response: import('express').Response, filename: string, headers: string[], rows: unknown[][]) {
  const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
  response.setHeader('Content-Type', 'text/csv; charset=utf-8');
  response.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  response.send(`\uFEFF${csv}`);
}

const attendanceReportFilters = z.object({
  classId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  section: z.string().trim().min(1).max(80).optional(),
  date: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((date) => {
      const parsed = new Date(`${date}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
    })
    .optional(),
  status: z.enum(['all', 'present', 'absent', 'late', 'excused']).default('all')
});

async function loadAttendanceReport(filter: Record<string, unknown>, limit?: number) {
  let query = AttendanceRecord.find(filter)
    .populate<{ studentId: { admissionNumber: string; userId: { firstName: string; middleName?: string; lastName: string } } | null }>({
      path: 'studentId',
      select: 'admissionNumber userId',
      populate: { path: 'userId', select: 'firstName middleName lastName' }
    })
    .populate<{ classId: { name: string; level: string } | null }>('classId', 'name level section arm')
    .populate<{ subjectId: { name: string; code: string } | null }>('subjectId', 'name code')
    .sort({ date: -1, createdAt: -1 });
  if (limit) query = query.limit(limit);
  const records = await query.lean();
  return records.map(formatAttendanceReportRecord);
}

async function attendanceFilterFromQuery(query: unknown) {
  const parsed = attendanceReportFilters.safeParse(query);
  if (!parsed.success) return parsed;
  const filter: Record<string, unknown> = {};
  const { section, classId } = parsed.data;
  if (section) {
    const classes = await SchoolClass.find({ section, ...(classId ? { _id: classId } : {}) }).select('_id').lean();
    filter.classId = { $in: classes.map(item => item._id) };
  } else if (classId) filter.classId = classId;
  if (parsed.data.status !== 'all') filter.status = parsed.data.status;
  if (parsed.data.date) {
    const start = new Date(`${parsed.data.date}T00:00:00.000Z`);
    filter.date = { $gte: start, $lt: new Date(start.getTime() + 86400000) };
  }
  return { success: true as const, data: { filters: parsed.data, filter } };
}

router.get('/notifications', async (request: AuthenticatedRequest, response, next) => {
  try {
    const unreadOnly = request.query.unread === 'true';
    const filter = { recipientId: request.user!.id, ...(unreadOnly ? { readAt: { $exists: false } } : {}) };
    response.json({ notifications: await Notification.find(filter).sort({ createdAt: -1 }).limit(100).lean() });
  } catch (error) { next(error); }
});

router.patch('/notifications/:id/read', async (request: AuthenticatedRequest, response, next) => {
  try {
    const notification = await Notification.findOneAndUpdate({ _id: request.params.id, recipientId: request.user!.id }, { readAt: new Date() }, { new: true }).lean();
    if (!notification) { response.status(404).json({ error: 'Notification not found' }); return; }
    response.json({ notification });
  } catch (error) { next(error); }
});

router.get('/absence-notifications', requirePermission('attendance:notifications:manage'), async (_request, response, next) => {
  try {
    const policy = await AbsenceNotificationPolicy.findById('absence-notifications').lean();
    response.json({ policy: policy ?? { enabled: false, channels: { inApp: true, email: false, sms: false } } });
  } catch (error) { next(error); }
});

router.put('/absence-notifications', requirePermission('attendance:notifications:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = absenceNotificationPolicyInput.parse(request.body);
    const policy = await AbsenceNotificationPolicy.findOneAndUpdate(
      { _id: 'absence-notifications' },
      { ...input, updatedBy: request.user!.id },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await writeAuditLog({ request, actorId: request.user!.id, action: 'absence_notification_policy.updated', entityType: 'AbsenceNotificationPolicy', entityId: policy!.id, after: input });
    response.json({ policy });
  } catch (error) { next(error); }
});

router.get('/absence-notifications/deliveries', requirePermission('attendance:notifications:manage'), async (request, response, next) => {
  try {
    const limit = z.coerce.number().int().min(1).max(200).default(100).parse(request.query.limit);
    const deliveries = await NotificationDelivery.find()
      .select('studentId recipientId triggeredBy channel status outcome attemptedAt createdAt')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    response.json({ deliveries });
  } catch (error) { next(error); }
});

router.post('/notifications', requirePermission('users:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = notificationInput.parse(request.body);
    const recipient = await User.findById(input.recipientId).select('_id');
    if (!recipient) { response.status(404).json({ error: 'Recipient not found' }); return; }
    response.status(201).json({ notification: await createNotification(input) });
  } catch (error) { next(error); }
});

router.get('/school-insights', requirePermission('reports:read'), async (request: AuthenticatedRequest, response, next) => {
  try { response.json(await schoolInsights(request.user!)); } catch (error) { next(error); }
});

router.get('/dashboard', requirePermission('reports:read'), async (_request, response, next) => {
  try {
    const approvedInvoiceFilter = {
      $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }]
    };
    await finishSavedAttempts({});
    const [students, attendance, invoices, payments, attempts, openSupportTickets, openMaintenanceRequests, clockedInStaff, newAdmissionsInquiries] = await Promise.all([
      Student.countDocuments({ enrollmentStatus: 'active' }),
      AttendanceRecord.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Invoice.aggregate([{ $match: approvedInvoiceFilter }, { $group: { _id: '$status', count: { $sum: 1 }, balance: { $sum: '$balance' } } }]),
      Invoice.aggregate([{ $match: approvedInvoiceFilter }, { $group: { _id: null, billed: { $sum: '$amount' }, collected: { $sum: '$amountPaid' }, outstanding: { $sum: '$balance' } } }]),
      CbtAttempt.aggregate([{ $match: { status: { $in: ['submitted', 'expired'] } } }, { $group: { _id: null, attempts: { $sum: 1 }, averagePercentage: { $avg: '$percentage' } } }]),
      SupportTicket.countDocuments({ status: { $ne: 'resolved' } }),
      MaintenanceRequest.countDocuments({ status: { $in: ['submitted', 'approved', 'in_progress'] } }),
      StaffClockRecord.countDocuments({ clockOutAt: { $exists: false } }),
      AdmissionsInquiry.countDocuments({ status: 'new' })
    ]);
    response.json({ students, attendance, invoices, finance: payments[0] ?? { billed: 0, collected: 0, outstanding: 0 }, cbt: attempts[0] ?? { attempts: 0, averagePercentage: 0 }, support: { openTickets: openSupportTickets }, maintenance: { openRequests: openMaintenanceRequests }, staff: { currentlyClockedIn: clockedInStaff }, admissions: { newInquiries: newAdmissionsInquiries } });
  } catch (error) { next(error); }
});

router.get('/attendance-classes', requirePermission('reports:read'), async (_request, response, next) => {
  try {
    const classes = await SchoolClass.find().select('name section level arm schoolYearId')
      .populate('schoolYearId', 'name status').lean();
    response.json({ classes: classes.filter(item => item.schoolYearId) });
  } catch (error) { next(error); }
});

router.get('/attendance-report', requirePermission('reports:read'), async (request, response, next) => {
  try {
    const parsed = await attendanceFilterFromQuery(request.query);
    if (!parsed.success) { response.status(400).json({ error: 'Check the attendance date, status, section and class' }); return; }
    const records = await loadAttendanceReport(parsed.data.filter, 1001);
    response.json({
      filters: parsed.data.filters,
      records: records.slice(0, 1000),
      truncated: records.length > 1000
    });
  } catch (error) { next(error); }
});

router.get('/exports/attendance.csv', requirePermission('reports:read'), async (request, response, next) => {
  try {
    const parsed = await attendanceFilterFromQuery(request.query);
    if (!parsed.success) { response.status(400).json({ error: 'Check the attendance date, status, section and class' }); return; }
    const records = await loadAttendanceReport(parsed.data.filter);
    csvResponse(response, 'attendance.csv', ['Student', 'Admission number', 'Date', 'Recorded at (UTC)', 'Status', 'Class', 'Subject'], records.map((record) => [
      record.studentName,
      record.admissionNumber,
      record.date,
      record.recordedAt,
      record.status,
      record.className,
      record.subjectName
    ]));
  } catch (error) { next(error); }
});

router.get('/exports/invoices.csv', requirePermission('reports:read'), async (_request, response, next) => {
  try {
    const invoices = await Invoice.find().lean();
    csvResponse(response, 'invoices.csv', ['Invoice', 'Student', 'Amount', 'Paid', 'Balance', 'Status', 'Due date'], invoices.map((invoice) => [invoice._id, invoice.studentId, invoice.amount, invoice.amountPaid, invoice.balance, invoice.status, invoice.dueDate.toISOString()]));
  } catch (error) { next(error); }
});

router.get('/exports/cbt-results.csv', requirePermission('reports:read'), async (_request, response, next) => {
  try {
    await finishSavedAttempts({});
    const attempts = await CbtAttempt.find({ status: { $in: ['submitted', 'expired'] } }).lean();
    csvResponse(response, 'cbt-results.csv', ['Exam', 'Student', 'Score', 'Maximum', 'Percentage', 'Status'], attempts.map((attempt) => [attempt.examId, attempt.studentId, attempt.score, attempt.maxScore, attempt.percentage, attempt.status]));
  } catch (error) { next(error); }
});

export default router;
