import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { currentSchool } from '../config/school.js';
import { SchoolSettings } from '../models/SchoolSettings.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { SchoolClass } from '../models/Class.js';
import { Subject } from '../models/Subject.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { Staff } from '../models/Staff.js';
import { Student } from '../models/Student.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(
  authenticate,
  requirePermission('users:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      if (
        req.user?.officeMode ||
        !(await Role.exists({
          _id: { $in: req.user!.roleIds },
          name: { $in: ['admin', 'super_admin'] },
        }))
      ) {
        res
          .status(403)
          .json({ error: 'School administrator access required.' });
        return;
      }
      next();
    } catch (e) {
      next(e);
    }
  },
);

const profile = z
  .object({
    schoolName: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .refine((s) => !['school name', 'sapienza'].includes(s.toLowerCase())),
    tagline: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .refine((s) => s.toLowerCase() !== 'tagline'),
    schoolType: z.string().trim().min(2).max(100),
    contactEmail: z.string().trim().email().max(254),
    contactPhone: z
      .string()
      .trim()
      .min(7)
      .max(30)
      .regex(/^[+()\d -]+$/)
      .refine((v) => v.replace(/\D/g, '').length >= 7),
    address: z.string().trim().min(3).max(240),
  })
  .strict();

router.put(
  '/profile',
  requirePermission('content:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = profile.safeParse(req.body);
      if (!input.success) {
        res.status(400).json({
          error:
            'Please check the school name, motto, type and contact details.',
        });
        return;
      }
      const record = await SchoolSettings.findOneAndUpdate(
        { status: 'published' },
        { $set: input.data },
        { upsert: true, new: true, runValidators: true },
      );
      await writeAuditLog({
        request: req,
        actorId: req.user!.id,
        action: 'school_settings.updated',
        entityType: 'SchoolSettings',
        entityId: record!.id,
        after: { fields: Object.keys(input.data) },
      });
      res.json({ saved: true });
    } catch (e) {
      next(e);
    }
  },
);

export async function setupSnapshot() {
  const [settings, year, subject, teacher] = await Promise.all([
    SchoolSettings.findOne({ status: 'published' })
      .select('schoolName tagline schoolType contactEmail contactPhone address')
      .lean(),
    SchoolYear.findOne({ status: 'active' })
      .sort({ startsAt: -1 })
      .select('name')
      .lean(),
    Subject.exists({}),
    Role.findOne({ name: 'teacher' }).select('_id').lean(),
  ]);
  const details = {
    schoolName:
      settings?.schoolName === 'School Name'
        ? ''
        : (settings?.schoolName ?? ''),
    tagline: settings?.tagline === 'Tagline' ? '' : (settings?.tagline ?? ''),
    schoolType: settings?.schoolType ?? '',
    contactEmail: settings?.contactEmail ?? '',
    contactPhone: settings?.contactPhone ?? '',
    address: settings?.address ?? '',
  };
  const filter = { schoolYearId: year?._id };
  const [terms, classes, teachers] = await Promise.all([
    year ? Term.distinct('_id', filter) : [],
    year ? SchoolClass.distinct('_id', filter) : [],
    teacher
      ? User.distinct('_id', { roleIds: teacher._id, status: 'active' })
      : [],
  ]);
  const scope = { ...filter, classId: { $in: classes } };
  const [staff, fees, enrolled] = await Promise.all([
    Staff.exists({ employmentStatus: 'active', userId: { $in: teachers } }),
    classes.length
      ? FeeStructure.exists({
          ...scope,
          termId: { $in: terms },
        })
      : null,
    classes.length && terms.length
      ? StudentEnrollment.distinct('studentId', {
          ...scope,
          termId: { $in: terms },
        })
      : [],
  ]);
  const student = enrolled.length
    ? await Student.exists({
        _id: { $in: enrolled },
        enrollmentStatus: 'active',
      })
    : null;
  return {
    code: currentSchool().code,
    profile: details,
    year: year?.name ?? '',
    done: {
      account: true,
      profile: profile.safeParse(details).success,
      calendar: terms.length > 0,
      classes: classes.length > 0,
      subjects: !!subject,
      staff: !!staff,
      fees: !!fees,
      students: !!student,
    },
  };
}

export async function onboardingStatus() {
  const [snapshot, roles] = await Promise.all([
    setupSnapshot(),
    Role.find({ name: { $in: ['super_admin', 'admin'] } })
      .select('_id')
      .lean(),
  ]);
  const activated = await User.exists({
    roleIds: { $in: roles.map((r) => r._id) },
    status: 'active',
    mustChangePassword: { $ne: true },
  });
  return {
    code: snapshot.code,
    year: snapshot.year,
    done: { ...snapshot.done, account: !!activated },
  };
}

router.get('/', async (_, res, next) => {
  try {
    res.json(await setupSnapshot());
  } catch (e) {
    next(e);
  }
});
export default router;
