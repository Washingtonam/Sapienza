import { Router } from 'express';
import { z } from 'zod';
import { schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { Subject } from '../models/Subject.js';
import { SchoolClass } from '../models/Class.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { AuditLog } from '../models/AuditLog.js';
import { sections } from './class-structure.js';

// NERDC Basic and Senior Secondary Education Curriculum Offerings.
// Codes are local defaults. Early years are optional school activities.
const basic = {
  ENS: 'English Studies',
  MTH: 'Mathematics',
  PHE: 'Physical and Health Education',
  NHI: 'Nigerian History',
  SCS: 'Social and Citizenship Studies',
  CCA: 'Cultural and Creative Arts',
};
const faith = { CRS: 'Christian Religious Studies', ISL: 'Islamic Studies' };
const languages = { HAU: 'Hausa', IGB: 'Igbo', YOR: 'Yoruba' };
const optional = { FRE: 'French', ARA: 'Arabic Language' };
const trades = {
  PV: 'Solar Photovoltaic Installation and Maintenance',
  FGM: 'Fashion Design and Garment Making',
  LSF: 'Livestock Farming',
  BCO: 'Beauty and Cosmetology',
  GSM: 'Computer Hardware and GSM Repairs',
  HCP: 'Horticulture and Crop Production',
};
const choices = { 'Nigerian languages': languages, 'Religious studies': faith };
const levels = (name: string) => sections.find((s) => s.name === name)!.levels;
export const library: Array<{
  name: string;
  levels: string[];
  groups: Record<string, Record<string, string>>;
}> = [
  {
    name: 'Early years',
    levels: [
      'Daycare',
      'Pre-Nursery',
      ...levels('Nursery'),
      ...levels('Kindergarten'),
    ],
    groups: {
      'Suggested activities': {
        LITR: 'Early Literacy',
        NUM: 'Numeracy',
        PHO: 'Phonics',
        RHY: 'Rhymes and Songs',
        ART: 'Creative Play',
        MOV: 'Movement and Play',
        SOC: 'Social Skills',
      },
    },
  },
  {
    name: 'Primary 1–3',
    levels: levels('Primary').slice(0, 3),
    groups: {
      Core: { ...basic, BSC: 'Basic Science' },
      ...choices,
      Optional: { ARA: optional.ARA },
    },
  },
  {
    name: 'Primary 4–6',
    levels: levels('Primary').slice(3),
    groups: {
      Core: {
        ...basic,
        BST: 'Basic Science and Technology',
        BDL: 'Basic Digital Literacy',
        PVS: 'Pre-vocational Studies',
      },
      ...choices,
      Optional: optional,
    },
  },
  {
    name: 'Junior Secondary',
    levels: levels('Junior Secondary'),
    groups: {
      Core: {
        ...basic,
        ISC: 'Intermediate Science',
        DGT: 'Digital Technologies',
        BUS: 'Business Studies',
      },
      ...choices,
      Trades: trades,
      Optional: optional,
    },
  },
  {
    name: 'Senior Secondary',
    levels: levels('Senior Secondary'),
    groups: {
      Core: {
        ENG: 'English Language',
        GMA: 'General Mathematics',
        CHS: 'Citizenship and Heritage Studies',
        DGT: 'Digital Technologies',
      },
      Trades: trades,
      Science: {
        BIO: 'Biology',
        CHE: 'Chemistry',
        PHY: 'Physics',
        AGR: 'Agriculture',
        FMT: 'Further Mathematics',
        PE: 'Physical Education',
        HE: 'Health Education',
        FNU: 'Foods and Nutrition',
        GEO: 'Geography',
        TD: 'Technical Drawing',
      },
      Humanities: {
        NHI: basic.NHI,
        GOV: 'Government',
        ...faith,
        ...languages,
        ...optional,
        VART: 'Visual Arts',
        MUS: 'Music',
        LIE: 'Literature in English',
        HMT: 'Home Management',
        CAT: 'Catering Craft',
      },
      Business: {
        ACC: 'Accounting',
        COM: 'Commerce',
        MKT: 'Marketing',
        ECO: 'Economics',
      },
    },
  },
];
const id = z.string().regex(/^[a-f0-9]{24}$/);
const schema = z.object({
  band: z.string(),
  codes: z.array(z.string().max(12)).max(60),
  subjectIds: z.array(id).max(100),
  classIds: z.array(id).max(100),
  schoolYearId: id.optional(),
  remove: z.boolean().optional(),
});
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[\s.-]/g, '');
export class SubjectConflict extends Error {}
const router = Router();
router.post(
  '/',
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Check selected subjects and classes.' });
        return;
      }
      const { band, codes, subjectIds, classIds, schoolYearId, remove } =
        parsed.data;
      const group = library.find((g) => g.name === band);
      const catalog = new Map(
        Object.values(group?.groups ?? {}).flatMap((g) => Object.entries(g)),
      );
      if (
        !group ||
        codes.some((c) => !catalog.has(c)) ||
        (!codes.length && !subjectIds.length) ||
        (!classIds.length && (remove || subjectIds.length)) ||
        (remove && codes.length)
      ) {
        res
          .status(400)
          .json({ error: 'Choose valid subjects and classes for this level.' });
        return;
      }
      const result = await schoolConnection().transaction(async (session) => {
        if (classIds.length) {
          if (
            !schoolYearId ||
            !(await SchoolYear.exists({
              _id: schoolYearId,
              status: { $in: ['active', 'planned'] },
            }).session(session))
          )
            throw new SubjectConflict('Select an open school session.');
          const count = await SchoolClass.countDocuments({
            _id: { $in: classIds },
            schoolYearId,
            section: { $exists: true },
            level: { $in: group.levels },
          }).session(session);
          if (count !== classIds.length)
            throw new SubjectConflict(
              'Review class mappings and the selected session.',
            );
        }
        const { values, created } = await resolveSubjects(
          session,
          catalog,
          codes,
          subjectIds,
        );
        const changed = classIds.length
          ? (
              await SchoolClass.updateMany(
                {
                  _id: { $in: classIds },
                  schoolYearId,
                  ...(remove
                    ? { plannedSubjects: { $in: values } }
                    : {
                        $or: values.map((value) => ({
                          plannedSubjects: { $ne: value },
                        })),
                      }),
                },
                remove
                  ? { $pull: { plannedSubjects: { $in: values } } }
                  : { $addToSet: { plannedSubjects: { $each: values } } },
                { session },
              )
            ).modifiedCount
          : 0;
        if (created || changed)
          await AuditLog.create(
            [
              {
                actorId: req.user!.id,
                action: remove ? 'subjects.unplanned' : 'subjects.planned',
                entityType: 'Subject',
                after: {
                  band,
                  schoolYearId,
                  classIds,
                  subjectIds: values,
                  created,
                  changed,
                },
              },
            ],
            { session },
          );
        return { created, changed };
      });
      res.json(result);
    } catch (e) {
      if (
        e instanceof SubjectConflict ||
        (e as { code?: number })?.code === 11000
      ) {
        res.status(409).json({
          error:
            e instanceof SubjectConflict
              ? e.message
              : 'Subject code in use. Refresh and review your selections.',
        });
        return;
      }
      next(e);
    }
  },
);
export default router;

export async function resolveSubjects(
  session: import('mongoose').ClientSession,
  catalog: Map<string, string>,
  codes: string[],
  subjectIds: string[],
) {
  const saved = await Subject.find().select('name code').session(session);
  const ids = new Set(subjectIds);
  if (subjectIds.some((id) => !saved.some((s) => s.id === id)))
    throw new SubjectConflict('Refresh your saved subjects.');
  let created = 0;
  for (const code of new Set(codes)) {
    const name = catalog.get(code)!;
    const matches = saved.filter((s) => key(s.name) === key(name));
    if (matches.length > 1)
      throw new SubjectConflict(
        'Choose the saved ' + name + ' by code instead.',
      );
    if (matches.length) {
      ids.add(matches[0].id);
      continue;
    }
    if (saved.some((s) => s.code.toUpperCase() === code))
      throw new SubjectConflict(
        code + ' is in use. Add ' + name + ' with a custom code instead.',
      );
    const subject = new Subject({ name, code });
    await subject.save({ session });
    ids.add(subject.id);
    created++;
  }
  const values = [...ids];
  return { values, created };
}
