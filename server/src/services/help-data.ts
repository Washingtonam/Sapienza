import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { SchoolClass } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { getTeacherScope } from './teacher-access.js';

export type HelpDataResult = {
  answer: string;
  source: { title: string; href: string };
};

function utcMonthRange(now: Date) {
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    label: now.toISOString().slice(0, 7)
  };
}

function attendanceQuestion(question: string) {
  return /\b(?:how many|number of|count of)\b.{0,50}\b(?:absent|absence|absences)\b/i.test(question)
    || /\b(?:absent students|absence count)\b.{0,30}\b(?:today|now)\b/i.test(question);
}

function outstandingFeesQuestion(question: string) {
  return /\b(?:unpaid|outstanding|overdue)\b.{0,40}\b(?:fees|invoices|balance)\b/i.test(question)
    || /\b(?:fees|invoices|balance)\b.{0,40}\b(?:unpaid|outstanding|overdue)\b/i.test(question);
}

function collectedPaymentsQuestion(question: string) {
  return /\b(?:how much|total|amount)\b.{0,60}\b(?:collect(?:ed)?|receiv(?:ed|e))\b.{0,30}\b(?:this month|month)\b/i.test(question)
    || /\b(?:collect(?:ed)?|receiv(?:ed|e))\b.{0,60}\b(?:this month|month)\b/i.test(question);
}

export function isSchoolDataQuestion(question: string) {
  const hasDataTopic = /\b(?:student|pupil|teacher|staff|parent|guardian|attendance|absent|fee|fees|invoice|payment|collected|revenue|health|medical|grade|score|record|report)\b/i.test(question);
  const requestsData = /\b(?:how many|how much|who|which|find|search|show me|list|total|outstanding|unpaid|collected|why|status of)\b/i.test(question);
  return hasDataTopic && requestsData;
}

export async function answerSchoolDataQuestion(input: {
  question: string;
  roleNames: string[];
  permissions: string[];
  userId: string;
  now?: Date;
}): Promise<HelpDataResult | undefined> {
  if (attendanceQuestion(input.question)) {
    if (!input.permissions.includes('records:read')) return undefined;
    const schoolwide = input.permissions.includes('records:schoolwide');
    const isTeacher = input.roleNames.includes('teacher');
    if (!schoolwide && !isTeacher) return undefined;
    const isAdmin = input.roleNames.includes('admin') || input.roleNames.includes('super_admin');
    const hasStaffDestination = input.roleNames.includes('teacher') || input.roleNames.includes('head_teacher');
    if (!isAdmin && !hasStaffDestination) return undefined;

    const date = (input.now ?? new Date()).toISOString().slice(0, 10);
    const start = new Date(`${date}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 86400000);
    const scope = isTeacher && !schoolwide ? await getTeacherScope(input.userId) : null;
    const classes = await SchoolClass.find(scope ? { _id: { $in: scope.classTeacherClassIds } } : {})
      .select('_id')
      .lean();
    const classIds = classes.map((schoolClass) => schoolClass._id);
    const students = classIds.length
      ? await Student.find({ classId: { $in: classIds }, enrollmentStatus: 'active' }).select('_id').lean()
      : [];
    const studentIds = students.map((student) => student._id);
    const statusCounts = studentIds.length
      ? await AttendanceRecord.aggregate([
        { $match: { studentId: { $in: studentIds }, subjectId: null, date: { $gte: start, $lt: end } } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ])
      : [];
    const absent = statusCounts.find((item) => item._id === 'absent')?.count ?? 0;
    const verb = absent === 1 ? 'was' : 'were';
    const source = isAdmin
      ? { title: 'Attendance pulse', href: '/admin/attendance' }
      : { title: 'Attendance pulse', href: '/staff/attendance-command' };
    return {
      answer: `${absent} student${absent === 1 ? '' : 's'} ${verb} marked absent on ${date} UTC. This count is limited to your authorized attendance scope.`,
      source
    };
  }

  if (outstandingFeesQuestion(input.question)) {
    if (!input.permissions.some((permission) => ['finance:read', 'finance:manage'].includes(permission))) return undefined;
    const href = input.roleNames.includes('admin') || input.roleNames.includes('super_admin')
      ? '/admin/finance/invoices'
      : input.roleNames.includes('bursar')
        ? '/bursar/invoices'
        : undefined;
    if (!href) return undefined;

    const [summary] = await Invoice.aggregate([
      {
        $match: {
          balance: { $gt: 0 },
          $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }]
        }
      },
      { $group: { _id: null, count: { $sum: 1 }, outstanding: { $sum: '$balance' } } }
    ]);
    const count = summary?.count ?? 0;
    const outstanding = summary?.outstanding ?? 0;
    return {
      answer: `${count} approved invoice${count === 1 ? '' : 's'} have an outstanding balance, totaling NGN ${Number(outstanding).toFixed(2)}. Pending and rejected invoices are excluded.`,
      source: { title: 'Finance invoices', href }
    };
  }

  if (collectedPaymentsQuestion(input.question)) {
    if (!input.permissions.some((permission) => ['finance:read', 'finance:manage'].includes(permission))) return undefined;
    const href = input.roleNames.includes('admin') || input.roleNames.includes('super_admin')
      ? '/admin/finance/payments'
      : input.roleNames.includes('bursar')
        ? '/bursar/payments'
        : undefined;
    if (!href) return undefined;

    const { start, end, label } = utcMonthRange(input.now ?? new Date());
    const [summary] = await Payment.aggregate([
      {
        $match: {
          status: 'successful',
          paidAt: { $gte: start, $lt: end },
          $or: [
            { approvalStatus: { $in: ['approved', 'not_required'] } },
            { approvalStatus: { $exists: false } }
          ]
        }
      },
      { $group: { _id: null, count: { $sum: 1 }, collected: { $sum: '$amount' } } }
    ]);
    const count = summary?.count ?? 0;
    const collected = summary?.collected ?? 0;
    return {
      answer: `${count} approved payment${count === 1 ? '' : 's'} totaling NGN ${Number(collected).toFixed(2)} were recorded for ${label} UTC.`,
      source: { title: 'Finance payments', href }
    };
  }

  return undefined;
}
