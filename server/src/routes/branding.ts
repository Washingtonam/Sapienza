import { Router } from 'express';
import { z } from 'zod';
import { currentSchool, resolveSchool, withSchool } from '../config/school.js';
import {
  SchoolSettings,
  defaultSchoolSettings,
  resolveSchoolSettings,
  themePresets,
} from '../models/SchoolSettings.js';
import { MediaAsset } from '../models/MediaAsset.js';
import { Role } from '../models/Role.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { writeAuditLog } from '../services/audit.js';

const router = Router();
const colour = z
  .string()
  .regex(/^#[a-fA-F0-9]{6}$/)
  .refine((value) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b <= 0.18333;
  });
const image = z
  .string()
  .max(280000)
  .regex(/^(?:data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*)?$/);
const input = z
  .object({
    schoolName: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .refine((s) => !['school name', 'sapienza'].includes(s.toLowerCase())),
    tagline: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .refine((s) => s.toLowerCase() !== 'tagline'),
    themePreset: z.enum(
      Object.keys(themePresets) as [
        keyof typeof themePresets,
        ...(keyof typeof themePresets)[],
      ],
    ),
    primary: colour,
    accent: colour,
    brandLogo: image.optional(),
    reportSignature: image.optional(),
    reportStamp: image.optional(),
  })
  .strict();

async function identity() {
  const saved = await SchoolSettings.findOne({ status: 'published' })
    .select('+brandLogo')
    .lean();
  const { schoolName, tagline, palette, themePreset } = resolveSchoolSettings(
    saved ?? defaultSchoolSettings,
  );
  const fallback =
    saved?.brandLogo === undefined
      ? await MediaAsset.findOne({ key: 'school.logo', isActive: true })
          .sort({ version: -1 })
          .select('url')
          .lean()
      : null;
  return {
    schoolName,
    tagline,
    palette,
    themePreset,
    code: currentSchool().code,
    logo:
      saved?.brandLogo ??
      (fallback?.url.startsWith('https://') ? fallback.url : ''),
  };
}
router.get('/login/:code', async (req, res, next) => {
  try {
    const school = resolveSchool(req.params.code);
    if (!school || school.code !== req.params.code.toUpperCase()) {
      res.sendStatus(404);
      return;
    }
    res.json(await withSchool(school.id, identity));
  } catch (e) {
    next(e);
  }
});
router.use(
  authenticate,
  requirePermission('content:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const roles = await Role.find({ _id: { $in: req.user!.roleIds } })
        .select('name permissions')
        .lean();
      if (
        req.user?.officeMode ||
        !roles.some((r) => ['admin', 'super_admin'].includes(r.name))
      ) {
        res.sendStatus(403);
        return;
      }
      res.locals.owner = roles.some((r) => r.name === 'super_admin');
      res.locals.media = roles.some((r) =>
        r.permissions.includes('media:manage'),
      );
      next();
    } catch (e) {
      next(e);
    }
  },
);
router.get('/', async (_, res, next) => {
  try {
    const marks = res.locals.owner
      ? await SchoolSettings.findOne({ status: 'published' })
          .select('reportSignature reportStamp')
          .lean()
      : null;
    res.json({
      ...(await identity()),
      owner: res.locals.owner,
      media: res.locals.media,
      reportSignature: marks?.reportSignature ?? '',
      reportStamp: marks?.reportStamp ?? '',
    });
  } catch (e) {
    next(e);
  }
});
router.put('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const data = input.safeParse(req.body);
    if (!data.success) {
      res
        .status(400)
        .json({
          error:
            'Check the school name, motto, colour contrast and image sizes.',
        });
      return;
    }
    const { primary, accent, themePreset, ...changes } = data.data;
    if (
      (changes.brandLogo !== undefined && !res.locals.media) ||
      ((changes.reportSignature !== undefined ||
        changes.reportStamp !== undefined) &&
        !res.locals.owner)
    ) {
      res.sendStatus(403);
      return;
    }
    const palette = { ...themePresets[themePreset].palette, primary, accent };
    const saved = await SchoolSettings.findOneAndUpdate(
      { status: 'published' },
      { $set: { ...changes, themePreset, palette } },
      { new: true, upsert: true, runValidators: true },
    );
    await writeAuditLog({
      request: req,
      actorId: req.user!.id,
      action: 'school_settings.updated',
      entityType: 'SchoolSettings',
      entityId: saved!.id,
      after: { fields: Object.keys(data.data) },
    });
    res.json({ settings: resolveSchoolSettings(saved!.toObject()) });
  } catch (e) {
    next(e);
  }
});
export default router;
