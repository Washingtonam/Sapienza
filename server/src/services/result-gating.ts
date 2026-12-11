import { Invoice } from '../models/Invoice.js';
import { ResultGateException } from '../models/ResultGateException.js';
import { ResultGatePolicy } from '../models/ResultGatePolicy.js';

type GateRule = {
  scope: 'global' | 'class' | 'category' | 'class_category';
  classId?: unknown;
  category?: string;
  minimumPaidPercent: number;
};

export function matchingResultGateRule(rules: GateRule[], classId: string, category: string) {
  return rules
    .filter((rule) => {
      if (rule.scope === 'global') return true;
      if (rule.scope === 'class') return String(rule.classId) === classId;
      if (rule.scope === 'category') return rule.category?.toLowerCase() === category.toLowerCase();
      return String(rule.classId) === classId && rule.category?.toLowerCase() === category.toLowerCase();
    })
    .sort((left, right) => {
      const priority: Record<GateRule['scope'], number> = { global: 1, category: 2, class: 3, class_category: 4 };
      return priority[right.scope] - priority[left.scope];
    })[0];
}

export async function resultGateStatus(input: { studentId: string; schoolYearId: string; term: string }) {
  const exception = await ResultGateException.exists({
    studentId: input.studentId,
    schoolYearId: input.schoolYearId,
    term: input.term,
    revokedAt: { $exists: false }
  });
  if (exception) return { allowed: true, reason: 'exception' as const };

  const policy = await ResultGatePolicy.findById('school-result-gating').select('rules').lean();
  const rules = (policy?.rules ?? []) as GateRule[];
  if (!rules.length) return { allowed: true, reason: 'off' as const };

  const invoices = await Invoice.find({ studentId: input.studentId })
    .populate<{ feeStructureId: { category?: string; classId: unknown } | null }>({ path: 'feeStructureId', match: { schoolYearId: input.schoolYearId }, select: 'category classId' })
    .select('amount amountPaid feeStructureId')
    .lean();
  const groups = new Map<string, { threshold: number; billed: number; paid: number }>();
  for (const invoice of invoices) {
    const fee = invoice.feeStructureId;
    if (!fee) continue;
    const rule = matchingResultGateRule(rules, String(fee.classId), fee.category || 'General');
    if (!rule || rule.minimumPaidPercent <= 0) continue;
    const key = `${rule.scope}:${String(rule.classId ?? '')}:${rule.category ?? ''}`;
    const group = groups.get(key) ?? { threshold: rule.minimumPaidPercent, billed: 0, paid: 0 };
    group.billed += invoice.amount;
    group.paid += invoice.amountPaid;
    groups.set(key, group);
  }
  const unmet = [...groups.values()].some((group) => group.billed > 0 && group.paid / group.billed * 100 < group.threshold);
  return { allowed: !unmet, reason: unmet ? 'payment-threshold' as const : 'cleared' as const };
}
