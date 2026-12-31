import { z } from 'zod';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../types/auth.js';
import { schoolConnection } from '../config/school.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { SchoolClass } from '../models/Class.js';
import { Term } from '../models/Term.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { AuditLog } from '../models/AuditLog.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const name = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((n) => !/^technology\s*fees?$/i.test(n));
const schema = z.object({
  schoolYearId: id,
  name,
  schedules: z
    .array(
      z.object({
        classId: id,
        termId: id,
        dueDate: z.string().datetime(),
        items: z
          .array(
            z.object({
              name,
              amount: z.number().int().positive().max(1000000000),
            }),
          )
          .min(1)
          .max(40),
      }),
    )
    .min(1)
    .max(500),
});
class InvalidPlan extends Error {}
export async function createFeePlan(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error:
            'Check dates, charge names and whole-naira amounts. Technology fees are handled separately.',
        });
      return;
    }
    const { schoolYearId, name, schedules } = parsed.data;
    const result = await schoolConnection().transaction(async (session) => {
      const year = await SchoolYear.findById(schoolYearId).session(session);
      if (!year || year.status === 'closed')
        throw new InvalidPlan('Choose an active or planned session.');
      const classes = new Set(
        (
          await SchoolClass.find({ schoolYearId })
            .distinct('_id')
            .session(session)
        ).map(String),
      );
      const terms = new Set(
        (
          await Term.find({ schoolYearId }).distinct('_id').session(session)
        ).map(String),
      );
      const seen = new Set<string>();
      const rows = schedules.map((row) => {
        const key = row.classId + '/' + row.termId;
        if (
          !classes.has(row.classId) ||
          !terms.has(row.termId) ||
          seen.has(key)
        )
          throw new InvalidPlan(
            'Check the session, classes and terms. Each combination must be unique.',
          );
        seen.add(key);
        if (
          new Set(row.items.map((i) => i.name.toLowerCase())).size !==
          row.items.length
        )
          throw new InvalidPlan(
            'Remove duplicate charges for the same class and term.',
          );
        return {
          ...row,
          schoolYearId,
          name,
          category: 'School fees',
          planKey: key,
          totalAmount: row.items.reduce((n, i) => n + i.amount, 0),
        };
      });
      const existing = await FeeStructure.find({ schoolYearId, technologyOnly: {$ne:true} })
        .select('classId termId')
        .session(session);
      if (existing.some((f) => seen.has(f.classId + '/' + f.termId)))
        throw new InvalidPlan(
          'A fee structure already exists. Refresh and review the plan again.',
        );
      const created = await FeeStructure.insertMany(rows, {
        session,
        ordered: true,
      });
      await AuditLog.create(
        [
          {
            actorId: req.user!.id,
            entityType: 'SchoolYear',
            entityId: schoolYearId,
            action: 'fee_structure.batch_created',
            after: { name, ids: created.map((f) => f._id) },
          },
        ],
        { session },
      );
      return created.length;
    });
    res.status(201).json({ created: result });
  } catch (e) {
    if (e instanceof InvalidPlan || (e as { code?: number }).code === 11000) {
      res
        .status(409)
        .json({
          error:
            e instanceof InvalidPlan
              ? e.message
              : 'Schedules changed. Refresh before retrying.',
        });
      return;
    }
    next(e);
  }
}
