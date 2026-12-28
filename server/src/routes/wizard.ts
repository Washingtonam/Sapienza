import { z } from 'zod';
import type { ClientSession } from 'mongoose';
import { SchoolClass } from '../models/Class.js';
import { sections, armInput, normalize } from './class-structure.js';
import {
  library,
  resolveSubjects,
  SubjectConflict,
} from './subject-library.js';

export const wizardInput = z
  .array(
    z.object({
      level: z.string().max(40),
      arms: armInput,
      codes: z.array(z.string().max(12)).max(60),
      subjectIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(100),
    }),
  )
  .min(1)
  .max(25);

export async function generateClasses(
  session: ClientSession,
  schoolYearId: string,
  plans: z.infer<typeof wizardInput>,
) {
  const levels = new Set<string>();
  const classes = [];
  for (const { level, arms, codes, subjectIds } of plans) {
    const section = sections.find((s) => s.levels.includes(level));
    const band = library.find((b) => b.levels.includes(level));
    if (!section || !band || levels.has(level))
      throw new SubjectConflict('Choose each available level only once.');
    levels.add(level);
    if (
      (arms.length > 1 && arms.includes('')) ||
      new Set(arms.map(normalize)).size !== arms.length
    )
      throw new SubjectConflict(
        'Check duplicate or empty arms in ' + level + '.',
      );
    const catalog = new Map(
      Object.values(band.groups).flatMap((g) => Object.entries(g)),
    );
    if (codes.some((code) => !catalog.has(code)))
      throw new SubjectConflict('Review subject choices for ' + level + '.');
    const { values } = await resolveSubjects(
      session,
      catalog,
      codes,
      subjectIds,
    );
    for (const raw of arms) {
      const arm = raw.length === 1 ? raw.toUpperCase() : raw;
      const name = level + (arm.length > 1 ? ' ' : '') + arm;
      classes.push({
        schoolYearId,
        name,
        section: section.name,
        level,
        arm,
        structureKey: level + '/' + normalize(arm),
        plannedSubjects: values,
      });
    }
  }
  if (classes.length > 200)
    throw new SubjectConflict('Generate up to 200 classes at a time.');
  await SchoolClass.insertMany(classes, { session, ordered: true });
  return classes.length;
}
