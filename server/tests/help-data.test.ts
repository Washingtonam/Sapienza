import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/AttendanceRecord.js', () => ({ AttendanceRecord: { aggregate: vi.fn() } }));
vi.mock('../src/models/Invoice.js', () => ({ Invoice: { aggregate: vi.fn() } }));
vi.mock('../src/models/Payment.js', () => ({ Payment: { aggregate: vi.fn() } }));
vi.mock('../src/models/Class.js', () => ({ SchoolClass: { find: vi.fn() } }));
vi.mock('../src/models/Student.js', () => ({ Student: { find: vi.fn() } }));
vi.mock('../src/services/teacher-access.js', () => ({ getTeacherScope: vi.fn() }));

import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { SchoolClass } from '../src/models/Class.js';
import { Student } from '../src/models/Student.js';
import { getTeacherScope } from '../src/services/teacher-access.js';
import { answerSchoolDataQuestion } from '../src/services/help-data.js';

function queryResult<T>(value: T) {
  const query = {
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(value)
  };
  return query;
}

describe('read-only help data answers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('limits teacher attendance counts to class-teacher scope and returns aggregates only', async () => {
    vi.mocked(getTeacherScope).mockResolvedValue({
      classTeacherClassIds: ['class-a'],
      assignments: []
    });
    vi.mocked(SchoolClass.find).mockReturnValue(queryResult([{ _id: 'class-a' }]) as never);
    vi.mocked(Student.find).mockReturnValue(queryResult([{ _id: 'student-a' }]) as never);
    vi.mocked(AttendanceRecord.aggregate).mockResolvedValue([{ _id: 'absent', count: 1 }] as never);

    const result = await answerSchoolDataQuestion({
      question: 'How many students were absent today?',
      roleNames: ['teacher'],
      permissions: ['records:read'],
      userId: 'authenticated-teacher-id',
      now: new Date('2025-01-02T12:00:00.000Z')
    });

    expect(result?.answer).toContain('1 student was marked absent on 2025-01-02 UTC');
    expect(result?.answer).not.toContain('student-a');
    expect(SchoolClass.find).toHaveBeenCalledWith({ _id: { $in: ['class-a'] } });
    expect(Student.find).toHaveBeenCalledWith({ classId: { $in: ['class-a'] }, enrollmentStatus: 'active' });
    expect(AttendanceRecord.aggregate).toHaveBeenCalledWith([
      { $match: { studentId: { $in: ['student-a'] }, subjectId: null, date: { $gte: new Date('2025-01-02T00:00:00.000Z'), $lt: new Date('2025-01-03T00:00:00.000Z') } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
  });

  it('does not query attendance for users without the verified read permission', async () => {
    const result = await answerSchoolDataQuestion({
      question: 'How many students were absent today?',
      roleNames: ['teacher'],
      permissions: [],
      userId: 'authenticated-teacher-id'
    });

    expect(result).toBeUndefined();
    expect(AttendanceRecord.aggregate).not.toHaveBeenCalled();
    expect(SchoolClass.find).not.toHaveBeenCalled();
    expect(Student.find).not.toHaveBeenCalled();
  });

  it('does not create a navigation destination for an unrecognized role', async () => {
    const result = await answerSchoolDataQuestion({
      question: 'How many students were absent today?',
      roleNames: ['custom_operator'],
      permissions: ['records:read', 'records:schoolwide'],
      userId: 'authenticated-custom-id'
    });

    expect(result).toBeUndefined();
    expect(SchoolClass.find).not.toHaveBeenCalled();
    expect(AttendanceRecord.aggregate).not.toHaveBeenCalled();
  });

  it('returns only permitted finance aggregates and excludes unapproved payment records', async () => {
    vi.mocked(Payment.aggregate).mockResolvedValue([{ count: 3, collected: 450 }] as never);

    const result = await answerSchoolDataQuestion({
      question: 'How much did we collect this month?',
      roleNames: ['bursar'],
      permissions: ['finance:read'],
      userId: 'authenticated-bursar-id',
      now: new Date('2025-01-02T12:00:00.000Z')
    });

    expect(result?.answer).toContain('3 approved payments totaling NGN 450.00');
    expect(result?.answer).toContain('for 2025-01 UTC');
    expect(result?.source.href).toBe('/bursar/payments');
    expect(Payment.aggregate).toHaveBeenCalledWith([
      { $match: {
        status: 'successful',
        paidAt: { $gte: new Date('2025-01-01T00:00:00.000Z'), $lt: new Date('2025-02-01T00:00:00.000Z') },
        $or: [{ approvalStatus: { $in: ['approved', 'not_required'] } }, { approvalStatus: { $exists: false } }]
      } },
      { $group: { _id: null, count: { $sum: 1 }, collected: { $sum: '$amount' } } }
    ]);
  });

  it('counts outstanding approved invoices without returning student records', async () => {
    vi.mocked(Invoice.aggregate).mockResolvedValue([{ count: 2, outstanding: 1250 }] as never);

    const result = await answerSchoolDataQuestion({
      question: 'How much is outstanding on invoices?',
      roleNames: ['bursar'],
      permissions: ['finance:read'],
      userId: 'authenticated-bursar-id'
    });

    expect(result?.answer).toContain('2 approved invoices have an outstanding balance, totaling NGN 1250.00');
    expect(result?.source.href).toBe('/bursar/invoices');
    expect(Invoice.aggregate).toHaveBeenCalledWith([
      { $match: { balance: { $gt: 0 }, $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }] } },
      { $group: { _id: null, count: { $sum: 1 }, outstanding: { $sum: '$balance' } } }
    ]);
  });

  it('does not retrieve finance data for a user without finance read access', async () => {
    const result = await answerSchoolDataQuestion({
      question: 'How much did we collect this month?',
      roleNames: ['secretary'],
      permissions: ['academics:enroll'],
      userId: 'authenticated-secretary-id'
    });

    expect(result).toBeUndefined();
    expect(Invoice.aggregate).not.toHaveBeenCalled();
    expect(Payment.aggregate).not.toHaveBeenCalled();
  });
});
