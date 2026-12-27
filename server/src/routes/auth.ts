import { currentSchool, originalSchool, resolveSchool } from '../config/school.js';
import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { BootstrapState } from '../models/BootstrapState.js';
import { Role, defaultPermissions } from '../models/Role.js';
import { User } from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { createAccessToken } from '../services/tokens.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
const credentialsSchema = z.object({ email: z.string().email(), password: z.string().min(8) });
const loginSchema = z.object({ schoolCode: z.string().max(32).optional(), identifier: z.string().trim().min(1), password: z.string().min(8) });
const registrationSchema = credentialsSchema.extend({ firstName: z.string().min(1), lastName: z.string().min(1), setupKey: z.string().min(1) });

export function isInitialAdminSetupKeyValid(candidate: string, configured: string | undefined) {
  if (!configured) return false;
  const candidateBuffer = Buffer.from(candidate);
  const configuredBuffer = Buffer.from(configured);
  return candidateBuffer.length === configuredBuffer.length && timingSafeEqual(candidateBuffer, configuredBuffer);
}

async function getOrCreateRole(name: string) {
  return Role.findOneAndUpdate({ name }, { $setOnInsert: { name, permissions: defaultPermissions[name] ?? [] } }, { upsert: true, new: true });
}

router.post('/register', async (request, response, next) => {
  try {
    if (currentSchool() !== originalSchool) {
      response.status(403).json({error:'School provisioning required'});
      return;
    }
    const input = registrationSchema.parse(request.body);
    if (!isInitialAdminSetupKeyValid(input.setupKey, env.INITIAL_ADMIN_SETUP_KEY)) {
      response.status(403).json({ error: 'Initial administrator setup is unavailable or the setup key is invalid' });
      return;
    }
    if (await User.countDocuments() > 0) {
      response.status(403).json({ error: 'Accounts are provisioned by school administration' });
      return;
    }
    try {
      await BootstrapState.create({ _id: 'initial-admin', claimedAt: new Date() });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        response.status(403).json({ error: 'Initial administrator setup has already been claimed' });
        return;
      }
      throw error;
    }
    if (await User.exists({ email: input.email.toLowerCase() })) {
      await BootstrapState.deleteOne({ _id: 'initial-admin' });
      response.status(409).json({ error: 'An account with that email already exists' });
      return;
    }
    try {
      const roleName = 'super_admin';
      const role = await getOrCreateRole(roleName);
      const user = await User.create({ firstName: input.firstName, lastName: input.lastName, email: input.email.toLowerCase(), passwordHash: await bcrypt.hash(input.password, 12), roleIds: [role._id] });
      const token = createAccessToken({ id: String(user._id), email: user.email, roleIds: [role._id] });
      await writeAuditLog({ request, actorId: String(user._id), action: 'user.registered', entityType: 'User', entityId: String(user._id), after: { email: user.email, role: roleName } });
      response.status(201).json({ token, user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: roleName } });
    } catch (error) {
      if (await User.countDocuments() === 0) await BootstrapState.deleteOne({ _id: 'initial-admin' });
      throw error;
    }
  } catch (error) { next(error); }
});

router.post('/login', async (request, response, next) => {
  try {
    const input = loginSchema.parse(request.body);
    if (resolveSchool(input.schoolCode)?.id !== currentSchool().id) {
      response.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    const identifier = input.identifier.trim();
    const user = await User.findOne({ $or: [{ email: identifier.toLowerCase() }, { loginCode: identifier.toUpperCase() }] }).select('+passwordHash');
    if (!user || user.status !== 'active' || !(await bcrypt.compare(input.password, user.passwordHash))) {
      response.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    user.lastLoginAt = new Date();
    await user.save();
    const token = createAccessToken({ id: String(user._id), email: user.email, roleIds: user.roleIds, authVersion: user.authVersion });
    await writeAuditLog({ request, actorId: String(user._id), action: 'user.logged_in', entityType: 'User', entityId: String(user._id) });
    response.json({ token, user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, mustChangePassword: user.mustChangePassword } });
  } catch (error) { next(error); }
});

router.put('/password', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) }).parse(request.body);
    const user = await User.findById(request.user!.id).select('+passwordHash authVersion status email roleIds');
    if (!user || user.status !== 'active') { response.status(401).json({ error: 'Account unavailable' }); return; }
    if (!await bcrypt.compare(input.currentPassword, user.passwordHash)) {
      response.status(400).json({ error: 'Current password is incorrect' });
      return;
    }
    if (await bcrypt.compare(input.newPassword, user.passwordHash)) {
      response.status(400).json({ error: 'Choose a password different from your current password' });
      return;
    }
    user.passwordHash = await bcrypt.hash(input.newPassword, 12);
    user.mustChangePassword = false;
    user.authVersion = (user.authVersion ?? 0) + 1;
    await user.save();
    await writeAuditLog({ request, actorId: user.id, action: 'user.password_changed', entityType: 'User', entityId: user.id });
    const token = createAccessToken({ id: user.id, email: user.email, roleIds: user.roleIds, authVersion: user.authVersion });
    response.json({ success: true, token });
  } catch (error) { next(error); }
});

router.get('/me', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const [user, actualRoles] = await Promise.all([
      User.findById(request.user!.id).populate('roleIds', 'name permissions').lean(),
      Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean()
    ]);
    if (!user || user.status !== 'active') { response.status(401).json({ error: 'Account unavailable' }); return; }
    const roleNames = actualRoles.map((role) => role.name);
    const canPreviewOffices = roleNames.some((name) => ['super_admin', 'admin', 'bursar'].includes(name));
    const officeRoleNames = ['super_admin', 'admin', 'bursar', 'registrar', 'teacher', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'];
    const allowedOfficeNames = officeRoleNames.filter((name) => name !== 'super_admin' || roleNames.includes('super_admin'));
    const officeRoles = canPreviewOffices
      ? await Role.find({ name: { $in: allowedOfficeNames } }).select('name permissions').sort({ name: 1 }).lean()
      : [];
    response.json({ user: { id: user._id, email: user.email, firstName: user.firstName, lastName: user.lastName, mustChangePassword: user.mustChangePassword, roles: user.roleIds, officeModes: officeRoles.map((role) => role.name), officeRoles } });
  } catch (error) { next(error); }
});

export default router;
