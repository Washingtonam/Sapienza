import type { ClientSession } from 'mongoose';
import { Invoice } from '../models/Invoice.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { charge } from './technology-fee.js';

export async function reprice(
  session: ClientSession,
  revision: number,
  terms: { feeKobo: number; frequency: 'term' | 'session' },
  missingOnly?: Set<string>,
) {
  const { frequency, feeKobo } = terms;
  const result = { updated: 0, review: 0 };
  if (!feeKobo) return result;
  const years = await SchoolYear.find({
    status: { $in: ['active', 'planned'] },
  })
    .session(session)
    .distinct('_id');
  const schedules = await FeeStructure.find({
    schoolYearId: { $in: years },
    termId: { $ne: null },
  })
    .session(session)
    .lean();
  const byId = new Map(schedules.map((s) => [String(s._id), s]));
  const bills = await Invoice.find({
    ...(missingOnly?{_id:{$in:[...missingOnly]},technologyFee:{$not:{$gt:0}}}:{}),
    feeStructureId: { $in: schedules.map((s) => s._id) },
    approvalStatus: { $ne: 'rejected' },
  })
    .select('+billingFrequency +agreementRevision +technologyHistory')
    .sort({ technologyFee: -1, approvalStatus: 1, dueDate: 1, _id: 1 })
    .session(session)
    .lean();
  const blocked = new Set<string>(),
    seen = new Set<string>();
  for (const b of bills) {
    const s = byId.get(String(b.feeStructureId))!;
    const prefix = b.studentId + ':' + s.schoolYearId;
    if (b.technologyFee && b.billingFrequency !== frequency) {
      blocked.add(prefix);
      result.review++;
    } else if (
      !b.technologyFee &&
      (s.technologyOnly ||
        [s.name, ...s.items.map((i) => i.name)].some((n) =>
          /^technology\s*fees?$/i.test(n.trim()),
        ))
    ) {
      blocked.add(frequency === 'session' ? prefix : prefix + ':' + s.termId);
      result.review++;
    }
  }
  const updates = [];
  for (const b of bills) {
    const s = byId.get(String(b.feeStructureId))!;
    const student = String(b.studentId),
      year = String(s.schoolYearId),
      term = String(s.termId);
    const old = Math.round((b.technologyFee || 0) * 100),
      paid = Math.round(b.amountPaid * 100),
      total = Math.round(b.amount * 100);
    const line = charge(
      student,
      year,
      term,
      frequency,
      feeKobo / 100,
      (total - old) / 100,
    );
    if (
      blocked.has(student + ':' + year) ||
      blocked.has(line.technologyKey) ||
      seen.has(line.technologyKey)
    )
      continue;
    seen.add(line.technologyKey);
    if (old === feeKobo) continue;
    const remaining = total - old + feeKobo - paid;
    if (
      remaining < 0 ||
      (old && paid && feeKobo < old) ||
      (old && b.agreementRevision == null)
    ) {
      result.review++;
      continue;
    }
    const history = [...(b.technologyHistory ?? [])];
    const technologyHistory = paid > (history.at(-1)?.paid ?? 0)
      ? [...history, { paid, total, fee: old, revision: b.agreementRevision ?? 0 }]
      : history;
    updates.push({
      updateOne: {
        filter: { _id: b._id },
        update: {
          $set: {
            ...line,
            technologyHistory,
            updatedAt: new Date(),
            balance: remaining / 100,
            status: !remaining ? 'paid' : paid ? 'partial' : b.status,
            billingYear: year,
            billingTerm: term,
            billingFrequency: frequency,
            agreementRevision: revision,
            agreedFee: feeKobo / 100,
          },
        },
      },
    });
  }
  if (updates.length) await Invoice.collection.bulkWrite(updates, { session });
  result.updated = updates.length;
  return result;
}
