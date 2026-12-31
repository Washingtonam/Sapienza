import type { Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from '../types/auth.js';
import { hasAnyEffectivePermission } from '../middleware/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { SchoolClass } from '../models/Class.js';
import { Subject } from '../models/Subject.js';
import { Staff } from '../models/Staff.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { TeachingAssignment } from '../models/TeachingAssignment.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { Student } from '../models/Student.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';

async function pending(year: Date) {
  const prior = await SchoolYear.findOne({
    endsAt: { $lt: year },
    status: { $in: ['active', 'closed'] },
  })
    .sort({ endsAt: -1 })
    .lean();
  if (!prior) return { source: null, groups: [] };
  const classes = await SchoolClass.find({ schoolYearId: prior._id })
    .sort({ name: 1 })
    .select('name')
    .lean();
  const students = await Student.find({
    enrollmentStatus: 'active',
    classId: { $in: classes.map((c) => c._id) },
  })
    .select('classId')
    .lean();
  const active = new Map(
    students.map((s) => [String(s._id), String(s.classId)]),
  );
  const roster = await StudentEnrollment.find({
    schoolYearId: prior._id,
    studentId: { $in: students.map((s) => s._id) },
  })
    .select('studentId classId')
    .lean();
  const counts = new Map<string, number>();
  for (const r of roster) {
    const key = String(r.classId);
    if (active.get(String(r.studentId)) === key)
      counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    source: prior.name,
    groups: classes
      .map((c) => ({
        id: String(c._id),
        name: c.name,
        count: counts.get(String(c._id)) ?? 0,
      }))
      .filter((c) => c.count),
  };
}

export async function readiness(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = String(req.params.year);
    if (!/^[a-f\d]{24}$/i.test(id)) {
      res.status(400).json({ error: 'Invalid session' });
      return;
    }
    const year = await SchoolYear.findById(id).lean();
    if (!year || year.status === 'closed') {
      res.status(404).json({ error: 'Choose an active or planned session.' });
      return;
    }
    const roles = await Role.find({ _id: { $in: req.user!.roleIds } })
      .select('permissions')
      .lean();
    const permissions = roles.flatMap((r) => r.permissions);
    const feesAllowed = hasAnyEffectivePermission(
      permissions,
      ['finance:read', 'finance:manage'],
      req.user!.permissionCeiling,
    );
    const enroll = hasAnyEffectivePermission(
      permissions,
      ['academics:enroll'],
      req.user!.permissionCeiling,
    );
    const teacher = await Role.findOne({ name: 'teacher' });
    const users = teacher
      ? await User.find({ roleIds: teacher._id, status: 'active' }).distinct(
          '_id',
        )
      : [];
    const classes = await SchoolClass.find({ schoolYearId: id })
      .sort({ section: 1, level: 1, arm: 1, name: 1 })
      .lean();
    const [terms, staff, subjects, assignments, fees, review] =
      await Promise.all([
        Term.find({ schoolYearId: id })
          .select('name order')
          .sort({ order: 1 })
          .lean(),
        Staff.find({
          employmentStatus: 'active',
          userId: { $in: users },
        }).distinct('_id'),
        Subject.find().select('name').lean(),
        TeachingAssignment.find({
          classId: { $in: classes.map((c) => c._id) },
        }).lean(),
        feesAllowed
          ? FeeStructure.find({ schoolYearId: id,technologyOnly:{$ne:true} })
              .select('classId termId')
              .lean()
          : null,
        enroll ? pending(year.startsAt) : null,
      ]);
    const teachers = new Set(staff.map(String));
    const plans = new Map(subjects.map((s) => [String(s._id), s.name]));
    const covered = new Set(
      assignments
        .filter((a) => teachers.has(String(a.staffId)))
        .map((a) => a.classId + '/' + a.subjectId),
    );
    const schedules = new Set(fees?.map((f) => f.classId + '/' + f.termId));
    const rows = classes.map((c) => {
      const plan = c.plannedSubjects.map(String);
      return {
        id: String(c._id),
        name: c.name,
        section: c.section || 'Other classes',
        teacher: teachers.has(String(c.classTeacherId)),
        planned: plan.length > 0 && plan.every((s) => plans.has(s)),
        unassigned: plan
          .filter((s) => plans.has(s) && !covered.has(c._id + '/' + s))
          .map((s) => plans.get(s)),
        missing: feesAllowed
          ? terms
              .filter((t) => !schedules.has(c._id + '/' + t._id))
              .map((t) => String(t._id))
          : null,
      };
    });
    res.json({ rows, terms, review, feesAllowed });
  } catch (e) {
    next(e);
  }
}
