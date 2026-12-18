import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { Role } from '../models/Role.js';
import { answerHelpQuestion } from '../services/help-assistant.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
const chatInput = z.object({
  question: z.string().trim().min(2).max(1000),
  currentPath: z.string().regex(/^\/[^?#\s]*$/).max(180)
}).strict();

router.use(authenticate);

router.post('/chat', async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = chatInput.parse(request.body);
    const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('name permissions').lean();
    const roleNames = roles.map((role) => role.name);
    const assignedPermissions = [...new Set(roles.flatMap((role) => role.permissions))];
    const permissionCeiling = request.user!.permissionCeiling
      ? new Set<string>(request.user!.permissionCeiling)
      : undefined;
    const permissions = permissionCeiling
      ? assignedPermissions.filter((permission) => permissionCeiling.has(permission))
      : assignedPermissions;
    response.json(await answerHelpQuestion({
      question: input.question,
      currentPath: input.currentPath,
      roleNames,
      permissions,
      userId: request.user!.id
    }));
  } catch (error) {
    next(error);
  }
});

export default router;
