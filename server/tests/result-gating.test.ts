import { describe, expect, it } from 'vitest';
import { matchingResultGateRule } from '../src/services/result-gating.js';

describe('result-gating rule precedence', () => {
  const rules = [
    { scope: 'global' as const, minimumPaidPercent: 60 },
    { scope: 'category' as const, category: 'Tuition', minimumPaidPercent: 80 },
    { scope: 'class' as const, classId: 'class-a', minimumPaidPercent: 90 },
    { scope: 'class_category' as const, classId: 'class-a', category: 'Tuition', minimumPaidPercent: 100 }
  ];

  it('applies the most specific matching rule and matches category without case sensitivity', () => {
    expect(matchingResultGateRule(rules, 'class-a', 'tuition')?.minimumPaidPercent).toBe(100);
    expect(matchingResultGateRule(rules, 'class-a', 'Books')?.minimumPaidPercent).toBe(90);
    expect(matchingResultGateRule(rules, 'class-b', 'Tuition')?.minimumPaidPercent).toBe(80);
    expect(matchingResultGateRule(rules, 'class-b', 'Books')?.minimumPaidPercent).toBe(60);
  });

  it('returns no rule when gating is not configured', () => {
    expect(matchingResultGateRule([], 'class-a', 'Tuition')).toBeUndefined();
  });
});
