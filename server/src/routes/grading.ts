import { Router } from 'express';
import { z } from 'zod';
import { Role } from '../models/Role.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { writeAuditLog } from '../services/audit.js';
import { bandsSchema, defaults, Scale } from '../services/grading.js';
import { sections } from './class-structure.js';

const router = Router();
const scopes = ['school', ...sections.map((s) => s.name)];
const editable = async (req: AuthenticatedRequest) =>
  Boolean(
    await Role.exists({
      _id: { $in: req.user!.roleIds },
      name: { $in: ['admin', 'super_admin', 'head_teacher'] },
    }),
  );
router.use(requirePermission('academics:manage'));
router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json({
      scopes,
      defaults,
      editable: await editable(req),
      scales: await Scale.find().lean(),
    });
  } catch (error) {
    next(error);
  }
});
router.put('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!(await editable(req))) {
      res
        .status(403)
        .json({
          error: 'Only administrators and head teachers may change grading.',
        });
      return;
    }
    const input = z
      .object({
        scope: z.string().refine((s) => scopes.includes(s)),
        revision: z.number().int().nonnegative(),
        bands: bandsSchema.nullable(),
      })
      .safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: input.error.issues[0].message });
      return;
    }
    const { scope, revision, bands } = input.data;
    const before = await Scale.findById(scope).lean();
    const scale = await Scale.findOneAndUpdate(
      { _id: scope, revision },
      {
        $inc: { revision: 1 },
        ...(bands ? { $set: { bands } } : { $unset: { bands: 1 } }),
      },
      { upsert: revision === 0, new: true, setDefaultsOnInsert: false },
    ).lean();
    if (!scale) {
      res
        .status(409)
        .json({ error: 'Grading changed. Refresh before editing again.' });
      return;
    }
    await writeAuditLog({
      request: req,
      actorId: req.user!.id,
      action: 'grading.updated',
      entityType: 'GradingScale',
      entityId: scope,
      before,
      after: scale,
    });
    res.json({ scale });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      res
        .status(409)
        .json({ error: 'Grading changed. Refresh before editing again.' });
      return;
    }
    next(error);
  }
});
export default router;
