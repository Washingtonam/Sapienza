vi.mock('../src/services/technology-fee.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/services/technology-fee.js')>(), activeFee: async () => undefined }));
import express from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/User.js', () => ({ User: { findById: vi.fn(), create: vi.fn(), exists: vi.fn() } }));
vi.mock('../src/models/Role.js', () => ({ Role: { find: vi.fn(), findOne: vi.fn() } }));
vi.mock('../src/models/Class.js', () => ({ SchoolClass: { findById: vi.fn() } }));
vi.mock('../src/models/Term.js', () => ({ Term: { findById: vi.fn() } }));
vi.mock('../src/models/SchoolYear.js', () => ({ SchoolYear: { findById: vi.fn() } }));
vi.mock('../src/models/Student.js', () => ({ Student: { create: vi.fn() } }));
vi.mock('../src/models/StudentEnrollment.js', () => ({ StudentEnrollment: { create: vi.fn() } }));
vi.mock('../src/models/SchoolSettings.js', () => ({ SchoolSettings: { findOne: vi.fn() }, defaultSchoolSettings: { schoolName: 'School Name', tagline: 'Tagline' }, resolveSchoolSettings: () => ({ schoolName: 'School Name', tagline: 'Tagline' }) }));
vi.mock('../src/models/Staff.js', () => ({ Staff: { exists: vi.fn() } }));
vi.mock('../src/models/FeeStructure.js', () => ({ FeeStructure: { find: vi.fn() } }));
vi.mock('../src/models/Invoice.js', () => ({ Invoice: { find: vi.fn(), create: vi.fn() } }));
vi.mock('../src/models/AuditLog.js', () => ({ AuditLog: { create: vi.fn() } }));
vi.mock('../src/services/audit.js', () => ({ writeAuditLog: vi.fn() }));

import academicsRoutes from '../src/routes/academics.js';
import { FeeStructure } from '../src/models/FeeStructure.js';
import { Invoice } from '../src/models/Invoice.js';
import { Role } from '../src/models/Role.js';
import { SchoolClass } from '../src/models/Class.js';
import { SchoolSettings } from '../src/models/SchoolSettings.js';
import { SchoolYear } from '../src/models/SchoolYear.js';
import { Staff } from '../src/models/Staff.js';
import { Student } from '../src/models/Student.js';
import { StudentEnrollment } from '../src/models/StudentEnrollment.js';
import { Term } from '../src/models/Term.js';
import { User } from '../src/models/User.js';
import { writeAuditLog } from '../src/services/audit.js';
import { createAccessToken } from '../src/services/tokens.js';

const app = express();
app.use(express.json());
app.use('/api/academics', academicsRoutes);
app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  response.status(500).json({ error: error instanceof Error ? error.message : 'Internal server error' });
});

const userId = new Types.ObjectId();
const studentRoleId = new Types.ObjectId();
const roleId = new Types.ObjectId();
const classId = new Types.ObjectId();
const schoolYearId = new Types.ObjectId();
const termId = new Types.ObjectId();
const studentId = new Types.ObjectId();
const enrollmentId = new Types.ObjectId();
const feeStructureId = new Types.ObjectId();
const invoiceId = new Types.ObjectId();

describe('POST /api/academics/enrollments automatic invoices', () => {
  const feeQuery = { select: vi.fn() };
  const existingInvoiceQuery = { select: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(User.findById).mockReturnValue({
      select: () => ({
        lean: async () => ({ _id: userId, email: 'registrar@sapienza.test', roleIds: [roleId], status: 'active', mustChangePassword: false, authVersion: 0 })
      })
    } as never);
    vi.mocked(Role.find).mockReturnValue({
      select: () => ({
        lean: async () => [{ _id: roleId, name: 'secretary', permissions: ['academics:enroll'] }]
      })
    } as never);
    vi.mocked(Role.findOne).mockReturnValue({ select: async () => ({ _id: studentRoleId }) } as never);
    vi.mocked(SchoolClass.findById).mockReturnValue({ select: async () => ({ _id: classId, schoolYearId, classTeacherId: null }) } as never);
    vi.mocked(Term.findById).mockReturnValue({ select: async () => ({ _id: termId, schoolYearId }) } as never);
    vi.mocked(SchoolYear.findById).mockReturnValue({ select: async () => ({ _id: schoolYearId }) } as never);
    vi.mocked(SchoolSettings.findOne).mockReturnValue({ lean: async () => null } as never);
    vi.mocked(User.exists).mockResolvedValue(null as never);
    vi.mocked(Staff.exists).mockResolvedValue(null as never);
    vi.mocked(User.create).mockResolvedValue({
      _id: userId,
      id: String(userId),
      firstName: 'Amina',
      lastName: 'Student'
    } as never);
    vi.mocked(Student.create).mockResolvedValue({ _id: studentId, id: String(studentId) } as never);
    vi.mocked(StudentEnrollment.create).mockResolvedValue({ _id: enrollmentId, id: String(enrollmentId) } as never);
    feeQuery.select.mockResolvedValue([{ _id: feeStructureId, totalAmount: 90000, dueDate: new Date('2027-01-31') }]);
    vi.mocked(FeeStructure.find).mockReturnValue(feeQuery as never);
    existingInvoiceQuery.select.mockReturnValue({ lean: async () => [] });
    vi.mocked(Invoice.find).mockReturnValue(existingInvoiceQuery as never);
    vi.mocked(Invoice.create).mockResolvedValue({ _id: invoiceId, id: String(invoiceId), approvalStatus: 'pending' } as never);
    vi.mocked(writeAuditLog).mockResolvedValue(undefined);
  });

  async function enroll() {
    const token = createAccessToken({
      id: String(userId),
      email: 'registrar@sapienza.test',
      roleIds: [roleId]
    });
    return request(app)
      .post('/api/academics/enrollments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        firstName: 'Amina',
        lastName: 'Student',
        password: 'temporary-password',
        admissionDate: '2026-09-01',
        schoolYearId: String(schoolYearId),
        termId: String(termId),
        classId: String(classId)
      });
  }

  it('creates a pending invoice from the selected class/year/term fee structure', async () => {
    const response = await enroll();

    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(FeeStructure.find).toHaveBeenCalledWith({
      technologyOnly: { $ne: true },
      classId: String(classId),
      schoolYearId: String(schoolYearId),
      termId: String(termId)
    });
    expect(Invoice.create).toHaveBeenCalledTimes(1);
    expect(Invoice.create.mock.calls[0]?.[0]).toMatchObject({
      studentId: String(studentId),
      feeStructureId,
      amount: 90000,
      amountPaid: 0,
      balance: 90000,
      approvalStatus: 'pending',
      createdBy: String(userId)
    });
    expect(response.body.invoiceGeneration).toEqual({ createdCount: 1, existingCount: 0, needsFeeSetup: false });
  });

  it('completes enrollment but clearly reports that fee setup is required when none matches', async () => {
    feeQuery.select.mockResolvedValue([]);

    const response = await enroll();

    expect(response.status, JSON.stringify(response.body)).toBe(201);
    expect(Invoice.create).not.toHaveBeenCalled();
    expect(response.body.invoiceGeneration).toEqual({ createdCount: 0, existingCount: 0, needsFeeSetup: true });
  });
});
