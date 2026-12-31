import { activeFee, submitInvoice } from './technology-fee.js';
import type { Request } from 'express';
import { FeeStructure } from '../models/FeeStructure.js';
import { Invoice } from '../models/Invoice.js';
import { writeAuditLog } from './audit.js';

type EnrollmentInvoiceInput = {
  request: Request;
  actorId: string;
  studentId: string;
  classId: string;
  schoolYearId: string;
  termId: string;
};

export type EnrollmentInvoiceResult = {
  createdCount: number;
  existingCount: number;
  needsFeeSetup: boolean;
};

function isDuplicateKeyError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export async function ensureInvoicesForEnrollment(input: EnrollmentInvoiceInput): Promise<EnrollmentInvoiceResult> {
  const feeStructures = await FeeStructure.find({
    technologyOnly: {$ne:true},
    classId: input.classId,
    schoolYearId: input.schoolYearId,
    termId: input.termId
  }).select('_id totalAmount dueDate');

  if (!feeStructures.length) {
    return { createdCount: 0, existingCount: 0, needsFeeSetup: true };
  }

  const feeStructureIds = feeStructures.map((feeStructure) => feeStructure._id);
  const existingInvoices = await Invoice.find({
    studentId: input.studentId,
    feeStructureId: { $in: feeStructureIds }
  }).select('feeStructureId').lean();
  const existingFeeStructureIds = new Set(existingInvoices.map((invoice) => String(invoice.feeStructureId)));
  let createdCount = 0;
  let existingCount = existingInvoices.length;

  const policy = await activeFee();
  for (const feeStructure of feeStructures) {
    if (existingFeeStructureIds.has(String(feeStructure._id))) continue;
    const invoice = await submitInvoice({ ...input, totalAmount: feeStructure.totalAmount }, policy, {
      studentId: input.studentId,
      feeStructureId: feeStructure._id,
      amount: feeStructure.totalAmount,
      amountPaid: 0,
      balance: feeStructure.totalAmount,
      dueDate: feeStructure.dueDate,
      approvalStatus: 'pending',
      createdBy: input.actorId
    }).catch((error: unknown) => {
      if (isDuplicateKeyError(error)) return null;
      throw error;
    });
    if (!invoice) {
      existingCount += 1;
      continue;
    }
    await writeAuditLog({
      request: input.request,
      actorId: input.actorId,
      action: 'invoice.submitted',
      entityType: 'Invoice',
      entityId: invoice.id,
      after: {
        studentId: input.studentId,
        feeStructureId: String(feeStructure._id),
        schoolYearId: input.schoolYearId,
        termId: input.termId,
        source: 'student_enrollment',
        approvalStatus: invoice.approvalStatus
      }
    });
    createdCount += 1;
  }

  return { createdCount, existingCount, needsFeeSetup: false };
}
