import { z } from 'zod';
import { Scale } from './grading.js';
import { SchoolClass } from '../models/Class.js';

const percent = z.number().int().min(0).max(100);
export const weightsSchema = z
  .object({
    test: percent,
    assignment: percent,
    project: percent,
    exam: percent,
  })
  .strict()
  .refine(
    (w) => Object.values(w).reduce((a, b) => a + b, 0) === 100,
    'Assessment weights must total 100%.',
  );
export type Weights = z.infer<typeof weightsSchema>;
export const kinds = ['test', 'assignment', 'project', 'exam'] as const;

export async function weightsFor(classId: unknown) {
  const group = await SchoolClass.findById(classId).select('section').lean();
  const section = group?.section;
  const rules = await Scale.find({
    _id: { $in: section ? [section, 'school'] : ['school'] },
  })
    .select('weights')
    .lean();
  return (
    rules.find((rule) => rule._id === section)?.weights ??
    rules.find((rule) => rule._id === 'school')?.weights ??
    null
  );
}

export function weightedResult(
  weights: Weights,
  items: { type: string; title: string; maxScore: number; score?: number }[],
) {
  const components = [];
  const missing: string[] = [];
  let total = 0;
  for (const type of kinds) {
    const weight = weights[type];
    if (!weight) continue;
    const group = items.filter((item) => item.type === type);
    if (!group.length) {
      missing.push('add a ' + type + ' assessment');
      continue;
    }
    let sum = 0;
    for (const item of group) {
      if (item.score === undefined) {
        missing.push('enter a score for ' + item.title);
        continue;
      }
      sum += item.score / item.maxScore;
    }
    const earned = (weight * sum) / group.length;
    total += earned;
    components.push({ type, weight, earned: Math.round(earned * 100) / 100 });
  }
  return { average: Math.round(total * 100) / 100, components, missing };
}
