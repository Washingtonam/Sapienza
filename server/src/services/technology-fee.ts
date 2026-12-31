import mongoose from 'mongoose';
import { currentSchool } from '../config/school.js';
import { Invoice } from '../models/Invoice.js';

export const preset = {
  feeKobo: 500000,
  commissionBps: 2000,
  basis: 'payment',
  minimumBps: 0,
  frequency: 'term',
  upfrontKobo: 0,
  firstWeek: 5,
  reviewWeek: 8,
  finalWeek: 10,
  graceDays: 14,
  offline: true,
  online: false,
} as const;

export async function activeFee() {
  const decision = await mongoose.connection
    .db!.collection('smsFinancialAgreements')
    .findOne(
      { subject: currentSchool().id, action: { $in: ['activate', 'pause'] } },
      {
        sort: { revision: -1 },
        projection: {
          action: 1,
          revision: 1,
          'terms.feeKobo': 1,
          'terms.frequency': 1,
        },
      },
    );
  if (!decision)
    return {
      amount: preset.feeKobo / 100,
      frequency: preset.frequency,
      revision: 0,
    };
  if (decision.action !== 'activate' || !decision.terms.feeKobo) return;
  return {
    amount: decision.terms.feeKobo / 100,
    frequency: decision.terms.frequency as 'term' | 'session',
    revision: Number(decision.revision),
  };
}

type Schedule = {
  schoolYearId: unknown;
  termId?: unknown;
  totalAmount: number;
};
type Policy = Awaited<ReturnType<typeof activeFee>>;
function coverage(year: string, term: string, frequency: string) {
  return frequency === 'session'
    ? { billingYear: year }
    : {
        billingYear: year,
        $or: [{ billingTerm: term }, { billingFrequency: 'session' }],
      };
}
function collision(error: unknown) {
  return (
    error instanceof mongoose.mongo.MongoServerError &&
    error.code === 11000 &&
    error.keyPattern?.technologyKey
  );
}
export function charge(
  student: string,
  year: string,
  term: string,
  frequency: string,
  fee: number,
  base: number,
) {
  const amount = (Math.round(base * 100) + Math.round(fee * 100)) / 100;
  return {
    technologyKey: [
      student,
      year,
      frequency === 'term' ? term : 'session',
    ].join(':'),
    technologyFee: fee,
    amount,
    balance: amount,
  };
}

export async function submitInvoice(
  schedule: Schedule,
  policy: Policy,
  data: {
    studentId: unknown;
    feeStructureId: unknown;
    amount: number;
    amountPaid: number;
    balance: number;
    dueDate: Date;
    approvalStatus: string;
    createdBy: string;
  },
) {
  if (!policy) return Invoice.create(data);
  const year = String(schedule.schoolYearId).toLowerCase(),
    term = String(schedule.termId).toLowerCase();
  const pending = {
    ...data,
    billingYear: year,
    billingTerm: term,
    billingFrequency: policy.frequency,
    agreedFee: policy.amount,
    agreementRevision: policy.revision,
  };
  const exists = await Invoice.exists({
    studentId: data.studentId,
    technologyKey: { $exists: true },
    ...coverage(year, term, policy.frequency),
  });
  if (!exists) {
    try {
      return await Invoice.create({
        ...pending,
        ...charge(
          String(data.studentId).toLowerCase(),
          year,
          term,
          policy.frequency,
          policy.amount,
          data.amount,
        ),
      });
    } catch (error) {
      if (!collision(error)) throw error;
    }
  }
  return Invoice.create(pending);
}

// A second schedule cannot bypass the fee by rejecting the first invoice.
export async function approvalConflict(id: string) {
  const row = await Invoice.findOne({
    _id: id,
    approvalStatus: 'pending',
    technologyKey: { $exists: false },
    agreedFee: { $gt: 0 },
  })
    .select('+billingYear +billingTerm +billingFrequency +agreedFee')
    .lean();
  if (!row) return;
  const {
    billingYear: year,
    billingTerm: term,
    billingFrequency: frequency,
    agreedFee: fee,
  } = row;
  if (!year || !term || !frequency || !fee)
    throw new Error('Missing invoice terms');
  const prior = await Invoice.findOne({
    studentId: row.studentId,
    technologyKey: { $exists: true },
    ...coverage(year, term, frequency),
  })
    .select('approvalStatus')
    .lean();
  if (prior?.approvalStatus === 'approved') return;
  if (prior)
    return 'Approve the pending invoice containing the technology fee first.';
  try {
    await Invoice.updateOne(
      { _id: id, approvalStatus: 'pending', technologyKey: { $exists: false } },
      {
        $set: charge(
          String(row.studentId),
          year,
          term,
          frequency,
          fee,
          row.amount,
        ),
      },
    );
  } catch (error) {
    if (!collision(error)) throw error;
  }
  return 'Technology fee allocation changed. Refresh and review the invoice total before approval.';
}
