import { Router } from 'express';
import { z } from 'zod';
import { schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { SchoolClass } from '../models/Class.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';
import { Student } from '../models/Student.js';
import { Term } from '../models/Term.js';
import { AuditLog } from '../models/AuditLog.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const plan = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('session'),
      from: id,
      to: id,
      confirm: z.literal(true),
    })
    .strict(),
  z
    .object({
      action: z.literal('term'),
      year: id,
      classId: id,
      from: id,
      to: id,
      students: z.array(id).min(1).max(250),
      confirm: z.literal(true),
    })
    .strict(),
]);
class Conflict extends Error {}
const router = Router();
router.post(
  '/',
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = plan.parse(req.body);
      const actorId = req.user!.id;
      const result = await schoolConnection().transaction(async (session) => {
        if (input.action === 'session') {
          const active = await SchoolYear.find({ status: 'active' }).session(
            session,
          );
          const target = await SchoolYear.findOne({
            _id: input.to,
            status: 'planned',
          }).session(session);
          if (
            active.length !== 1 ||
            active[0].id !== input.from ||
            !target ||
            target.startsAt <= active[0].endsAt
          )
            throw new Conflict(
              'Choose a planned session after the current active session. Refresh if the calendar has changed.',
            );
          if (
            !(await Term.exists({ schoolYearId: target._id }).session(session))
          )
            throw new Conflict('Add a term to the planned session first.');
          active[0].status = 'closed';
          await active[0].save({ session });
          target.status = 'active';
          await target.save({ session });
          await AuditLog.create(
            [
              {
                actorId,
                action: 'school_year.switched',
                entityType: 'SchoolYear',
                entityId: input.to,
                before: { active: input.from },
                after: { active: input.to, closed: input.from },
              },
            ],
            { session },
          );
          return { active: input.to, closed: input.from };
        }
        const { year, classId, from, to, students } = input;
        if (new Set(students).size !== students.length)
          throw new Conflict('Select each student once.');
        const current = await SchoolYear.findOne({
          _id: year,
          status: 'active',
        }).session(session);
        if (
          !current ||
          !(await SchoolClass.exists({
            _id: classId,
            schoolYearId: year,
          }).session(session))
        )
          throw new Conflict('Choose a class in the active session.');
        const source = await Term.findOne({
          _id: from,
          schoolYearId: year,
        }).session(session);
        const target = await Term.findOne({
          _id: to,
          schoolYearId: year,
        }).session(session);
        if (!source || !target || target.order !== source.order + 1)
          throw new Conflict(
            'Choose consecutive terms within the same session.',
          );
        const eligible = await Student.countDocuments({
          _id: { $in: students },
          classId,
          enrollmentStatus: 'active',
        }).session(session);
        const scope = {
          classId,
          schoolYearId: year,
          studentId: { $in: students },
          $or: [{ termId: from }, { additionalTerms: from }],
        };
        if (
          eligible !== students.length ||
          (await StudentEnrollment.countDocuments(scope).session(session)) !==
            students.length
        )
          throw new Conflict(
            'The class register changed. Refresh and review your selection.',
          );
        const missing = {
          ...scope,
          termId: { $ne: to },
          additionalTerms: { $ne: to },
        };
        const ids = await StudentEnrollment.distinct(
          'studentId',
          missing,
        ).session(session);
        const { modifiedCount } = await StudentEnrollment.updateMany(
          missing,
          { $addToSet: { additionalTerms: to } },
          { session },
        );
        if (modifiedCount)
          await AuditLog.create(
            [
              {
                actorId,
                action: 'term.rolled_over',
                entityType: 'Term',
                entityId: to,
                after: { from, classId, year, studentIds: ids },
              },
            ],
            { session },
          );
        return {
          added: modifiedCount,
          unchanged: students.length - modifiedCount,
        };
      });
      res.json(result);
    } catch (error) {
      if (error instanceof Conflict) {
        res.status(409).json({ error: error.message });
        return;
      }
      next(error);
    }
  },
);
export default router;
