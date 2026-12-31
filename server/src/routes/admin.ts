import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { AuditLog } from '../models/AuditLog.js';
import { hasIncompatibleRoleCombination, Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { Staff } from '../models/Staff.js';
import { Student } from '../models/Student.js';
import { SchoolClass } from '../models/Class.js';
import { SchoolSettings, defaultSchoolSettings, resolveSchoolSettings } from '../models/SchoolSettings.js';
import { adminSearchScopes, escapeSearchTerm } from '../services/admin-search.js';
import { createSchoolCodePrefix, createSchoolLoginCode } from '../services/login-codes.js';
import { decryptStaffNin, encryptStaffNin, isStaffNinEncryptionConfigured } from '../services/staff-national-id.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);

async function isSuperAdminAccount(userId: string) {
  const superAdminRole = await Role.findOne({ name: 'super_admin' }).select('_id');
  return Boolean(superAdminRole && await User.exists({ _id: userId, roleIds: superAdminRole._id }));
}

async function isSuperAdminActor(roleIds: unknown[]) {
  return Boolean(await Role.exists({ _id: { $in: roleIds }, name: 'super_admin' }));
}

router.get('/audit-logs', requirePermission('audit:read'), async (request, response, next) => {
  try {
    const f = z.object({
      entityType: z.string().trim().min(1).max(100).optional(),
      entityId: z.string().trim().min(1).max(100).optional(),
      action: z.string().trim().min(1).max(100).optional(),
      search: z.string().trim().max(100).optional(),
      from: z.string().datetime().optional(),
      until: z.string().datetime().optional(),
      cursor: z.string().regex(/^\d{13}_[a-f0-9]{24}$/).optional()
    }).parse(request.query);
    if (f.from && f.until && Date.parse(f.from) >= Date.parse(f.until)) {
      response.status(400).json({error:'Check the date range.'}); return;
    }
    const filter: Record<string,unknown> = {};
    for(const key of ['entityType','entityId','action'] as const) if(f[key]) filter[key]=f[key];
    if(f.from || f.until) filter.createdAt = {
      ...(f.from && {$gte:new Date(f.from)}), ...(f.until && {$lt:new Date(f.until)})
    };
    if(f.search) {
      const pattern = new RegExp(escapeSearchTerm(f.search),'i');
      const actors = await User.find({$expr:{$regexMatch:{
        input:{$concat:[{$ifNull:['$firstName','']},' ',{$ifNull:['$lastName','']}]},regex:pattern
      }}}).distinct('_id');
      filter.$or = [{action:pattern},{entityType:pattern},{entityId:pattern},{actorId:{$in:actors}},
        ...('system'.includes(f.search.toLowerCase())?[{actorId:null}]:[])];
    }
    if(f.cursor) {
      const [time,id]=f.cursor.split('_');
      const date=new Date(Number(time));
      filter.$and=[{$or:[{createdAt:{$lt:date}},{createdAt:date,_id:{$lt:id}}]}];
    }
    const limit=f.entityId?50:100;
    const rows = await AuditLog.find(filter)
      .select('actorId action entityType entityId createdAt before.roles after.roles before.status after.status')
      .populate({path:'actorId',select:'firstName lastName',transform:(doc,id)=>doc??id})
      .sort({createdAt:-1,_id:-1}).limit(limit+1).lean();
    const logs=rows.slice(0,limit).map(({before,after,...log})=>{
      const describe=(value:unknown)=>{
        const data=value as {roles?:unknown,status?:unknown}|undefined;
        if(log.action==='user.roles_updated' && Array.isArray(data?.roles))
          return data.roles.filter(v=>typeof v==='string').map(v=>v==='super_admin'?'School Owner':v.replace(/_/g,' ')).join(', ');
        if(log.action==='user.status_updated' && typeof data?.status==='string') return data.status;
      };
      return {...log, previous:describe(before), current:describe(after)};
    });
    const last=logs[logs.length-1];
    response.json({logs,nextCursor:rows.length>limit?last.createdAt.getTime()+'_'+last._id:null});
  } catch (error) { next(error); }
});

router.get('/users', requirePermission('users:read'), async (_request, response, next) => {
  try {
    const users = await User.find().select('firstName lastName email loginCode status mustChangePassword roleIds lastLoginAt').populate('roleIds', 'name').sort({ lastName: 1, firstName: 1 }).lean();
    response.json({ users });
  } catch (error) { next(error); }
});

router.get('/search', async (request: AuthenticatedRequest, response, next) => {
  try {
    const { q } = z.object({ q: z.string().trim().min(2).max(80) }).parse(request.query);
    const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('name permissions').lean();
    const scopes = adminSearchScopes(roles, request.user!.permissionCeiling);
    if (!roles.some((role) => role.name === 'admin' || role.name === 'super_admin')) {
      response.status(403).json({ error: 'School administration search is available to administrators only' });
      return;
    }

    const expression = new RegExp(escapeSearchTerm(q), 'i');
    const needsMatchingUsers = scopes.students || scopes.staff;
    const matchingUsers = needsMatchingUsers
      ? await User.find({ status: 'active', $or: [{ firstName: expression }, { lastName: expression }, { email: expression }] })
        .select('_id')
        .sort({ lastName: 1, firstName: 1 })
        .limit(100)
        .lean()
      : [];
    const matchingUserIds = matchingUsers.map((user) => user._id);

    const [students, staff, classes] = await Promise.all([
      scopes.students ? Student.find({ $or: [{ admissionNumber: expression }, { userId: { $in: matchingUserIds } }] })
        .select('admissionNumber userId classId enrollmentStatus')
        .populate('userId', 'firstName lastName')
        .populate('classId', 'name level')
        .sort({ admissionNumber: 1 })
        .limit(8)
        .lean() : Promise.resolve([]),
      scopes.staff ? Staff.find({
        employmentStatus: { $ne: 'ended' },
        $or: [{ employeeNumber: expression }, { jobTitle: expression }, { department: expression }, { userId: { $in: matchingUserIds } }]
      })
        .select('employeeNumber jobTitle department userId')
        .populate({ path: 'userId', select: 'firstName lastName email', match: { status: 'active' } })
        .sort({ employeeNumber: 1 })
        .limit(8)
        .lean() : Promise.resolve([]),
      scopes.classes ? SchoolClass.find({ $or: [{ name: expression }, { level: expression }] })
        .select('name level')
        .sort({ level: 1, name: 1 })
        .limit(8)
        .lean() : Promise.resolve([])
    ]);

    response.json({ students: students.filter((student) => student.userId), staff: staff.filter((member) => member.userId), classes });
  } catch (error) { next(error); }
});

router.patch('/users/:id/profile', requirePermission('users:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.object({
      firstName: z.string().trim().min(1).max(100),
      lastName: z.string().trim().min(1).max(100),
      email: z.string().trim().email().max(254)
    }).parse(request.body);
    const user = await User.findById(request.params.id);
    if (!user) { response.status(404).json({ error: 'User not found' }); return; }
    if (await isSuperAdminAccount(user.id) && !await isSuperAdminActor(request.user!.roleIds)) {
      response.status(403).json({ error: 'Only a Super Admin can edit another Super Admin account' });
      return;
    }
    const email = input.email.toLowerCase();
    if (await User.exists({ _id: { $ne: user._id }, email })) {
      response.status(409).json({ error: 'An account with that email already exists' });
      return;
    }
    const before = { firstName: user.firstName, lastName: user.lastName, email: user.email };
    user.firstName = input.firstName;
    user.lastName = input.lastName;
    user.email = email;
    await user.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'user.profile_updated',
      entityType: 'User',
      entityId: user.id,
      before,
      after: { firstName: user.firstName, lastName: user.lastName, email: user.email }
    });
    response.json({ user: { _id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email } });
  } catch (error) { next(error); }
});

router.get('/staff', requirePermission('users:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const canViewNin = Boolean(await Role.exists({ _id: { $in: request.user!.roleIds }, name: { $in: ['admin', 'super_admin'] } }));
    let staffQuery = Staff.find()
      .populate('userId', 'firstName lastName email')
      .sort({ employeeNumber: 1 });
    if (canViewNin) staffQuery = staffQuery.select('+nationalIdEncrypted');
    const staffProfiles = await staffQuery.lean();
    const staff = staffProfiles.map((profile) => {
      const { nationalIdEncrypted, ...visibleProfile } = profile;
      return {
        ...visibleProfile,
        ...(canViewNin && nationalIdEncrypted ? { nationalId: decryptStaffNin(nationalIdEncrypted) } : {})
      };
    });
    response.json({ staff });
  } catch (error) { next(error); }
});

router.post('/users/staff', requirePermission('users:manage'), createRosterStaff);
export async function createRosterStaff(request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) {
  let userId: string | undefined;
  try {
    const input = z.object({
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().min(1),
      email: z.string().email(),
      password: z.string().min(8),
      roleName: z.enum(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive']),
      jobTitle: z.string().trim().min(1),
      department: z.string().trim().optional(),
      hireDate: z.coerce.date().optional(),
      phoneNumber: z.string().trim().max(40).optional(),
      nationalId: z.string().trim().min(1).max(64).optional()
    }).parse(request.body);
    if (input.nationalId && !isStaffNinEncryptionConfigured()) {
      response.status(503).json({ error: 'NIN storage is unavailable until STAFF_NIN_ENCRYPTION_KEY is configured' });
      return;
    }
    const existing = await User.findOne({ email: input.email.toLowerCase() }).select('_id');
    const role = await Role.findOne({ name: input.roleName }).select('_id');
    if (existing) { response.status(409).json({ error: 'An account with that email already exists' }); return; }
    if (!role) { response.status(500).json({ error: 'Staff role is not configured' }); return; }
    const savedSettings = await SchoolSettings.findOne({ status: 'published' }).lean();
    const settings = resolveSchoolSettings(savedSettings ?? defaultSchoolSettings);
    const prefix = createSchoolCodePrefix(settings.schoolName, settings.tagline);
    const loginCode = await createSchoolLoginCode(async (code) => Boolean(
      await User.exists({ loginCode: code }) || await Staff.exists({ employeeNumber: code })
    ), prefix);
    if (!loginCode) { response.status(503).json({ error: 'Unable to generate a staff login code. Please try again.' }); return; }
    const user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email.toLowerCase(),
      loginCode,
      passwordHash: await bcrypt.hash(input.password, 12),
      roleIds: [role._id]
    });
    userId = user.id;
    const staff = await Staff.create({
      userId: user._id,
      employeeNumber: loginCode,
      jobTitle: input.jobTitle,
      department: input.department,
      hireDate: input.hireDate,
      phoneNumber: input.phoneNumber || undefined,
      ...(input.nationalId ? { nationalIdEncrypted: encryptStaffNin(input.nationalId) } : {})
    });
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'staff.account_created',
      entityType: 'Staff',
      entityId: staff.id,
      after: {
        userId: user.id,
        email: user.email,
        role: input.roleName,
        employeeNumber: staff.employeeNumber,
        jobTitle: staff.jobTitle,
        hasPhoneNumber: Boolean(input.phoneNumber),
        hasNationalId: Boolean(input.nationalId)
      }
    });
    response.status(201).json({
      user: { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email, loginCode: user.loginCode },
      staff
    });
  } catch (error) {
    if (userId) {
      await Staff.deleteOne({ userId });
      await User.findByIdAndDelete(userId);
    }
    next(error);
  }
}

router.post('/users/parents', requirePermission('users:manage'), createRosterParent);
export async function createRosterParent(request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) {
  let userId: string | undefined;
  try {
    const input = z.object({
      firstName: z.string().trim().min(1),
      lastName: z.string().trim().min(1),
      email: z.string().email(),
      password: z.string().min(8)
    }).parse(request.body);
    const existing = await User.findOne({ email: input.email.toLowerCase() }).select('_id');
    const role = await Role.findOne({ name: 'parent' }).select('_id');
    if (existing) { response.status(409).json({ error: 'An account with that email already exists' }); return; }
    if (!role) { response.status(500).json({ error: 'Parent role is not configured' }); return; }
    const user = await User.create({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email.toLowerCase(),
      passwordHash: await bcrypt.hash(input.password, 12),
      roleIds: [role._id],
      mustChangePassword: true
    });
    userId = user.id;
    await writeAuditLog({ request, actorId: request.user!.id, action: 'parent.account_created', entityType: 'User', entityId: user.id, after: { email: user.email } });
    response.status(201).json({ user: { id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email } });
  } catch (error) {
    if (userId) await User.findByIdAndDelete(userId);
    next(error);
  }
}

router.patch('/users/:id/password', requirePermission('users:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.object({ password: z.string().min(8) }).parse(request.body);
    const targetUserId = request.params.id;
    if (typeof targetUserId !== 'string') {
      response.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    if (targetUserId === request.user!.id) {
      response.status(400).json({ error: 'Use the password-change screen to update your own password' });
      return;
    }
    if (await isSuperAdminAccount(targetUserId) && !await isSuperAdminActor(request.user!.roleIds)) {
      response.status(403).json({ error: 'Only a Super Admin can reset another Super Admin password' });
      return;
    }
    const user = await User.findById(targetUserId).select('+passwordHash authVersion');
    if (!user) { response.status(404).json({ error: 'User not found' }); return; }
    user.passwordHash = await bcrypt.hash(input.password, 12);
    user.mustChangePassword = false;
    user.authVersion = (user.authVersion ?? 0) + 1;
    await user.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'user.password_reset', entityType: 'User', entityId: user.id });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.patch('/users/:id/status', requirePermission('users:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.object({ status: z.enum(['active', 'suspended', 'archived']) }).parse(request.body);
    const targetUserId = request.params.id;
    if (typeof targetUserId !== 'string') {
      response.status(400).json({ error: 'Invalid user ID' });
      return;
    }
    if (targetUserId === request.user!.id && input.status !== 'active') {
      response.status(400).json({ error: 'You cannot suspend or archive your own account' });
      return;
    }
    if (await isSuperAdminAccount(targetUserId) && !await isSuperAdminActor(request.user!.roleIds)) {
      response.status(403).json({ error: 'Only a Super Admin can change another Super Admin account status' });
      return;
    }
    const user = await User.findById(targetUserId).select('status authVersion');
    if (!user) { response.status(404).json({ error: 'User not found' }); return; }
    const before = user.status;
    user.status = input.status;
    user.authVersion = (user.authVersion ?? 0) + 1;
    await user.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'user.status_updated', entityType: 'User', entityId: user.id, before: { status: before }, after: { status: user.status } });
    response.json({ userId: user.id, status: user.status });
  } catch (error) { next(error); }
});

router.get('/roles', requirePermission('users:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const actorRoles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean();
    const isSuperAdmin = actorRoles.some((role) => role.name === 'super_admin');
    const roles = await Role.find(isSuperAdmin ? {} : { name: { $ne: 'super_admin' } }).select('name permissions').sort({ name: 1 }).lean();
    response.json({ roles });
  } catch (error) { next(error); }
});

router.patch('/users/:id/roles', requirePermission('users:manage'), requirePermission('roles:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const ids = z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(100);
    const input = z.object({ roleIds: ids.min(1), expectedRoleIds: ids }).parse(request.body);
    const [user, roles] = await Promise.all([User.findById(request.params.id), Role.find({ _id: { $in: input.roleIds } })]);
    if (!user || roles.length !== input.roleIds.length) { response.status(404).json({ error: 'User or role not found' }); return; }
    if (user.id === request.user!.id) {
      response.status(403).json({ error: 'You cannot change your own roles.' }); return;
    }
    const before = user.roleIds.map(String);
    const previous = await Role.find({ _id: { $in: before } }).select('name').lean();
    if (!before.every(id => input.expectedRoleIds.includes(id)) || before.length !== input.expectedRoleIds.length) {
      response.status(409).json({ error: 'Roles changed. Reload this account before editing.' }); return;
    }
    if ([...previous, ...roles].some(role => ['admin','super_admin'].includes(role.name)) && !await isSuperAdminActor(request.user!.roleIds)) {
      response.status(403).json({ error: 'Only a School Owner can change administrator or owner roles.' }); return;
    }
    if (before.length === roles.length && before.every(id => input.roleIds.includes(id))) {
      response.json({ userId: user.id, roleIds: before }); return;
    }
    if (hasIncompatibleRoleCombination(roles.map((role) => role.name))) {
      response.status(400).json({ error: 'Student and staff roles cannot be assigned to the same account' });
      return;
    }
    if (roles.some((role) => role.name === 'teacher') && !await Staff.exists({ userId: user._id, employmentStatus: 'active' })) {
      response.status(400).json({ error: 'Create an active staff profile before assigning the teacher role' });
      return;
    }
    const updated = await User.updateOne({ _id: user._id, roleIds: user.roleIds },
      { $set: { roleIds: input.roleIds }, $inc: { authVersion: 1 } });
    if (!updated.matchedCount) {
      response.status(409).json({ error: 'Roles changed. Reload this account before editing.' }); return;
    }
    await writeAuditLog({ request, actorId: request.user!.id, action: 'user.roles_updated', entityType: 'User', entityId: user.id,
      before: { roleIds: before, roles: previous.map(role => role.name) },
      after: { roleIds: input.roleIds, roles: roles.map(role => role.name) } });
    response.json({ userId: user.id, roleIds: input.roleIds });
  } catch (error) { next(error); }
});

export default router;
