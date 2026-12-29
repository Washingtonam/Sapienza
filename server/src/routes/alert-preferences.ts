import { Router } from 'express';
import { z } from 'zod';
import { schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import {
  categories,
  personalCategories,
  preferences,
  Preferences,
} from '../services/alert-preferences.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await preferences(req.user!.id));
  } catch (error) {
    next(error);
  }
});
router.put('/school', requirePermission('users:manage'), save(true));
router.put('/personal', save(false));
function save(school: boolean) {
  const input = z
    .object({
      revision: z.number().int().nonnegative(),
      muted: z.array(z.enum(school ? categories : personalCategories)).max(5),
    })
    .strict();
  return async (
    req: AuthenticatedRequest,
    res: import('express').Response,
    next: import('express').NextFunction,
  ) => {
    try {
      const parsed = input.safeParse(req.body);
      if (!parsed.success) {
        res
          .status(400)
          .json({ error: 'Check the selected notification categories.' });
        return;
      }
      const actorId = req.user!.id;
      const key = school ? 'school' : actorId;
      const muted = [...new Set(parsed.data.muted)];
      const revision = parsed.data.revision;
      const changed = await schoolConnection().transaction(async (session) => {
        const before = await Preferences.findById(key).session(session);
        if ((before?.revision ?? 0) !== revision) return false;
        const record = before ?? new Preferences({ _id: key });
        const prior = [...record.muted];
        record.set({ muted, revision: revision + 1 });
        await record.save({ session });
        if (school)
          await AuditLog.create(
            [
              {
                actorId,
                action: 'notification_preferences.updated',
                entityType: 'AlertPreference',
                entityId: key,
                before: { muted: prior },
                after: { muted },
              },
            ],
            { session },
          );
        return true;
      });
      if (!changed) {
        res
          .status(409)
          .json({
            error:
              'These preferences changed elsewhere. Reload before saving again.',
          });
        return;
      }
      res.json(await preferences(actorId));
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        res
          .status(409)
          .json({ error: 'Reload the latest preferences before saving.' });
        return;
      }
      next(error);
    }
  };
}
export default router;
