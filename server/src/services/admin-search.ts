import type { Permission } from '../types/auth.js';

type SearchRole = { name: string; permissions: readonly string[] };

export type AdminSearchScopes = {
  students: boolean;
  classes: boolean;
  staff: boolean;
};

export function adminSearchScopes(roles: readonly SearchRole[], permissionCeiling?: readonly Permission[]): AdminSearchScopes {
  const isAdministrator = roles.some((role) => role.name === 'admin' || role.name === 'super_admin');
  const hasPermission = (permission: Permission) =>
    roles.some((role) => role.permissions.includes(permission))
    && (!permissionCeiling || permissionCeiling.includes(permission));

  return {
    students: isAdministrator && hasPermission('academics:read'),
    classes: isAdministrator && hasPermission('academics:read'),
    staff: isAdministrator && hasPermission('users:read')
  };
}

export function escapeSearchTerm(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
