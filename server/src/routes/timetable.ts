import { publicationMode, mayReview } from '../services/timetable-policy.js';
import { timetableAlert } from '../services/school-alerts.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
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
    lessons: z
      .array(slot.refine((s) => !!s.assignmentId))
      .min(1)
      .max(5000)
      .optional(),
  })
  .strict()
  .refine((v) => (v.lessons ? !v.replace && !v.slot : v.replace || v.slot));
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
  new Schema({
    revision: { type: Number, default: 0 },
    slots: [period],
    editor: String,
    submittedBy: String,
    feedback: String,
    reviewLessons: Schema.Types.Mixed,
    publishedAt: Date,
    publishedRevision: Number,
    published: [
      new Schema(
        {
          assignmentId: { type: String, required: true },
          classId: { type: String, required: true },
          staffId: String,
          day: Number,
          start: String,
          end: String,
          className: String,
          subject: String,
          teacher: String,
        },
        { _id: false },
      ),
    ],
  }),
);
const router = Router();
router.get('/mine', async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    const roles = await Role.find({ _id: { $in: user.roleIds } }).distinct(
      'name',
    );
    if (
      user.officeMode ||
      !roles.some((r) => ['parent', 'teacher', 'student'].includes(r))
    ) {
      res
        .status(403)
        .json({ error: 'A teacher, student or parent account is required.' });
      return;
    }
    const staff = roles.includes('teacher')
      ? await Staff.findOne({ userId: user.id, employmentStatus: 'active' })
      : null;
    const children = roles.includes('parent')
      ? await StudentGuardian.find({ guardianId: user.id }).distinct(
          'studentId',
        )
      : [];
    const students = await Student.find({
      enrollmentStatus: 'active',
      $or: [
        { _id: { $in: children } },
        ...(roles.includes('student') ? [{ userId: user.id }] : []),
      ],
    })
      .select('classId')
      .lean();
    const groups = new Set(students.map((s) => String(s.classId)));
    const years = await SchoolYear.find({
      status: { $in: ['active', 'planned'] },
    })
      .sort({ startsAt: 1 })
      .lean();
    const terms = await Term.find({
      schoolYearId: { $in: years.map((y) => y._id) },
    })
      .sort({ order: 1 })
      .lean();
    const tables = await Timetable.find({
      _id: { $in: terms.map((t) => t._id) },
      publishedAt: { $ne: null },
    })
      .select('published publishedAt')
      .lean();
    const assignments = new Set(
      staff
        ? (
            await TeachingAssignment.find({ staffId: staff._id }).distinct(
              '_id',
            )
          ).map(String)
        : [],
    );
    const schedules = [];
    for (const year of years) {
      for (const term of terms.filter(
        (t) => String(t.schoolYearId) === String(year._id),
      )) {
        const table = tables.find((t) => String(t._id) === String(term._id));
        if (!table) continue;
        for (const group of [...groups, ...(staff ? ['teacher'] : [])]) {
          const lessons = table.published.filter((s) =>
            group === 'teacher'
              ? s.staffId === staff?.id && assignments.has(s.assignmentId)
              : s.classId === group,
          );
          if (!lessons.length) continue;
          schedules.push({
            year: year.name,
            term: term.name,
            title:
              group === 'teacher'
                ? 'My teaching schedule'
                : lessons[0].className,
            publishedAt: table.publishedAt,
            lessons: lessons.map(
              ({ day, start, end, className, subject, teacher }) => ({
                day,
                start,
                end,
                className,
                subject,
                teacher,
              }),
            ),
          });
        }
      }
    }
    res.set('Cache-Control', 'private, no-store').json({ schedules });
  } catch (e) {
    next(e);
  }
});

async function offices(req: AuthenticatedRequest) {
  const user = req.user!;
  const roles = await Role.find({ _id: { $in: user.roleIds } }).distinct(
    'name',
  );
  const admin =
    roles.some((r) => ['super_admin', 'admin'].includes(r)) && !user.officeMode;
  const head = await Role.findOne({ name: 'head_teacher' });
  const ids = head
    ? await User.find({ roleIds: head._id, status: 'active' }).distinct('_id')
    : [];
  const heads = (
    await Staff.find({
      userId: { $in: ids },
      employmentStatus: 'active',
    }).distinct('userId')
  ).map(String);
  return { admin, heads, actor: user.id };
}
router.get(
  '/reviews',
  requirePermission('records:publish'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { admin, heads, actor } = await offices(req);
      if (req.user!.officeMode || (!admin && !heads.includes(actor))) {
        res.sendStatus(403);
        return;
      }
      const pending = await Timetable.find({
        submittedBy: { $type: 'string' },
      }).lean();
      const terms = await Term.find({
        _id: { $in: pending.map((t) => t._id) },
      }).lean();
      const years = await SchoolYear.find({ status: { $ne: 'closed' } }).lean();
      const users = await User.find({
        _id: { $in: pending.map((t) => t.submittedBy) },
      }).select('firstName lastName');
      res.json({
        items: pending.flatMap((t) => {
          const term = terms.find((x) => String(x._id) === String(t._id));
          const year = years.find(
            (y) => String(y._id) === String(term?.schoolYearId),
          );
          const author = users.find((u) => u.id === t.submittedBy);
          if (
            !year ||
            !term ||
            !mayReview(admin, heads, actor, t.submittedBy!, t.editor)
          )
            return [];
          return [
            {
              term: t._id,
              title: year.name + ' · ' + term.name,
              author: author
                ? author.firstName + ' ' + author.lastName
                : 'Former staff',
              revision: t.revision,
              lessons: t.reviewLessons,
            },
          ];
        }),
      });
    } catch (e) {
      next(e);
    }
  },
);
router.use((req, res, next) =>
  requirePermission(
    req.path.endsWith('/publication') && req.body?.decision
      ? 'records:publish'
      : 'academics:manage',
  )(req, res, next),
);
class Conflict extends Error {}
const stale = 'This timetable changed. Refresh before editing.';
router.get('/:term', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (
      !id.safeParse(req.params.term).success ||
      !(await Term.exists({ _id: req.params.term }))
    ) {
      res.status(404).json({ error: 'Term not found' });
      return;
    }
    const data = await Timetable.findById(req.params.term).lean();
    const { admin, heads, actor } = await offices(req);
    res.json({
      ...(data ?? { revision: 0, slots: [] }),
      admin,
      mode: publicationMode(admin, heads, actor, data?.editor),
    });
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
    const { revision, replace, slot, lessons } = input.data;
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
      if (table.submittedBy)
        throw new Conflict('Awaiting review. Return the draft before editing.');
      table.editor = req.user!.id;
      if (before) table.slots.splice(table.slots.indexOf(before), 1);
      const additions = lessons ?? (slot ? [slot] : []);
      if (additions.length) {
        const role = await Role.findOne({ name: 'teacher' }).session(session);
        if (!role) throw new Conflict('Choose an active teacher.');
        const staff = await Staff.find({
          _id: { $in: additions.map((s) => s.staffId) },
          employmentStatus: 'active',
        })
          .select('userId')
          .session(session);
        const users = new Set(
          (
            await User.find({
              _id: { $in: staff.map((t) => t.userId) },
              roleIds: role._id,
              status: 'active',
            })
              .distinct('_id')
              .session(session)
          ).map(String),
        );
        const active = new Set(
          staff
            .filter((t) => users.has(String(t.userId)))
            .map((t) => String(t._id)),
        );
        const assigned = await TeachingAssignment.find({
          _id: {
            $in: additions.flatMap((s) =>
              s.assignmentId ? [s.assignmentId] : [],
            ),
          },
        }).session(session);
        const byId = new Map(assigned.map((a) => [String(a._id), a]));
        const groups = new Set(
          (
            await SchoolClass.find({ schoolYearId: year._id })
              .distinct('_id')
              .session(session)
          ).map(String),
        );
        const subjects = new Set(
          (await Subject.find().distinct('_id').session(session)).map(String),
        );
        const periods = [...table.slots.map((s) => s.toObject())];
        for (const slot of additions) {
          const key = replace ?? new Types.ObjectId().toHexString();
          if (!(year.weekdays ?? [1, 2, 3, 4, 5]).includes(slot.day))
            throw new Conflict('Choose a school day for this session.');
          if (!active.has(slot.staffId))
            throw new Conflict('Choose an active teacher.');
          const assignment = slot.assignmentId
            ? byId.get(slot.assignmentId)
            : undefined;
          if (
            slot.assignmentId &&
            (!assignment ||
              String(assignment.staffId) !== slot.staffId ||
              !groups.has(String(assignment.classId)) ||
              !subjects.has(String(assignment.subjectId)))
          )
            throw new Conflict(
              'Check the teaching assignments for this session.',
            );
          const classId = assignment?.classId.toString();
          for (const other of periods) {
            if (
              other.day !== slot.day ||
              other.end <= slot.start ||
              other.start >= slot.end
            )
              continue;
            const range = other.start + '–' + other.end;
            if (classId && other.classId === classId)
              throw new Conflict(
                'Class already has a lesson at ' + range + '.',
              );
            if (other.staffId === slot.staffId)
              throw new Conflict('Teacher is unavailable at ' + range + '.');
          }
          table.slots.push({
            ...slot,
            key,
            classId,
            subjectId: assignment?.subjectId.toString(),
          });
          periods.push(table.slots.at(-1)!.toObject());
        }
      }
      table.revision += 1;
      await table.save({ session });
      await AuditLog.create(
        [
          {
            actorId: req.user!.id,
            entityType: 'Timetable',
            entityId: termId,
            action: lessons
              ? 'timetable.generated'
              : slot
                ? replace
                  ? 'timetable.updated'
                  : 'timetable.created'
                : 'timetable.removed',
            before: before?.toObject(),
            after: lessons
              ? { count: lessons.length, revision: table.revision }
              : slot && table.slots.at(-1)?.toObject(),
          },
        ],
        { session },
      );
      return table;
    });
    const { admin, heads, actor } = await offices(req);
    res.json({
      ...result.toObject(),
      mode: publicationMode(admin, heads, actor, result.editor),
      admin,
    });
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
router.post(
  '/:term/publication',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const input = z
        .object({
          revision: z.number().int().nonnegative(),
          publish: z.boolean(),
          decision: z.enum(['approve', 'return']).optional(),
          feedback: z.string().trim().max(500).optional(),
        })
        .strict()
        .safeParse(req.body);
      const termId = String(req.params.term);
      if (!id.safeParse(termId).success || !input.success) {
        res
          .status(400)
          .json({ error: 'Check the term and timetable version.' });
        return;
      }
      const { revision, publish, decision, feedback } = input.data;
      const { admin, heads, actor } = await offices(req);
      if (req.user!.officeMode || (decision && !publish))
        throw new Conflict('Invalid review request.');
      const result = await schoolConnection().transaction(async (session) => {
        const table = await Timetable.findById(termId).session(session);
        const term = await Term.findById(termId).session(session);
        const year =
          term &&
          (await SchoolYear.findById(term.schoolYearId).session(session));
        if (!year || year.status === 'closed')
          throw new Conflict('Select an active or planned session.');
        if (!table || table.revision !== revision) throw new Conflict(stale);
        const mode = publicationMode(admin, heads, actor, table.editor);
        if (decision) {
          if (
            !table.submittedBy ||
            (!(
              decision === 'return' &&
              (admin || actor === table.submittedBy)
            ) &&
              !mayReview(admin, heads, actor, table.submittedBy, table.editor))
          )
            throw new Conflict(
              'This review requires a different authorised reviewer.',
            );
        } else if (table.submittedBy)
          throw new Conflict('Already submitted for review.');
        if (!publish && !admin)
          throw new Conflict('Ask an administrator to withdraw the timetable.');
        const submit = publish && !decision && mode !== 'direct';
        const returning = decision === 'return';
        if (returning && !feedback)
          throw new Conflict('Explain what needs changing.');
        const lessons = table.slots.filter((s) => s.assignmentId);
        const previous = table.published.map((s) => s.toObject());
        table.published.splice(0);
        if (publish && !returning) {
          if (!lessons.length)
            throw new Conflict('Add lessons before publishing.');
          const role = await Role.findOne({ name: 'teacher' }).session(session);
          const users = role
            ? await User.find({ roleIds: role._id, status: 'active' })
                .select('firstName lastName')
                .session(session)
            : [];
          const teachers = await Staff.find({
            employmentStatus: 'active',
            userId: { $in: users.map((u) => u._id) },
          }).session(session);
          const assignments = await TeachingAssignment.find({
            _id: { $in: lessons.map((s) => s.assignmentId) },
          }).session(session);
          const classes = await SchoolClass.find({
            schoolYearId: year._id,
          }).session(session);
          const subjects = await Subject.find().session(session);
          for (const s of lessons) {
            const group = classes.find((c) => c.id === s.classId);
            const subject = subjects.find((t) => t.id === s.subjectId);
            const staff = teachers.find((t) => t.id === s.staffId);
            const teacher = users.find((u) => u.id === String(staff?.userId));
            const assigned = assignments.some(
              (a) =>
                a.id === s.assignmentId &&
                String(a.staffId) === s.staffId &&
                String(a.classId) === s.classId &&
                String(a.subjectId) === s.subjectId,
            );
            if (
              !group ||
              !teacher ||
              !subject ||
              !assigned ||
              !(year.weekdays ?? [1, 2, 3, 4, 5]).includes(s.day)
            )
              throw new Conflict(
                'Check teacher assignments and school days for all lessons before publishing.',
              );
            table.published.push({
              day: s.day,
              start: s.start,
              end: s.end,
              staffId: s.staffId,
              assignmentId: s.assignmentId,
              classId: s.classId,
              className: group.name,
              subject: subject.name,
              teacher: [teacher.firstName, teacher.lastName]
                .filter(Boolean)
                .join(' '),
            });
          }
        }
        table.revision += 1;
        if (submit || returning) {
          table.reviewLessons = submit
            ? table.published.map((s) => s.toObject())
            : undefined;
          table.submittedBy = submit ? actor : undefined;
          table.feedback = returning ? feedback : undefined;
          table.published.splice(0);
          for (const old of previous) table.published.push(old);
        } else {
          table.submittedBy = undefined;
          table.reviewLessons = undefined;
          table.feedback = undefined;
          table.publishedAt = publish ? new Date() : undefined;
          table.publishedRevision = publish ? table.revision : undefined;
        }
        await table.save({ session });
        await AuditLog.create(
          [
            {
              actorId: req.user!.id,
              entityType: 'Timetable',
              entityId: termId,
              action: submit
                ? 'timetable.submitted'
                : returning
                  ? 'timetable.returned'
                  : decision
                    ? 'timetable.approved'
                    : publish
                      ? 'timetable.published'
                      : 'timetable.withdrawn',
              after: {
                revision: table.revision,
                lessons: table.published.length,
              },
            },
          ],
          { session },
        );
        return {
          notify: !submit && !returning,
          table,
          previous,
          termName: term!.name,
        };
      });
      if (result.notify)
        await timetableAlert(
          termId + ':' + result.table.revision,
          result.termName,
          result.previous,
          result.table.published,
        );
      res.json({
        ...result.table.toObject(),
        admin,
        mode: publicationMode(admin, heads, actor, result.table.editor),
      });
    } catch (e) {
      if (e instanceof Conflict) {
        res.status(409).json({ error: e.message });
        return;
      }
      next(e);
    }
  },
);
export default router;
