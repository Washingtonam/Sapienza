import type { SessionUser } from './api';

export function activeRoles(user: SessionUser | null) {
  if (!user?.roles) return [];
  const officeRoles = user.officeMode ? user.officeRoles ?? user.roles : user.roles;
  const selectedRoles = user.officeMode ? officeRoles.filter((role) => role.name === user.officeMode) : user.roles;
  if (!user.officeMode) return selectedRoles;
  const permissionCeiling = new Set(user.roles.flatMap((role) => role.permissions));
  return selectedRoles.map((role) => ({ ...role, permissions: role.permissions.filter((permission) => permissionCeiling.has(permission)) }));
}

export function roleNames(user: SessionUser | null) {
  return activeRoles(user).map((role) => role.name);
}

export function permissionNames(user: SessionUser | null) {
  return activeRoles(user).flatMap((role) => role.permissions);
}
