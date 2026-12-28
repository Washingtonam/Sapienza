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
export const armInput=schema.shape.arms;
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
        res
          .status(400)
          .json({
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
        res
          .status(400)
          .json({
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
export default router;
