import { describe, expect, it } from 'vitest';
import { defaultPermissions, hasIncompatibleRoleCombination } from '../src/models/Role.js';

describe('default role permissions', () => {
  it('keeps bursar and registrar access within their departments', () => {
    expect(defaultPermissions.bursar).toContain('finance:read');
    expect(defaultPermissions.bursar).toContain('finance:manage');
    expect(defaultPermissions.registrar).toContain('records:manage');
    expect(defaultPermissions.registrar).toContain('academics:enroll');
    expect(defaultPermissions.registrar).not.toContain('finance:read');
    expect(defaultPermissions.teacher).not.toContain('finance:manage');
    expect(defaultPermissions.student).not.toContain('finance:read');
    expect(defaultPermissions.student).not.toContain('academics:enroll');
  });

  it('reserves broad permissions for administrators', () => {
    expect(defaultPermissions.admin).toContain('users:manage');
    expect(defaultPermissions.super_admin).toContain('roles:manage');
    expect(defaultPermissions.bursar).not.toContain('users:manage');
    expect(defaultPermissions.teacher).not.toContain('users:manage');
    expect(defaultPermissions.teacher).not.toContain('records:schoolwide');
    expect(defaultPermissions.head_teacher).toContain('records:publish');
    expect(defaultPermissions.registrar).toContain('records:publish');
    expect(defaultPermissions.super_admin).toContain('finance:gating:manage');
    expect(defaultPermissions.admin).toContain('finance:gating:manage');
    expect(defaultPermissions.bursar).not.toContain('finance:gating:manage');
    expect(defaultPermissions.secretary).toContain('academics:enroll');
    expect(defaultPermissions.secretary).toContain('admissions:manage');
    expect(defaultPermissions.secretary).toContain('guardians:manage');
    expect(defaultPermissions.registrar).toContain('guardians:manage');
    expect(defaultPermissions.teacher).not.toContain('guardians:manage');
    expect(defaultPermissions.teacher).not.toContain('admissions:manage');
    expect(defaultPermissions.parent).not.toContain('admissions:manage');
    expect(defaultPermissions.admin).toContain('admissions:manage');
    expect(defaultPermissions.school_nurse).toContain('inventory:read');
    expect(defaultPermissions.school_nurse).toContain('maintenance:submit');
    expect(defaultPermissions.secretary).toContain('support:manage');
    expect(defaultPermissions.head_teacher).toContain('support:manage');
    expect(defaultPermissions.teacher).toContain('support:assigned');
    expect(defaultPermissions.pta_executive).toContain('support:assigned');
    expect(defaultPermissions.bursar).not.toContain('support:manage');
    expect(defaultPermissions.super_admin).toContain('inventory:manage');
    expect(defaultPermissions.head_teacher).toContain('maintenance:manage');
    expect(defaultPermissions.teacher).toContain('maintenance:submit');
    expect(defaultPermissions.bursar).toContain('inventory:manage');
    expect(defaultPermissions.student).not.toContain('maintenance:submit');
    expect(defaultPermissions.super_admin).toContain('staff:attendance:read');
    expect(defaultPermissions.head_teacher).toContain('staff:attendance:read');
    expect(defaultPermissions.super_admin).toContain('attendance:notifications:manage');
    expect(defaultPermissions.admin).toContain('attendance:notifications:manage');
    expect(defaultPermissions.head_teacher).toContain('attendance:notifications:manage');
    expect(defaultPermissions.teacher).not.toContain('attendance:notifications:manage');
    expect(defaultPermissions.teacher).toContain('staff:clock');
    expect(defaultPermissions.school_nurse).toContain('staff:clock');
    expect(defaultPermissions.bursar).not.toContain('staff:attendance:read');
    expect(defaultPermissions.student).not.toContain('staff:clock');
    expect(defaultPermissions.school_nurse).toContain('welfare:health:manage');
    expect(defaultPermissions.admin).toContain('welfare:health:read');
    expect(defaultPermissions.admin).not.toContain('welfare:health:manage');
    expect(defaultPermissions.teacher).toContain('welfare:conduct:manage');
    expect(defaultPermissions.student).not.toContain('welfare:health:read');
  });

  it('reserves staff clock settings management for administrators', () => {
    expect(defaultPermissions.admin).toContain('staff:clock:manage');
    expect(defaultPermissions.super_admin).toContain('staff:clock:manage');
    expect(defaultPermissions.head_teacher).not.toContain('staff:clock:manage');
    expect(defaultPermissions.teacher).not.toContain('staff:clock:manage');
  });

  it('allows teachers to enroll students without granting account or role administration', () => {
    expect(defaultPermissions.teacher).toContain('academics:enroll');
    expect(defaultPermissions.teacher).not.toContain('academics:manage');
    expect(defaultPermissions.teacher).not.toContain('users:manage');
    expect(defaultPermissions.student).not.toContain('academics:enroll');
  });

  it('allows multiple staff responsibilities but keeps student access separate', () => {
    expect(hasIncompatibleRoleCombination(['teacher', 'registrar'])).toBe(false);
    expect(hasIncompatibleRoleCombination(['student'])).toBe(false);
    expect(hasIncompatibleRoleCombination(['student', 'bursar'])).toBe(true);
    expect(hasIncompatibleRoleCombination(['student', 'pta_executive'])).toBe(true);
    expect(hasIncompatibleRoleCombination(['student', 'admin'])).toBe(true);
  });
});