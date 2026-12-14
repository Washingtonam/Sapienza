import { describe, expect, it } from 'vitest';
import type { SessionUser } from '../../client/src/api';
import { activeRoles, permissionNames } from '../../client/src/workspace-permissions';

const user: SessionUser = {
  id: 'admin-1',
  email: 'admin@example.com',
  firstName: 'School',
  lastName: 'Admin',
  roles: [{ name: 'super_admin', permissions: ['users:read', 'finance:read'] }],
  officeModes: ['bursar'],
  officeMode: 'bursar',
  officeRoles: [{ name: 'bursar', permissions: ['finance:read', 'finance:manage', 'users:manage'] }]
};

describe('office preview workspace permissions', () => {
  it('uses only the selected office role and intersects it with the actor permission ceiling', () => {
    expect(activeRoles(user)).toEqual([{ name: 'bursar', permissions: ['finance:read'] }]);
    expect(permissionNames(user)).toEqual(['finance:read']);
  });

  it('retains the actor permissions outside office preview', () => {
    const ownAccess = { ...user, officeMode: undefined };
    expect(permissionNames(ownAccess)).toEqual(['users:read', 'finance:read']);
  });
});
