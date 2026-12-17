import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import { Role } from '../models/Role.js';
import {
  accessibleHelpPage,
  availableHelpArticles,
  bestHelpArticle,
  generateHelpAnswer,
  helpSourceFor,
  HelpAssistantUnavailableError,
  unsupportedHelpAnswer
} from '../services/help-assistant.js';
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
    const articles = availableHelpArticles(roleNames, permissions);
    const article = bestHelpArticle(input.question, articles);
    if (!article) {
      response.json({ answer: unsupportedHelpAnswer, sources: [] });
      return;
    }

    const source = helpSourceFor(article, roleNames);
    if (!source) {
      response.json({ answer: unsupportedHelpAnswer, sources: [] });
      return;
    }
    const currentPage = accessibleHelpPage(input.currentPath, roleNames, permissions);
    const answer = await generateHelpAnswer({
      article,
      currentPage,
      endpoint: env.HELP_CHAT_API_URL,
      model: env.HELP_CHAT_MODEL,
      apiKey: env.HELP_CHAT_API_KEY
    });
    response.json({ answer, sources: [source] });
  } catch (error) {
    if (error instanceof HelpAssistantUnavailableError) {
      response.status(503).json({ error: 'The help assistant is temporarily unavailable. Please try again or contact Support.' });
      return;
    }
    next(error);
  }
});

export default router;
