vi.mock('../src/services/technology-fee.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../src/services/technology-fee.js')>(), activeFee: async () => undefined }));
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/models/FeeStructure.js', () => ({ FeeStructure: { find: vi.fn() } }));
vi.mock('../src/models/Invoice.js', () => ({ Invoice: { find: vi.fn(), create: vi.fn() } }));
vi.mock('../src/services/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { FeeStructure } from '../src/models/FeeStructure.js';
import { Invoice } from '../src/models/Invoice.js';
import { writeAuditLog } from '../src/services/audit.js';
import { ensureInvoicesForEnrollment } from '../src/services/enrollment-invoices.js';

const input = {
  request: {} as never,
  actorId: 'user-1',
  studentId: 'student-1',
  classId: 'class-1',
  schoolYearId: 'year-1',
  termId: 'term-1'
};

function mockFeeStructures(feeStructures: Array<{ _id: string; totalAmount: number; dueDate: Date }>) {
  const query = { select: vi.fn() };
  query.select.mockResolvedValue(feeStructures);
  vi.mocked(FeeStructure.find).mockReturnValue(query as never);
}

function mockExistingInvoices(feeStructureIds: string[]) {
  const query = { select: vi.fn() };
  query.select.mockReturnValue({ lean: vi.fn().mockResolvedValue(feeStructureIds.map((feeStructureId) => ({ feeStructureId }))) });
  vi.mocked(Invoice.find).mockReturnValue(query as never);
}

describe('automatic invoices for enrollment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExistingInvoices([]);
    vi.mocked(Invoice.create).mockImplementation(async (invoice) => ({ ...invoice, _id: 'invoice-1', id: 'invoice-1' }) as never);
  });

  it('creates pending invoices from fee structures matching the enrollment class, year, and term', async () => {
    const fee = { _id: 'fee-1', totalAmount: 90000, dueDate: new Date('2027-01-31') };
    mockFeeStructures([fee]);

    const result = await ensureInvoicesForEnrollment(input);

    expect(FeeStructure.find).toHaveBeenCalledWith({ classId: 'class-1', schoolYearId: 'year-1', termId: 'term-1', technologyOnly: { $ne: true } });
    expect(Invoice.create).toHaveBeenCalledWith({
      studentId: 'student-1',
      feeStructureId: fee._id,
      amount: fee.totalAmount,
      amountPaid: 0,
      balance: fee.totalAmount,
      dueDate: fee.dueDate,
      approvalStatus: 'pending',
      createdBy: 'user-1'
    });
    expect(writeAuditLog).toHaveBeenCalledWith(expect.objectContaining({
      action: 'invoice.submitted',
      entityType: 'Invoice',
      after: expect.objectContaining({ source: 'student_enrollment', approvalStatus: 'pending' })
    }));
    expect(result).toEqual({ createdCount: 1, existingCount: 0, needsFeeSetup: false });
  });

  it('does not invent an invoice when no matching fee structure is configured', async () => {
    mockFeeStructures([]);

    await expect(ensureInvoicesForEnrollment(input)).resolves.toEqual({
      createdCount: 0,
      existingCount: 0,
      needsFeeSetup: true
    });
    expect(Invoice.create).not.toHaveBeenCalled();
  });

  it('skips an existing invoice and is safe to retry', async () => {
    mockFeeStructures([{ _id: 'fee-1', totalAmount: 90000, dueDate: new Date('2027-01-31') }]);
    mockExistingInvoices(['fee-1']);

    await expect(ensureInvoicesForEnrollment(input)).resolves.toEqual({
      createdCount: 0,
      existingCount: 1,
      needsFeeSetup: false
    });
    expect(Invoice.create).not.toHaveBeenCalled();
    expect(writeAuditLog).not.toHaveBeenCalled();
  });

  it('treats a concurrent duplicate insert as already existing', async () => {
    mockFeeStructures([{ _id: 'fee-1', totalAmount: 90000, dueDate: new Date('2027-01-31') }]);
    vi.mocked(Invoice.create).mockRejectedValue({ code: 11000 });

    await expect(ensureInvoicesForEnrollment(input)).resolves.toEqual({
      createdCount: 0,
      existingCount: 1,
      needsFeeSetup: false
    });
    expect(writeAuditLog).not.toHaveBeenCalled();
  });
});
