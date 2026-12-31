import { Invoice } from '../models/Invoice.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Student } from '../models/Student.js';
import { activeFee } from './technology-fee.js';

export async function technologyBalances(studentIds?: string[]) {
  const policy = await activeFee();
  if (!policy) return;
  const years = await SchoolYear.find({
    status: { $in: ['active', 'planned'] },
  })
    .select('_id')
    .lean();
  if (!years.length) return;
  const structures = await FeeStructure.find({
    schoolYearId: { $in: years.map((y) => y._id) },
    termId: { $ne: null },
  })
    .select('schoolYearId classId termId name items technologyOnly')
    .lean();
  const schedules = new Map(structures.map((s) => [String(s._id), s]));
  const bills = await Invoice.find({
    ...(studentIds ? { studentId: { $in: studentIds } } : {}),
    feeStructureId: { $in: structures.map((s) => s._id) },
    approvalStatus: { $ne: 'rejected' },
  })
    .select(
      'studentId feeStructureId approvalStatus technologyFee +billingFrequency',
    )
    .sort({ dueDate: 1, _id: 1 })
    .lean();
  const covered = new Set<string>();
  const candidates = new Map<
    string,
    {
      year: string;
      invoiceId: string;
      studentId: string;
      classId: string;
      termId: string;
    }
  >();
  for (const bill of bills) {
    const s = schedules.get(String(bill.feeStructureId))!;
    const studentId = String(bill.studentId),
      termId = String(s.termId);
    const prefix = studentId + ':' + s.schoolYearId;
    const key = policy.frequency === 'session' ? prefix : prefix + ':' + termId;
    // A pending allocation already reserves the fee. Do not bill a manual
    // technology line twice, even on invoices predating the platform policy.
    if (
      bill.technologyFee ||
      s.technologyOnly ||
      [s.name, ...s.items.map((i) => i.name)].some((n) =>
        /^technology\s*fees?$/i.test(n.trim()),
      )
    ) {
      covered.add(bill.billingFrequency === 'session' ? prefix : key);
    } else if (
      (bill.approvalStatus === 'approved' || !bill.approvalStatus) &&
      !candidates.has(key)
    ) {
      candidates.set(key, {
        year: String(s.schoolYearId),
        studentId,
        termId,
        classId: String(s.classId),
        invoiceId: String(bill._id),
      });
    }
  }
  const uncovered = [...candidates]
    .filter(
      ([key, row]) =>
        !covered.has(key) && !covered.has(row.studentId + ':' + row.year),
    )
    .map(([, row]) => row);
  const active = new Set(
    (
      await Student.find({
        _id: { $in: uncovered.map((r) => r.studentId) },
        enrollmentStatus: 'active',
      }).distinct('_id')
    ).map(String),
  );
  return {
    policy,

    rows: uncovered.filter((r) => active.has(r.studentId)),
  };
}
