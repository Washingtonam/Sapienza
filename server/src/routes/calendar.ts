import schoolCalendar from './school-calendar.js';
import { wizardInput, generateClasses } from './wizard.js';
import { SubjectConflict } from './subject-library.js';
import { Router } from 'express';
import { z } from 'zod';
import { schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { AuditLog } from '../models/AuditLog.js';

const date = z
  .string()
  .regex(/^20\d\d-\d\d-\d\d$/)
  .refine(
    (v) =>
      !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
  );
const id = z.string().regex(/^[a-f0-9]{24}$/);
const input = z.object({
  year: z.number().int().min(2000).max(2098),
  sessionId: id.optional(),
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .refine((days) => new Set(days).size === days.length),
  terms: z
    .array(
      z.object({
        id: id.optional(),
        updatedAt: z.string().datetime().optional(),
        start: date,
        end: date,
        events: z
          .array(
            z.object({
              kind: z.enum(['Midterm break', 'Exams', 'Holiday', 'School event']),
              start: date,
              end: date,
              label: z.string().trim().max(80),
            }),
          )
          .max(60),
      }),
    )
    .length(3),
});
const names = ['First Term', 'Second Term', 'Third Term'];
class Conflict extends Error {}
const router = Router();
router.use(schoolCalendar);
router.post(
  ['/', '/wizard'],
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = input.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Check all three terms, working days and event dates.',
        });
        return;
      }
      const { year, sessionId, terms, weekdays } = parsed.data;
      const wizard = req.path.replace(/\/$/, '').toLowerCase() === '/wizard';
      const plan = wizardInput.safeParse(req.body.plans);
      if (wizard && (!plan.success || sessionId || terms.some((t) => t.id))) {
        res
          .status(400)
          .json({
            error:
              'Choose a new session, valid class arms and at least one level.',
          });
        return;
      }
      const name = year + '/' + (year + 1);
      const startsAt = new Date(terms[0].start),
        endsAt = new Date(terms[2].end);
      if (
        startsAt.getUTCFullYear() !== year ||
        endsAt.getUTCFullYear() !== year + 1
      ) {
        res.status(400).json({
          error: 'The first and last dates must match the session years.',
        });
        return;
      }
      for (const [i, t] of terms.entries()) {
        if (t.start >= t.end || (i > 0 && terms[i - 1].end >= t.start)) {
          res.status(400).json({
            error:
              names[i] +
              ' must follow the preceding term and close after resumption.',
          });
          return;
        }
        if (
          t.events.some(
            (e, j) =>
              e.start < t.start ||
              e.end > t.end ||
              e.start > e.end ||
              t.events
                .slice(0, j)
                .some((other) => e.kind !== 'School event' && other.kind !== 'School event' && other.end >= e.start && other.start <= e.end),
          )
        ) {
          res.status(400).json({
            error:
              'Check for events outside ' + names[i] + ' or overlapping dates.',
          });
          return;
        }
      }
      const result = await schoolConnection().transaction(async (session) => {
        const existing = sessionId
          ? await SchoolYear.findById(sessionId).session(session)
          : null;
        if (sessionId && (!existing || existing.status === 'closed'))
          throw new Conflict('Select an active or planned session.');
        if (
          existing &&
          (startsAt < existing.startsAt || endsAt > existing.endsAt)
        )
          throw new Conflict(
            'Keep term dates within the saved session or extend the session first.',
          );
        if (
          !existing &&
          (await SchoolYear.exists({
            $or: [
              { name: { $in: [name, year + '-' + (year + 1)] } },
              { startsAt: { $lte: endsAt }, endsAt: { $gte: startsAt } },
            ],
          }).session(session))
        )
          throw new Conflict(
            'A session already covers these dates. Select it to review its calendar.',
          );
        const record =
          existing ??
          new SchoolYear({ name, startsAt, endsAt, status: 'planned' });
        const saved = await Term.find({ schoolYearId: record._id }).session(
          session,
        );
        const before = saved.map((t) => t.toObject());
        record.set('weekdays', weekdays);
        await record.save({ session });
        for (const [i, t] of terms.entries()) {
          const old = saved.find((s) => s.order === i + 1);
          if (old?.id !== t.id || old?.updatedAt?.toISOString() !== t.updatedAt)
            throw new Conflict(
              'The calendar changed. Reload and review the dates.',
            );
          const term =
            old ??
            new Term({
              schoolYearId: record._id,
              name: names[i],
              order: i + 1,
            });
          term.set({
            startsAt: new Date(t.start),
            endsAt: new Date(t.end),
            events: t.events,
          });
          await term.save({ session });
        }
        const classCount =
          wizard && plan.success
            ? await generateClasses(session, record.id, plan.data)
            : 0;
        await AuditLog.create(
          [
            {
              actorId: req.user!.id,
              action: wizard
                ? 'academic_setup.generated'
                : existing
                  ? 'calendar.updated'
                  : 'calendar.created',
              entityType: 'SchoolYear',
              entityId: record.id,
              before: { terms: before },
              after: {
                terms,
                weekdays,
                classCount,
                ...(wizard && plan.success ? { plans: plan.data } : {}),
              },
            },
          ],
          { session },
        );
        return record.id;
      });
      res.status(sessionId ? 200 : 201).json({ schoolYearId: result });
    } catch (error) {
      if (error instanceof Conflict || error instanceof SubjectConflict) {
        res.status(409).json({ error: error.message });
        return;
      }
      if ((error as { code?: number })?.code === 11000) {
        res
          .status(409)
          .json({ error: 'A session or term with this name already exists.' });
        return;
      }
      next(error);
    }
  },
);
export default router;
