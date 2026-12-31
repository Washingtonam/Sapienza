import type { FeeStructureRecord, TechnologyFee } from './api';

// Show the fee once in the class plan, including when it has extra schedules.
// Actual billing is reserved per student by the invoice service.
export function planTechnology(fees: FeeStructureRecord[], policy?: TechnologyFee) {
  const amounts = new Map<string, number>();
  if (!policy) return amounts;
  const covered = new Set<string>();
  const ordered = [...fees].sort((a,b) =>
    (a.termId?.order ?? 0) - (b.termId?.order ?? 0) || a._id.localeCompare(b._id));
  for (const fee of ordered) {
    if (!fee.termId) continue;
    const key = [fee.schoolYearId._id, fee.classId._id,
      policy.frequency === 'term' ? fee.termId._id : 'session'].join('/');
    if (covered.has(key)) continue;
    covered.add(key);
    amounts.set(fee._id, policy.amount);
  }
  return amounts;
}
