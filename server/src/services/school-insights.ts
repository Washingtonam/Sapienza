import { currentSchool } from '../config/school.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { Staff } from '../models/Staff.js';
import { Role } from '../models/Role.js';
import { Term } from '../models/Term.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { AuditLog } from '../models/AuditLog.js';
import { Payment } from '../models/Payment.js';
import { Invoice } from '../models/Invoice.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { Student } from '../models/Student.js';
import { ReportCard } from '../models/ReportCard.js';
import { SchoolClass } from '../models/Class.js';
import { Notice } from '../models/Notice.js';
import { hasEffectivePermission } from '../middleware/auth.js';
import type { AuthenticatedUser, Permission } from '../types/auth.js';

export async function schoolInsights(user: AuthenticatedUser) {
  const roles = await Role.find({ _id: { $in: user.roleIds } })
    .select('permissions')
    .lean();
  const can = (p: Permission) =>
    roles.some((r) =>
      hasEffectivePermission(r.permissions, p, user.permissionCeiling),
    );
  const now = new Date();
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Lagos',
  }).format(now);
  const midnight = new Date(day + 'T00:00:00+01:00');
  const date = new Date(day);
  const since = new Date(+midnight - 365 * 86400000);
  const finance = can('finance:read');
  const records = can('records:schoolwide') && can('records:read');
  const approved = {
    $or: [
      { approvalStatus: 'approved' },
      { approvalStatus: { $exists: false } },
    ],
    balance: { $gt: 0 },
  };
  const [
    year,
    staff,
    events,
    activity,
    invoices,
    payments,
    overdue,
    deadlines,
    receipts,
    enrolments,
    hires,
    attendance,
  ] = await Promise.all([
    SchoolYear.findOne({ status: 'active' })
      .sort({ startsAt: -1 })
      .select('name')
      .lean(),
    can('users:read')
      ? Staff.countDocuments({ employmentStatus: 'active' })
      : undefined,
    can('content:manage')
      ? Notice.find({ status: 'published', publishAt: { $gt: now } })
          .sort({ publishAt: 1 })
          .limit(4)
          .select('title publishAt')
          .lean()
      : undefined,
    can('audit:read')
      ? AuditLog.find()
          .sort({ createdAt: -1 })
          .limit(5)
          .select('action createdAt')
          .lean()
      : undefined,
    finance && can('finance:invoice:approve')
      ? Invoice.countDocuments({ approvalStatus: 'pending' })
      : undefined,
    finance && can('finance:payment:approve')
      ? Payment.countDocuments({ approvalStatus: 'pending' })
      : undefined,
    finance
      ? Invoice.aggregate([
          { $match: { ...approved, dueDate: { $lt: midnight } } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              amount: { $sum: '$balance' },
              oldest: { $min: '$dueDate' },
            },
          },
        ])
      : undefined,
    finance
      ? Invoice.aggregate([
          { $match: { ...approved, dueDate: { $gte: midnight } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: '$dueDate',
                  format: '%Y-%m-%d',
                  timezone: 'Africa/Lagos',
                },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          { $limit: 4 },
        ])
      : undefined,
    finance
      ? Payment.aggregate([
          {
            $match: {
              status: 'successful',
              paidAt: { $gte: since, $lte: now },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: '$paidAt',
                  format: '%Y-%m-%d',
                  timezone: 'Africa/Lagos',
                },
              },
              value: { $sum: '$amount' },
            },
          },
        ])
      : undefined,
    can('academics:read')
      ? Student.aggregate([
          { $match: { admissionDate: { $gte: since, $lte: now } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: '$admissionDate',
                  format: '%Y-%m-%d',
                  timezone: 'Africa/Lagos',
                },
              },
              value: { $sum: 1 },
            },
          },
        ])
      : undefined,
    can('users:read')
      ? Staff.aggregate([
          { $match: { hireDate: { $gte: since, $lte: now } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: '$hireDate',
                  format: '%Y-%m-%d',
                  timezone: 'Africa/Lagos',
                },
              },
              value: { $sum: 1 },
            },
          },
        ])
      : undefined,
    records
      ? AttendanceRecord.aggregate([
          {
            $match: {
              subjectId: null,
              date: {
                $gte: new Date(+date - 365 * 86400000),
                $lt: new Date(+date + 86400000),
              },
            },
          },
          {
            $group: {
              _id: { $dateToString: { date: '$date', format: '%Y-%m-%d' } },
              total: { $sum: 1 },
              value: {
                $sum: {
                  $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0],
                },
              },
            },
          },
        ])
      : undefined,
  ]);
  const terms = year
    ? await Term.find({ schoolYearId: year._id })
        .sort({ order: 1 })
        .select('name startsAt endsAt')
        .lean()
    : [];
  const term = terms.find(
    (t) => t.startsAt && t.endsAt && t.startsAt <= now && t.endsAt >= midnight,
  );
  const [unassigned, termFees] = await Promise.all([
    year && can('academics:manage')
      ? SchoolClass.countDocuments({
          schoolYearId: year._id,
          classTeacherId: null,
        })
      : undefined,
    year && term && finance
      ? FeeStructure.aggregate([
          { $match: { schoolYearId: year._id, termId: term._id } },
          {
            $lookup: {
              from: Invoice.collection.name,
              localField: '_id',
              foreignField: 'feeStructureId',
              as: 'bill',
            },
          },
          { $unwind: '$bill' },
          {
            $match: {
              $or: [
                { 'bill.approvalStatus': 'approved' },
                { 'bill.approvalStatus': { $exists: false } },
              ],
            },
          },
          {
            $group: {
              _id: null,
              billed: { $sum: '$bill.amount' },
              collected: { $sum: '$bill.amountPaid' },
              outstanding: { $sum: '$bill.balance' },
            },
          },
          { $project: { _id: 0 } },
        ])
      : undefined,
  ]);
  const performance =
    records && can('records:publish') && year && term
      ? await ReportCard.aggregate([
          { $match: { schoolYearId: year._id, term: term.name } },
          {
            $group: {
              _id: '$classId',
              published: { $sum: { $cond: ['$publishedAt', 1, 0] } },
              drafts: { $sum: { $cond: ['$publishedAt', 0, 1] } },
              average: { $avg: { $cond: ['$publishedAt', '$average', null] } },
            },
          },
          {
            $lookup: {
              from: SchoolClass.collection.name,
              localField: '_id',
              foreignField: '_id',
              as: 'schoolClass',
            },
          },
          {
            $project: {
              name: { $arrayElemAt: ['$schoolClass.name', 0] },
              published: 1,
              drafts: 1,
              average: 1,
            },
          },
        ])
      : undefined;
  return {
    day,
    code: currentSchool().code,
    year: year?.name,
    unassigned,
    termFees: termFees
      ? (termFees[0] ?? { billed: 0, collected: 0, outstanding: 0 })
      : undefined,
    hires,
    term,
    terms,
    staff,
    events,
    activity,
    invoices,
    payments,
    overdue: overdue?.[0],
    deadlines,
    receipts,
    enrolments,
    attendance,
    performance,
  };
}
