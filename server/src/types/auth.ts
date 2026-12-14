import type { Request } from 'express';
import type { Types } from 'mongoose';

export type Permission =
  | 'users:read'
  | 'users:manage'
  | 'roles:manage'
  | 'audit:read'
  | 'admissions:manage'
  | 'guardians:manage'
  | 'academics:read'
  | 'academics:manage'
  | 'academics:enroll'
  | 'records:read'
  | 'records:manage'
  | 'records:publish'
  | 'records:schoolwide'
  | 'records:submit'
  | 'finance:read'
  | 'finance:manage'
  | 'finance:invoice:submit'
  | 'finance:invoice:approve'
  | 'finance:payment:approve'
  | 'finance:gating:manage'
  | 'cbt:read'
  | 'cbt:manage'
  | 'cbt:attempt'
  | 'content:manage'
  | 'media:manage'
  | 'alumni:manage'
  | 'support:manage'
  | 'support:assigned'
  | 'inventory:read'
  | 'inventory:manage'
  | 'maintenance:submit'
  | 'maintenance:manage'
  | 'staff:clock'
  | 'staff:clock:manage'
  | 'staff:attendance:read'
  | 'attendance:notifications:manage'
  | 'welfare:health:read'
  | 'welfare:health:manage'
  | 'welfare:conduct:read'
  | 'welfare:conduct:manage'
  | 'reports:read';

export type AuthenticatedUser = {
  id: string;
  email: string;
  roleIds: Types.ObjectId[];
  authVersion?: number;
  permissionCeiling?: Permission[];
  officeMode?: string;
};

export type AuthenticatedRequest = Request & { user?: AuthenticatedUser };
