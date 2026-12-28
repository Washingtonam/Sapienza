import { createHash } from 'node:crypto';
import { Subject } from '../models/Subject.js';
import { Router } from 'express';
import { z } from 'zod';
import { schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { SchoolClass } from '../models/Class.js';
import { AuditLog } from '../models/AuditLog.js';

const numbered = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => prefix + ' ' + (i + 1));
export const sections = [
  { name: 'Daycare', levels: ['Daycare'] },
  { name: 'Pre-Nursery', levels: ['Pre-Nursery'] },
  { name: 'Nursery', levels: numbered('Nursery', 3) },
  { name: 'Kindergarten', levels: numbered('KG', 2) },
  { name: 'Primary', levels: numbered('Primary', 6) },
  { name: 'Junior Secondary', levels: numbered('JSS', 3) },
  { name: 'Senior Secondary', levels: numbered('SSS', 3) },
];
const id = z.string().regex(/^[a-f\d]{24}$/i);
const schema = z
  .object({
    schoolYearId: id,
    level: z.string(),
    arms: z
      .array(
        z
          .string()
          .trim()
          .max(32)
          .regex(/^(?:[\p{L}\p{N}][\p{L}\p{N} .'-]*)?$/u)
          .transform((s) => s.replace(/\s+/g, ' ')),
      )
      .min(1)
      .max(50),
    existingId: id.optional(),
    name: z.string().trim().min(1).max(150).optional(),
  })
  .strict();
export const armInput = schema.shape.arms;
export const normalize = (s: string) => s.replace(/\s/g, '').toLowerCase();
class Conflict extends Error {}
const router = Router();
router.post(
  '/',
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const validated = schema.safeParse(req.body);
      if (!validated.success) {
        res.status(400).json({
          error:
            'Check the session, level and arm names. Use up to 50 arms of 32 characters each.',
        });
        return;
      }
      const input = validated.data;
      const { schoolYearId, level, arms, existingId } = input;
      const section = sections.find((s) => s.levels.includes(level))?.name;
      if (
        !section ||
        (!existingId && input.name) ||
        (existingId && arms.length !== 1) ||
        (arms.length > 1 && arms.includes('')) ||
        new Set(arms.map(normalize)).size !== arms.length
      ) {
        res.status(400).json({
          error:
            'Choose a valid level and distinct arms, or leave the arm blank for one class.',
        });
        return;
      }
      const result = await schoolConnection().transaction(async (session) => {
        const year = await SchoolYear.findById(schoolYearId).session(session);
        if (!year || year.status === 'closed')
          throw new Conflict('Select an active or planned school year.');
        const rows = await SchoolClass.find({ schoolYearId }).session(session);
        const previous = rows.find((r) => r.id === existingId);
        if (existingId && !previous)
          throw new Conflict('Class not found in this session.');
        const ids: string[] = [];
        for (const arm of arms) {
          const name =
            input.name ??
            previous?.name ??
            level +
              (arm ? (arm.length === 1 ? arm.toUpperCase() : ' ' + arm) : '');
          const structureKey = level + '/' + normalize(arm);
          const other = rows.find(
            (r) =>
              r.id !== existingId &&
              (r.structureKey === structureKey ||
                normalize(r.name) === normalize(name) ||
                normalize(r.name) === normalize(level + arm)),
          );
          if (other)
            throw new Conflict(
              other.name +
                ' already exists. Review its mapping before creating another class.',
            );
          const record = previous ?? new SchoolClass({ schoolYearId });
          const before = previous?.toObject();
          record.set({
            name,
            section,
            level,
            arm: arm.length === 1 ? arm.toUpperCase() : arm,
            structureKey,
          });
          await record.save({ session });
          ids.push(record.id);
          await AuditLog.create(
            [
              {
                actorId: req.user!.id,
                action: previous ? 'class.updated' : 'class.created',
                entityType: 'Class',
                entityId: record.id,
                before,
                after: { name, section, level, arm: record.arm },
              },
            ],
            { session },
          );
        }
        return ids;
      });
      res.status(existingId ? 200 : 201).json({ ids: result });
    } catch (error) {
      if (error instanceof Conflict) {
        res.status(409).json({ error: error.message });
        return;
      }
      if ((error as { code?: number })?.code === 11000) {
        res
          .status(409)
          .json({ error: 'This class or arm already exists in this session.' });
        return;
      }
      next(error);
    }
  },
);
const carryInput = z
  .object({ source: id, target: id, confirm: z.string().length(64).optional() })
  .strict();
router.post(
  '/carry-forward',
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    const input = carryInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: 'Choose two school sessions.' });
      return;
    }
    const { source, target, confirm } = input.data;
    try {
      const result = await schoolConnection().transaction(async (session) => {
        const from = await SchoolYear.findById(source).session(session);
        const to = await SchoolYear.findById(target).session(session);
        if (
          !from ||
          !to ||
          to.status !== 'planned' ||
          from.endsAt >= to.startsAt
        )
          throw new Conflict(
            'Choose a planned session after the source session.',
          );
        const originals = await SchoolClass.find({ schoolYearId: source })
          .sort({ name: 1, _id: 1 })
          .session(session);
        const existing = await SchoolClass.find({
          schoolYearId: target,
        }).session(session);
        const subjects = new Set(
          (await Subject.find().select('_id').session(session)).map(
            (s) => s.id,
          ),
        );
        const rows = originals.map((c) => {
          const arm = c.arm || '';
          const key = c.level + '/' + normalize(arm);
          const matches = existing.filter(
            (e) =>
              e.structureKey === key ||
              normalize(e.name) === normalize(c.name) ||
              normalize(e.name) === normalize(c.level + arm),
          );
          const dest = matches[0];
          const plan = c.plannedSubjects.map(String);
          let action = 'Create';
          if (!c.section || c.structureKey !== key) action = 'Map source class';
          else if (
            matches.length > 1 ||
            (dest && (dest.structureKey !== key || dest.name !== c.name))
          )
            action = 'Check destination';
          else if (plan.some((s) => !subjects.has(s)))
            action = 'Check subjects';
          else if (dest)
            action =
              dest.plannedSubjects.length || !plan.length
                ? 'Keep existing'
                : 'Fill empty plan';
          return {
            id: c.id,
            name: c.name,
            section: c.section,
            level: c.level,
            arm,
            key,
            plan,
            action,
            destination: dest?.id,
          };
        });
        const token = createHash('sha256')
          .update(JSON.stringify({ source, target, rows }))
          .digest('hex');
        if (confirm) {
          if (confirm !== token)
            throw new Conflict('Class details changed. Preview again.');
          const changed = [];
          for (const row of rows) {
            if (row.action === 'Create') {
              const record = new SchoolClass({
                schoolYearId: target,
                name: row.name,
                section: row.section,
                level: row.level,
                arm: row.arm,
                structureKey: row.key,
                plannedSubjects: row.plan,
              });
              await record.save({ session });
              changed.push(record.id);
            } else if (row.action === 'Fill empty plan') {
              const record = existing.find((c) => c.id === row.destination)!;
              record.set('plannedSubjects', row.plan);
              await record.save({ session });
              changed.push(record.id);
            }
          }
          if (changed.length)
            await AuditLog.create(
              [
                {
                  actorId: req.user!.id,
                  action: 'classes.carried_forward',
                  entityType: 'SchoolYear',
                  entityId: target,
                  after: { source, changed },
                },
              ],
              { session },
            );
        }
        return {
          token,
          rows: rows.map(({ id, name, action, plan }) => ({
            id,
            name,
            action,
            count: plan.length,
          })),
        };
      });
      res.json(result);
    } catch (e) {
      if (e instanceof Conflict || (e as { code?: number }).code === 11000) {
        res
          .status(409)
          .json({
            error:
              e instanceof Conflict
                ? e.message
                : 'Class conflict. Check the destination and preview again.',
          });
        return;
      }
      next(e);
    }
  },
);
export default router;
