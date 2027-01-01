import { describe, it, expect } from 'vitest';
import { weightedResult, weightsSchema } from '../src/services/weighting.js';

const rule = { test: 20, assignment: 10, project: 10, exam: 60 };
const items = [
  { type: 'test', title: 'First', maxScore: 20, score: 20 },
  { type: 'test', title: 'Second', maxScore: 50, score: 25 },
  { type: 'assignment', title: 'Homework', maxScore: 10, score: 0 },
  { type: 'project', title: 'Portfolio', maxScore: 15, score: 10 },
  { type: 'exam', title: 'Final', maxScore: 100, score: 90 },
];

describe('continuous assessment', () => {
  it('shares a category equally and accepts an explicit zero', () => {
    const result = weightedResult(rule, items);
    expect(result.missing).toEqual([]);
    expect(result.components.map(c => c.earned)).toEqual([15, 0, 6.67, 54]);
    expect(result.average).toBe(75.67);
  });
  it('flags missing marks and missing categories, ignoring unused categories', () => {
    const partial = [{ ...items[0], score: undefined }];
    const result = weightedResult({ ...rule, assignment: 0, project: 0, exam: 80 }, partial);
    expect(result.missing).toHaveLength(2);
    expect(result.missing.join(' ')).toContain('First');
    expect(result.missing.join(' ')).toContain('exam');
  });
  it('rejects incomplete, negative and fractional allocations', () => {
    for (const test of [19, 21, -1, 20.5]) {
      expect(weightsSchema.safeParse({ ...rule, test }).success).toBe(false);
    }
    expect(weightsSchema.safeParse(rule).success).toBe(true);
  });
});
