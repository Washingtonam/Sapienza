import {json} from 'express';
import {uploads,downloadNotice} from '../services/notice-files.js';
import { SchoolClass } from '../models/Class.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { currentSchool, originalSchool } from '../config/school.js';
import { Router } from 'express';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { AlumniPost } from '../models/AlumniPost.js';
import { AlumniProfile } from '../models/AlumniProfile.js';
import { ContentPage } from '../models/ContentPage.js';
import { MediaAsset } from '../models/MediaAsset.js';
import { buildPublicNoticeQuery, Notice } from '../models/Notice.js';
import { defaultSchoolSettings, resolveSchoolSettings, SchoolSettings, themePresets } from '../models/SchoolSettings.js';
import { Role } from '../models/Role.js';
import { Student } from '../models/Student.js';
import { writeAuditLog } from '../services/audit.js';
import { hasVerifiedAlumniProfile, isPublicAlumniProfile } from '../services/alumni-access.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
const noticeInput = z.object({ title: z.string().min(1), body: z.string().min(1), category: z.string().min(1), audience: z.enum(['public', 'students', 'parents', 'staff', 'alumni','classes']).default('public'), publishAt: z.coerce.date(), expiresAt: z.coerce.date().optional(), status: z.enum(['draft', 'published', 'archived']).default('draft') });
const pageInput = z.object({ slug: z.string().min(1), title: z.string().min(1), sections: z.array(z.object({ key: z.string().min(1), heading: z.string().optional(), body: z.string().optional(), mediaKey: z.string().optional(), order: z.number().optional() })), status: z.enum(['draft', 'published']).default('draft') });
const mediaInput = z.object({ key: z.string().min(1), url: z.string().url(), storageProvider: z.string().min(1), publicId: z.string().optional(), altText: z.string().min(1), section: z.string().optional() });
const settingsInput = z.object({
  themePreset: z.enum(Object.keys(themePresets) as [keyof typeof themePresets, ...(keyof typeof themePresets)[]]).optional(),
  schoolName: z.string().trim().min(1).optional(),
  tagline: z.string().trim().min(1).optional(),
  palette: z.object({
    primary: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
    secondary: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
    accent: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
    background: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
    text: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional(),
    muted: z.string().regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/).optional()
  }).partial().optional()
});
const profileInput = z.object({ currentOccupation: z.string().trim().max(120).optional(), location: z.string().trim().max(120).optional(), biography: z.string().trim().max(2000).optional() }).strict();
const postInput = z.object({ title: z.string().min(1), body: z.string().min(1), status: z.enum(['draft', 'published']).default('draft') });

router.get('/notices', async (request, response, next) => {
  try {
    const now = new Date();
    const notices = await Notice.find(buildPublicNoticeQuery(now)).sort({ publishAt: -1, _id: -1 }).lean();
    notices.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
    response.json({ notices });
  } catch (error) { next(error); }
});

router.get('/notices/:id/files/:index',async(req,res,next)=>{
  try {await downloadNotice(res,buildPublicNoticeQuery(),String(req.params.id),String(req.params.index))}catch(error){next(error)}
});
router.get('/manage/notices/:id/files/:index',authenticate,requirePermission('content:manage'),async(req,res,next)=>{
  try {await downloadNotice(res,{},String(req.params.id),String(req.params.index))}catch(error){next(error)}
});

router.get('/manage/notices', authenticate, requirePermission('content:manage'), async (_request, response, next) => {
  try { response.json({ notices: await Notice.find().sort({ publishAt: -1 }).lean() }); } catch (error) { next(error); }
});

router.get('/pages', async (_request, response, next) => {
  try { response.json({ pages: await ContentPage.find({ status: 'published' }).sort({ title: 1 }).select('slug title sections').lean() }); } catch (error) { next(error); }
});

router.get('/pages/:slug', async (request, response, next) => {
  try {
    const page = await ContentPage.findOne({ slug: request.params.slug, status: 'published' }).lean();
    if (!page) { response.status(404).json({ error: 'Page not found' }); return; }
    response.json({ page });
  } catch (error) { next(error); }
});

router.get('/manage/pages', authenticate, requirePermission('content:manage'), async (_request, response, next) => {
  try { response.json({ pages: await ContentPage.find().sort({ title: 1 }).lean() }); } catch (error) { next(error); }
});

router.get('/manage/media', authenticate, requirePermission('media:manage'), async (_request, response, next) => {
  try { response.json({ media: await MediaAsset.find().sort({ key: 1, version: -1 }).lean() }); } catch (error) { next(error); }
});

router.get('/settings', async (_request, response, next) => {
  try {
    const active = await SchoolSettings.findOne({ status: 'published' }).lean();
    response.json({ settings: resolveSchoolSettings(active ?? defaultSchoolSettings) });
  } catch (error) { next(error); }
});

router.put('/settings', authenticate, requirePermission('content:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = settingsInput.parse(request.body);
    const nextSettings = resolveSchoolSettings(input);
    const settings = await SchoolSettings.findOneAndUpdate({ status: 'published' }, { ...nextSettings, status: 'published' }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'school_settings.updated', entityType: 'SchoolSettings', entityId: settings!.id, after: settings!.toObject() });
    response.json({ settings: resolveSchoolSettings(settings?.toObject() ?? nextSettings) });
  } catch (error) { next(error); }
});

router.put('/settings/bank-account', authenticate, requirePermission('users:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    if (!await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'super_admin' })) {
      response.status(403).json({ error: 'Only a Super Admin can update school bank details' });
      return;
    }
    const input = z.object({
      bankName: z.string().trim().min(1).max(120),
      bankAccountName: z.string().trim().min(1).max(120),
      bankAccountNumber: z.string().trim().min(1).max(34).regex(/^[A-Za-z0-9 -]+$/)
    }).parse(request.body);
    const settings = await SchoolSettings.findOneAndUpdate(
      { status: 'published' },
      { $set: input, $setOnInsert: { ...defaultSchoolSettings, status: 'published' } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'school_bank_account.updated',
      entityType: 'SchoolSettings',
      entityId: settings.id,
      after: { hasBankName: true, hasBankAccountName: true, hasBankAccountNumber: true }
    });
    response.json({ settings: resolveSchoolSettings(settings.toObject()) });
  } catch (error) { next(error); }
});

router.post('/media/upload-signature', authenticate, requirePermission('media:manage'), (_request, response) => {
  const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
  if (!cloudName || !apiKey || !apiSecret) {
    response.status(503).json({ error: 'Image uploads are not configured. Add the Cloudinary credentials to the server environment.' });
    return;
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = currentSchool() === originalSchool ? 'sapienza-school' : 'sms/' + currentSchool().id;
  const signature = createHash('sha1').update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest('hex');
  response.json({ cloudName, apiKey, timestamp, folder, signature });
});

router.get('/media', async (_request, response, next) => {
  try {
    const [media,settings]=await Promise.all([MediaAsset.find({isActive:true}).sort({key:1,version:-1}).lean(),SchoolSettings.findOne({status:'published'}).select('brandLogo schoolName').lean()]);
    if(settings?.brandLogo===undefined){response.json({media});return}
    const logo=settings.brandLogo?[{key:'school.logo',url:settings.brandLogo,altText:settings.schoolName+' logo'}]:[];
    response.json({media:[...logo,...media.filter(item=>item.key!=='school.logo')]});
  }catch(error){next(error)}
});

router.get('/alumni/posts', async (_request, response, next) => {
  try { response.json({ posts: await AlumniPost.find({ status: 'published' }).populate('authorId', 'firstName lastName').sort({ publishedAt: -1 }).lean() }); } catch (error) { next(error); }
});

router.get('/alumni/profiles', async (request, response, next) => {
  try {
    const graduationYear = request.query.graduationYear;
    if (graduationYear !== undefined && (typeof graduationYear !== 'string' || !/^\d{4}$/.test(graduationYear))) {
      response.status(400).json({ error: 'Invalid graduation year' });
      return;
    }
    const graduatedStudents = await Student.find({ enrollmentStatus: 'graduated' }).select('userId graduationYear').lean();
    const filter: Record<string, unknown> = { visibility: 'public' };
    if (graduationYear) filter.graduationYear = Number(graduationYear);
    const candidates = await AlumniProfile.find(filter).select('userId graduationYear visibility').lean();
    const studentsByUserId = new Map(graduatedStudents.map((student) => [String(student.userId), student]));
    const eligibleProfileIds = candidates.filter((profile) => isPublicAlumniProfile(
      studentsByUserId.get(String(profile.userId)),
      profile
    )).map((profile) => profile._id);
    const profiles = await AlumniProfile.find({ _id: { $in: eligibleProfileIds } })
      .select('userId graduationYear formerClass currentOccupation location biography visibility')
      .populate('userId', 'firstName lastName')
      .sort({ graduationYear: -1, formerClass: 1 })
      .lean();
    response.json({ profiles });
  } catch (error) { next(error); }
});

async function activeClasses(){
  const years=await SchoolYear.find({status:'active'}).distinct('_id');
  return SchoolClass.find({schoolYearId:{$in:years}}).select('name section arm').sort({name:1}).lean();
}
router.get('/manage/notice-classes',authenticate,requirePermission('content:manage'),async(_req,res,next)=>{
  try {res.json({classes:await activeClasses()});}catch(error){next(error)}
});

router.patch('/notices/:id/highlights', authenticate, requirePermission('content:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const { field, value } = z.object({ field:z.enum(['urgent','pinned']), value:z.boolean() }).strict().parse(request.body);
    const now = new Date();
    const notice = await Notice.findOneAndUpdate({
      _id:z.string().regex(/^[a-f0-9]{24}$/).parse(request.params.id),
      status:'published',publishAt:{$lte:now},
      $or:[{expiresAt:{$exists:false}},{expiresAt:{$gt:now}}],
      [field]:{$ne:value}
    },{$set:{[field]:value}},{new:true});
    if(!notice){
      response.status(409).json({error:'This notice changed or is no longer live. Refresh before continuing.'});
      return;
    }
    await writeAuditLog({request,actorId:request.user!.id,action:'notice.highlighted',entityType:'Notice',entityId:notice.id,after:{[field]:value}});
    response.json({notice});
  } catch(error){next(error)}
});

const publication = noticeInput.extend({
  requireAcknowledgement:z.boolean().optional(),
  urgent:z.boolean().optional(),
  pinned:z.boolean().optional(),
  uploads: uploads.optional(),
  classIds:z.array(z.string().regex(/^[a-f0-9]{24}$/)).default([]),
  classTarget:z.enum(['students','parents','both']).optional(),
  intent: z.enum(['draft', 'now', 'schedule']).optional(),
  updatedAt: z.string().datetime().optional()
});

for (const method of ['post', 'put'] as const) {
  router[method](method === 'post' ? '/notices' : '/notices/:id', authenticate, requirePermission('content:manage'), json({type:'application/vnd.notice+json',limit:'5mb'}), async (request: AuthenticatedRequest, response, next) => {
    try {
      const { intent, updatedAt, uploads: attachments, ...fields } = publication.parse(request.body);
      const input={...fields,...attachments,classNames:[] as string[]};
      if(input.audience==='classes'){
        const selected=new Set(input.classIds);
        const classes=(await activeClasses()).filter(c=>selected.has(String(c._id)));
        if(!input.classTarget || !selected.size || classes.length!==input.classIds.length){
          response.status(400).json({error:'Choose valid classes from the active session and a recipient group.'});return;
        }
        input.classIds=classes.map(c=>String(c._id));
        input.classNames=classes.map(c=>c.name);
      } else if(input.classIds.length || input.classTarget){
        response.status(400).json({error:'Select the class audience for class notices.'});return;
      }
      const now = new Date();
      if (intent) {
        input.status = intent === 'draft' ? 'draft' : 'published';
        if (intent !== 'schedule') input.publishAt = now;
        else if (input.publishAt <= now) {
          response.status(400).json({ error: 'Choose a future publication time in WAT.' });
          return;
        }
      }
      if (input.expiresAt && input.expiresAt <= input.publishAt) {
        response.status(400).json({ error: 'Notice expiry must be after publication' });
        return;
      }
      const editing = method === 'put';
      if (editing && (!updatedAt || !intent || !/^[a-f\d]{24}$/i.test(String(request.params.id)))) {
        response.status(400).json({ error: 'Invalid notice revision' });
        return;
      }
      const notice = editing ? await Notice.findOneAndUpdate({
        _id: request.params.id, updatedAt: new Date(updatedAt!),
        $or: [{ status: 'draft' }, { status: 'published', publishAt: { $gt: now } }]
      }, { $set: input, $unset: { ...(!input.expiresAt && {expiresAt:1}), ...(!input.classTarget && {classTarget:1}) } }, { new: true, runValidators: true })
        : await Notice.create({ ...input, createdBy: request.user!.id });
      if (!notice) {
        response.status(409).json({ error: 'This notice changed or went live. Refresh before editing.' });
        return;
      }
      const {fileBytes, ...metadata}=notice.toObject();
      await writeAuditLog({ request, actorId: request.user!.id, action: editing ? 'notice.updated' : 'notice.created', entityType: 'Notice', entityId: notice.id, after: metadata });
      response.status(editing ? 200 : 201).json({ notice: metadata });
    } catch (error) { next(error); }
  });
}

router.post('/pages', authenticate, requirePermission('content:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = pageInput.parse(request.body);
    const page = await ContentPage.findOneAndUpdate({ slug: input.slug }, { ...input, updatedBy: request.user!.id }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'content_page.updated', entityType: 'ContentPage', entityId: page!.id, after: page!.toObject() });
    response.json({ page });
  } catch (error) { next(error); }
});

router.post('/media', authenticate, requirePermission('media:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = mediaInput.parse(request.body);
    const previous = await MediaAsset.find({ key: input.key }).sort({ version: -1 }).limit(1).lean();
    const version = (previous[0]?.version ?? 0) + 1;
    await MediaAsset.updateMany({ key: input.key, isActive: true }, { $set: { isActive: false } });
    const media = await MediaAsset.create({ ...input, version, uploadedBy: request.user!.id, isActive: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'media.replaced', entityType: 'MediaAsset', entityId: media.id, before: previous[0], after: media.toObject() });
    response.status(201).json({ media });
  } catch (error) { next(error); }
});

router.post('/media/:key/rollback/:version', authenticate, requirePermission('media:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const version = Number(request.params.version);
    if (!Number.isInteger(version) || version < 1) { response.status(400).json({ error: 'Invalid media version' }); return; }
    const target = await MediaAsset.findOne({ key: request.params.key, version }).lean();
    if (!target) { response.status(404).json({ error: 'Media version not found' }); return; }
    await MediaAsset.updateMany({ key: request.params.key }, { $set: { isActive: false } });
    await MediaAsset.updateOne({ _id: target._id }, { $set: { isActive: true } });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'media.rolled_back', entityType: 'MediaAsset', entityId: String(target._id), after: { key: target.key, version } });
    response.json({ media: { ...target, isActive: true } });
  } catch (error) { next(error); }
});

router.use(authenticate);
router.get('/alumni/me', async (request: AuthenticatedRequest, response, next) => {
  try {
    const [student, profile] = await Promise.all([
      Student.findOne({ userId: request.user!.id }).select('enrollmentStatus graduationYear').lean(),
      AlumniProfile.findOne({ userId: request.user!.id }).lean()
    ]);
    if (!hasVerifiedAlumniProfile(student, profile)) { response.status(403).json({ error: 'An administrator must verify graduation before an alumni profile is available' }); return; }
    response.json({ profile });
  } catch (error) { next(error); }
});

router.put('/alumni/me', async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = profileInput.parse(request.body);
    const [student, currentProfile] = await Promise.all([
      Student.findOne({ userId: request.user!.id }).select('enrollmentStatus graduationYear').lean(),
      AlumniProfile.findOne({ userId: request.user!.id }).lean()
    ]);
    if (!hasVerifiedAlumniProfile(student, currentProfile)) { response.status(403).json({ error: 'An administrator must verify graduation and create the alumni profile before it can be edited' }); return; }
    const before = currentProfile!;
    const profile = await AlumniProfile.findByIdAndUpdate(before._id, { $set: input }, { new: true, runValidators: true });
    if (!profile) { response.status(404).json({ error: 'Alumni profile not found' }); return; }
    await writeAuditLog({ request, actorId: request.user!.id, action: 'alumni.profile_updated', entityType: 'AlumniProfile', entityId: profile.id, before, after: profile.toObject() });
    response.json({ profile });
  } catch (error) { next(error); }
});

router.post('/alumni/posts', requirePermission('alumni:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = postInput.parse(request.body);
    const post = await AlumniPost.create({ ...input, authorId: request.user!.id, publishedAt: input.status === 'published' ? new Date() : undefined });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'alumni.post_created', entityType: 'AlumniPost', entityId: post.id, after: post.toObject() });
    response.status(201).json({ post });
  } catch (error) { next(error); }
});

export default router;
