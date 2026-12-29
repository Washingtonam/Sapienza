import { Router } from 'express';
import { Schema, Types } from 'mongoose';
import { z } from 'zod';
import { model, schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { SchoolClass } from '../models/Class.js';
import { TeachingAssignment } from '../models/TeachingAssignment.js';
import { Subject } from '../models/Subject.js';
import { Staff } from '../models/Staff.js';
import { User } from '../models/User.js';
import { Role } from '../models/Role.js';
import { AuditLog } from '../models/AuditLog.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const slot = z
  .object({
    day: z.number().int().min(0).max(6),
    start: time,
    end: time,
    staffId: id,
    assignmentId: id.optional(),
  })
  .strict()
  .refine((v) => v.end > v.start);
const change = z
  .object({
    revision: z.number().int().nonnegative(),
    replace: id.optional(),
    slot: slot.optional(),
  })
  .strict()
  .refine((v) => v.replace || v.slot);
const period = new Schema(
  {
    key: { type: String, required: true },
    day: { type: Number, required: true },
    start: { type: String, required: true },
    end: { type: String, required: true },
    staffId: { type: String, required: true },
    assignmentId: String,
    classId: String,
    subjectId: String,
  },
  { _id: false },
);
// A single versioned document per term serializes edits across all classes.
export const Timetable = model(
  'Timetable',
  new Schema({ revision: { type: Number, default: 0 }, slots: [period] }),
);
const router = Router();
router.use(requirePermission('academics:manage'));
class Conflict extends Error {}
const stale = 'This timetable changed. Refresh before editing.';
router.get('/:term', async (req, res, next) => {
  try {
    if (
      !id.safeParse(req.params.term).success ||
      !(await Term.exists({ _id: req.params.term }))
    ) {
      res.status(404).json({ error: 'Term not found' });
      return;
    }
    const data = await Timetable.findById(req.params.term).lean();
    res.json(data ?? { revision: 0, slots: [] });
  } catch (e) {
    next(e);
  }
});
router.post('/:term', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = change.safeParse(req.body);
    const termId = String(req.params.term);
    if (!id.safeParse(termId).success || !input.success) {
      res
        .status(400)
        .json({ error: 'Choose a valid day, teacher and time range.' });
      return;
    }
    const { revision, replace, slot } = input.data;
    const result = await schoolConnection().transaction(async (session) => {
      const term = await Term.findById(termId).session(session);
      const year =
        term && (await SchoolYear.findById(term.schoolYearId).session(session));
      if (!year || year.status === 'closed')
        throw new Conflict('Choose an active or planned session.');
      const table =
        (await Timetable.findById(termId).session(session)) ??
        new Timetable({ _id: termId });
      const before = table.slots.find((s) => s.key === replace);
      if (table.revision !== revision || (replace && !before))
        throw new Conflict(stale);
      if (before) table.slots.splice(table.slots.indexOf(before), 1);
      const key = replace ?? new Types.ObjectId().toHexString();
      if (slot) {
        if (!(year.weekdays ?? [1, 2, 3, 4, 5]).includes(slot.day))
          throw new Conflict('Choose a school day for this session.');
        const staff = await Staff.findOne({
          _id: slot.staffId,
          employmentStatus: 'active',
        }).session(session);
        const role = await Role.findOne({ name: 'teacher' }).session(session);
        if (
          !staff ||
          !role ||
          !(await User.exists({
            _id: staff.userId,
            status: 'active',
            roleIds: role._id,
          }).session(session))
        )
          throw new Conflict('Choose an active teacher.');
        const assignment = slot.assignmentId
          ? await TeachingAssignment.findOne({
              _id: slot.assignmentId,
              staffId: staff._id,
            }).session(session)
          : null;
        if (
          slot.assignmentId &&
          (!assignment ||
            !(await SchoolClass.exists({
              _id: assignment.classId,
              schoolYearId: year._id,
            }).session(session)) ||
            !(await Subject.exists({ _id: assignment.subjectId }).session(
              session,
            )))
        )
          throw new Conflict(
            'Choose a current teaching assignment in this session.',
          );
        const classId = assignment?.classId.toString();
        for (const other of table.slots) {
          if (
            other.day !== slot.day ||
            other.end <= slot.start ||
            other.start >= slot.end
          )
            continue;
          const range = other.start + '–' + other.end;
          if (classId && other.classId === classId)
            throw new Conflict('Class already has a lesson at ' + range + '.');
          if (other.staffId === slot.staffId)
            throw new Conflict('Teacher is unavailable at ' + range + '.');
        }
        table.slots.push({
          ...slot,
          key,
          classId,
          subjectId: assignment?.subjectId.toString(),
        });
      }
      table.revision += 1;
      await table.save({ session });
      await AuditLog.create(
        [
          {
            actorId: req.user!.id,
            entityType: 'Timetable',
            entityId: termId,
            action: slot
              ? replace
                ? 'timetable.updated'
                : 'timetable.created'
              : 'timetable.removed',
            before: before?.toObject(),
            after: slot && table.slots.at(-1)?.toObject(),
          },
        ],
        { session },
      );
      return table;
    });
    res.json(result);
  } catch (e) {
    if (e instanceof Conflict || (e as { code?: number }).code === 11000) {
      res
        .status(409)
        .json({ error: e instanceof Conflict ? e.message : stale });
      return;
    }
    next(e);
  }
});
export default router;
