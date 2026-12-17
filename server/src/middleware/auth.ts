import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest, Permission } from '../types/auth.js';
import { readAccessToken } from '../services/tokens.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';

export function mayAccessWhilePasswordChangeRequired(path: string) {
  return path === '/me' || path === '/password';
}

export function isReadOnlyOfficeModeMethod(method: string, path?: string) {
  const normalizedMethod = method.toUpperCase();
  return ['GET', 'HEAD', 'OPTIONS'].includes(normalizedMethod)
    || (normalizedMethod === 'POST' && path === '/api/help/chat');
}

export function mayPreviewOffice(actualRoleNames: string[], requestedRole: string) {
  const canPreview = actualRoleNames.some((name) => ['super_admin', 'admin', 'bursar'].includes(name));
  return canPreview && (requestedRole !== 'super_admin' || actualRoleNames.includes('super_admin'));
}

export function hasEffectivePermission(rolePermissions: string[], permission: Permission, permissionCeiling?: Permission[]) {
  return rolePermissions.includes(permission) && (!permissionCeiling || permissionCeiling.includes(permission));
}

export function hasAnyEffectivePermission(rolePermissions: string[], permissions: Permission[], permissionCeiling?: Permission[]) {
  return permissions.some((permission) => hasEffectivePermission(rolePermissions, permission, permissionCeiling));
}

export async function authenticate(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  const header = request.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    response.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const tokenUser = readAccessToken(header.slice(7));
    const currentUser = await User.findById(tokenUser.id).select('email roleIds status mustChangePassword authVersion').lean();
    if (!currentUser || currentUser.status !== 'active') {
      response.status(401).json({ error: 'Account unavailable' });
      return;
    }
    if ((tokenUser.authVersion ?? 0) !== (currentUser.authVersion ?? 0)) {
      response.status(401).json({ error: 'Session expired. Sign in again.' });
      return;
    }
    if (currentUser.mustChangePassword && !mayAccessWhilePasswordChangeRequired(request.path)) {
      response.status(403).json({ error: 'Change your temporary password before continuing', passwordChangeRequired: true });
      return;
    }
    const actualRoles = await Role.find({ _id: { $in: currentUser.roleIds } }).select('_id name permissions').lean();
    const requestedOfficeMode = request.header('x-office-mode');
    let roleIds = currentUser.roleIds;
    let permissionCeiling: Permission[] | undefined;
    if (requestedOfficeMode) {
      if (!isReadOnlyOfficeModeMethod(request.method, request.originalUrl.split('?')[0])) {
        response.status(403).json({ error: 'Actions are disabled while previewing an office' });
        return;
      }
      const actualRoleNames = actualRoles.map((role) => role.name);
      if (!mayPreviewOffice(actualRoleNames, requestedOfficeMode)) {
        response.status(403).json({ error: 'Your account cannot preview this office mode' });
        return;
      }
      const selectedRole = await Role.findOne({ name: requestedOfficeMode }).select('_id').lean();
      if (!selectedRole) {
        response.status(400).json({ error: 'Unknown office mode' });
        return;
      }
      roleIds = [selectedRole._id];
      permissionCeiling = [...new Set(actualRoles.flatMap((role) => role.permissions as Permission[]))];
    }
    request.user = {
      id: String(currentUser._id),
      email: currentUser.email,
      roleIds,
      ...(permissionCeiling ? { permissionCeiling, officeMode: requestedOfficeMode } : {})
    };
    next();
  } catch {
    response.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requirePermission(permission: Permission | Permission[]) {
  return async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    if (!request.user) {
      response.status(401).json({ error: 'Authentication required' });
      return;
    }
    const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('permissions').lean();
    const required = Array.isArray(permission) ? permission : [permission];
    const allowed = roles.some((role) => hasAnyEffectivePermission(role.permissions, required, request.user!.permissionCeiling));
    if (!allowed) {
      response.status(403).json({ error: 'Insufficient permissions' });
      return;
    }
    next();
  };
}
