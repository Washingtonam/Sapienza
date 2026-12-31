import { preset } from './technology-fee.js';
import mongoose from 'mongoose';
import { currentSchool } from '../config/school.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';

type Receipt = {
  amount: number;
  transactionReference: string;
  paidAt: Date;
  provider: string;
};
type Bill = {
  _id: mongoose.Types.ObjectId;
  amount: number;
  amountPaid: number;
  technologyFee: number;
  billingYear?: string;
  billingTerm?: string;
  agreementRevision: number;
  technologyHistory?: {
    paid: number;
    total: number;
    fee: number;
    revision: number;
  }[];
  receipts: Receipt[];
};
type Entry = {
  invoice: string;
  reference: string;
  date: Date;
  provider: string;
  payment: number;
  fee: number;
  school: number;
  platform: number;
};
const kobo = (n: number) => Math.round(n * 100);
function portion(value: number, n: number, d: number) {
  return Number((BigInt(value) * BigInt(n) + BigInt(d) / 2n) / BigInt(d));
}

// Round cumulative entitlements once, then subtract the previous entitlement.
// The last instalment absorbs fractions of a kobo without changing the total.
export function splitPaid(
  paid: number,
  total: number,
  fee: number,
  bps: number,
) {
  const collected = portion(fee, paid, total);
  const school = portion(collected, bps, 10000);
  return { fee: collected, school, platform: collected - school };
}

type Schedule = { frequency: string; finalWeek: number; graceDays: number };
export async function allocations(
  monitor?: (
    amount: number,
    paidAt: Date,
    period: string | undefined,
    terms: Schedule,
  ) => void,
) {
  const agreements = await mongoose.connection
    .db!.collection('smsFinancialAgreements')
    .find(
      { subject: currentSchool().id, action: 'activate' },
      {
        projection: {
          revision: 1,
          'terms.commissionBps': 1,
          'terms.feeKobo': 1,
          'terms.frequency': 1,
          'terms.finalWeek': 1,
          'terms.graceDays': 1,
        },
      },
    )
    .toArray();
  const versions = new Map(agreements.map((a) => [a.revision, a.terms]));
  versions.set(0, preset);
  const bills: AsyncIterable<Bill> = Invoice.aggregate<Bill>([
    { $match: { approvalStatus: 'approved', technologyFee: { $gt: 0 } } },
    {
      $project: {
        amount: 1,
        amountPaid: 1,
        technologyHistory: 1,
        studentId: 1,
        technologyFee: 1,
        agreementRevision: 1,
        billingYear: 1,
        billingTerm: 1,
      },
    },
    {
      $lookup: {
        from: Payment.collection.name,
        localField: '_id',
        foreignField: 'invoiceId',
        let: { student: '$studentId' },
        pipeline: [
          {
            $match: {
              status: 'successful',
              $expr: { $eq: ['$studentId', '$$student'] },
              $or: [
                { approvalStatus: 'approved' },
                {
                  approvalStatus: 'not_required',
                  provider: { $nin: ['cash', 'bank_transfer', 'other'] },
                },
              ],
            },
          },
          { $sort: { paidAt: 1, _id: 1 } },
          {
            $project: {
              transactionReference: 1,
              paidAt: 1,
              amount: 1,
              provider: 1,
            },
          },
        ],
        as: 'receipts',
      },
    },
  ]).cursor({ batchSize: 100 });
  const result = {
    billed: 0,
    fee: 0,
    school: 0,
    platform: 0,
    count: 0,
    invoices: 0,
    exceptions: 0,
    review: [] as string[],
    recent: [] as Entry[],
  };
  for await (const bill of bills) {
    const terms = versions.get(bill.agreementRevision);
    const total = kobo(bill.amount),
      fee = kobo(bill.technologyFee);
    const invoice = String(bill._id);
    const paid = bill.receipts.reduce((sum, r) => sum + kobo(r.amount), 0);
    if (
      bill.technologyHistory?.some(
        (h) =>
          h.paid > paid ||
          (h.fee > 0 && versions.get(h.revision)?.feeKobo !== h.fee),
      ) ||
      !terms ||
      terms.feeKobo !== fee ||
      !Number.isInteger(terms.commissionBps) ||
      terms.commissionBps < 0 ||
      terms.commissionBps > 10000 ||
      !Number.isSafeInteger(total) ||
      total < fee ||
      paid > total ||
      paid !== kobo(bill.amountPaid) ||
      bill.receipts.some((r) => !r.paidAt || kobo(r.amount) <= 0)
    ) {
      result.exceptions++;
      if (result.review.length < 10) result.review.push(invoice);
      continue;
    }
    result.invoices++;
    result.billed += fee;
    let running = 0,
      previous = { fee: 0, school: 0, platform: 0 };
    for (const r of bill.receipts) {
      running += kobo(r.amount);
      // Only receipts after each price change contribute to its unpaid portion.
      let start = 0;
      const next = { fee: 0, school: 0, platform: 0 };
      for (const segment of [
        ...(bill.technologyHistory ?? []),
        { paid, total, fee, revision: bill.agreementRevision },
      ]) {
        if (running <= start) break;
        const share = splitPaid(
          Math.min(running, segment.paid) - start,
          segment.total - start,
          segment.fee - next.fee,
          versions.get(segment.revision)?.commissionBps ?? 0,
        );
        next.fee += share.fee;
        next.school += share.school;
        next.platform += share.platform;
        start = segment.paid;
      }
      result.count++;
      if (monitor) {
        monitor(
          next.platform - previous.platform,
          r.paidAt,
          terms.frequency === 'session' ? bill.billingYear : bill.billingTerm,
          terms,
        );
        previous = next;
        continue;
      }
      result.recent.push({
        invoice,
        reference: r.transactionReference,
        date: r.paidAt,
        provider: r.provider,
        payment: kobo(r.amount),
        fee: next.fee - previous.fee,
        school: next.school - previous.school,
        platform: next.platform - previous.platform,
      });
      previous = next;
    }
    result.fee += previous.fee;
    result.school += previous.school;
    result.platform += previous.platform;
    if (result.recent.length > 25)
      result.recent
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .splice(25);
  }
  result.recent.sort((a, b) => b.date.getTime() - a.date.getTime());
  return result;
}
