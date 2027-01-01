import { Schema } from 'mongoose';
import { model } from '../config/school.js';
import type { Permission } from '../types/auth.js';

const roleSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  permissions: { type: [String], required: true, default: [] }
}, { timestamps: true });

export const Role = model('Role', roleSchema);
export const defaultPermissions: Record<string, Permission[]> = {
  super_admin: ['users:read', 'users:manage', 'roles:manage', 'audit:read', 'admissions:manage', 'guardians:manage', 'attendance:notifications:manage', 'academics:read', 'academics:manage', 'academics:enroll', 'records:read', 'records:manage', 'records:publish', 'records:schoolwide', 'finance:read', 'finance:manage', 'finance:invoice:submit', 'finance:invoice:approve', 'finance:payment:approve', 'finance:gating:manage', 'cbt:read', 'cbt:manage', 'cbt:attempt', 'content:manage', 'media:manage', 'alumni:manage', 'support:manage', 'inventory:read', 'inventory:manage', 'maintenance:submit', 'maintenance:manage', 'staff:clock', 'staff:clock:manage', 'staff:attendance:read', 'welfare:health:read', 'welfare:conduct:read', 'welfare:conduct:manage', 'reports:read'],
  admin: ['users:read', 'users:manage', 'roles:manage', 'audit:read', 'admissions:manage', 'guardians:manage', 'attendance:notifications:manage', 'academics:read', 'academics:manage', 'academics:enroll', 'records:read', 'records:manage', 'records:publish', 'records:schoolwide', 'finance:read', 'finance:manage', 'finance:invoice:submit', 'finance:invoice:approve', 'finance:payment:approve', 'finance:gating:manage', 'cbt:read', 'cbt:manage', 'cbt:attempt', 'content:manage', 'media:manage', 'alumni:manage', 'support:manage', 'inventory:read', 'inventory:manage', 'maintenance:submit', 'maintenance:manage', 'staff:clock', 'staff:clock:manage', 'staff:attendance:read', 'welfare:health:read', 'welfare:conduct:read', 'welfare:conduct:manage', 'reports:read'],
  head_teacher: ['academics:read', 'academics:manage', 'academics:enroll', 'records:read', 'records:manage', 'records:publish', 'records:schoolwide', 'attendance:notifications:manage', 'cbt:read', 'cbt:manage', 'support:manage', 'inventory:read', 'inventory:manage', 'maintenance:submit', 'maintenance:manage', 'staff:clock', 'staff:attendance:read', 'welfare:health:read', 'welfare:conduct:read', 'welfare:conduct:manage', 'reports:read'],
  secretary: ['academics:read', 'academics:enroll', 'admissions:manage', 'guardians:manage', 'support:manage', 'inventory:read', 'maintenance:submit', 'staff:clock'],
  bursar: ['finance:read', 'finance:manage', 'finance:invoice:submit', 'finance:invoice:approve', 'finance:payment:approve', 'inventory:read', 'inventory:manage', 'maintenance:submit', 'staff:clock'],
  registrar: ['academics:read', 'academics:manage', 'academics:enroll', 'guardians:manage', 'records:read', 'records:manage', 'records:publish', 'records:schoolwide', 'inventory:read', 'maintenance:submit', 'staff:clock'],
  teacher: ['academics:read', 'academics:enroll', 'records:read', 'records:manage', 'finance:invoice:submit', 'cbt:read', 'cbt:manage', 'support:assigned', 'inventory:read', 'maintenance:submit', 'staff:clock', 'welfare:conduct:read', 'welfare:conduct:manage'],
  pta_executive: ['support:assigned'],
  school_nurse: ['inventory:read', 'maintenance:submit', 'staff:clock', 'welfare:health:read', 'welfare:health:manage'],
  student: ['records:read', 'records:submit', 'cbt:read', 'cbt:attempt'],
  parent: [],
  alumni: ['alumni:manage']
};

export function hasIncompatibleRoleCombination(roleNames: string[]) {
  const staffRoles = new Set(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive', 'admin', 'super_admin']);
  return roleNames.includes('student') && roleNames.some((name) => staffRoles.has(name));
}

export async function syncDefaultRoles() {
  await Promise.all(Object.entries(defaultPermissions).map(([name, permissions]) =>
    Role.updateOne({ name }, { $set: { permissions }, $setOnInsert: { name } }, { upsert: true })
  ));
}
