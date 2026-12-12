import { Router, type NextFunction, type Response } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { Role } from '../models/Role.js';
import { Staff } from '../models/Staff.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { User } from '../models/User.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);

export const staffDirectoryRoleNames = ['admin', 'super_admin'] as const;
export const guardianContactRoleNames = ['admin', 'super_admin', 'secretary', 'registrar'] as const;

export function canReadStaffDirectory(roleNames: string[]) {
  return roleNames.some((name) => staffDirectoryRoleNames.includes(name as typeof staffDirectoryRoleNames[number]));
}

export function canManageGuardianContacts(roleNames: string[]) {
  return roleNames.some((name) => guardianContactRoleNames.includes(name as typeof guardianContactRoleNames[number]));
}

function requireContactRole(allowed: (names: string[]) => boolean) {
  return async (request: AuthenticatedRequest, response: Response, next: NextFunction) => {
    try {
      const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean();
      if (!allowed(roles.map((role) => role.name))) {
        response.status(403).json({ error: 'Insufficient permissions' });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

const contactInput = z.object({
  phoneNumber: z.string().trim().max(40).optional(),
  whatsappNumber: z.string().trim().max(40).optional(),
  whatsappSameAsPhone: z.boolean(),
  householdAddress: z.string().trim().max(300).optional()
});

function isActivePopulatedGuardian(value: unknown): value is { _id: unknown; status: string; phoneNumber?: string | null; whatsappNumber?: string | null; whatsappSameAsPhone?: boolean } {
  return typeof value === 'object' && value !== null && 'status' in value && value.status === 'active';
}

router.get('/me', async (request: AuthenticatedRequest, response, next) => {
  try {
    const [user, staff, roles] = await Promise.all([
      User.findById(request.user!.id).select('firstName lastName email roleIds phoneNumber whatsappNumber whatsappSameAsPhone householdAddress status').lean(),
      Staff.findOne({ userId: request.user!.id, employmentStatus: { $ne: 'ended' } }).select('phoneNumber whatsappNumber whatsappSameAsPhone').lean(),
      Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean()
    ]);
    if (!user || user.status !== 'active') { response.status(404).json({ error: 'Contact profile not found' }); return; }
    if (roles.some((role) => role.name === 'parent')) {
      response.json({ profile: {
        kind: 'guardian',
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phoneNumber: user.phoneNumber,
        whatsappNumber: user.whatsappSameAsPhone ? user.phoneNumber : user.whatsappNumber,
        whatsappSameAsPhone: Boolean(user.whatsappSameAsPhone),
        householdAddress: user.householdAddress
      } });
      return;
    }
    if (staff) {
      response.json({ profile: {
        kind: 'staff',
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phoneNumber: staff.phoneNumber ?? user.phoneNumber,
        whatsappNumber: user.whatsappSameAsPhone ? staff.phoneNumber ?? user.phoneNumber : user.whatsappNumber,
        whatsappSameAsPhone: Boolean(user.whatsappSameAsPhone)
      } });
      return;
    }
    response.status(403).json({ error: 'Contact profiles are available to parents and active staff' });
  } catch (error) { next(error); }
});

router.put('/me', async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = contactInput.parse(request.body);
    const [user, staff, roles] = await Promise.all([
      User.findById(request.user!.id).select('email status phoneNumber whatsappNumber whatsappSameAsPhone householdAddress'),
      Staff.findOne({ userId: request.user!.id, employmentStatus: { $ne: 'ended' } }),
      Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean()
    ]);
    if (!user || user.status !== 'active') { response.status(404).json({ error: 'Contact profile not found' }); return; }
    const isGuardian = roles.some((role) => role.name === 'parent');
    const target = isGuardian ? user : staff;
    if (!target) { response.status(403).json({ error: 'Contact profiles are available to parents and active staff' }); return; }
    if (!isGuardian && input.householdAddress !== undefined) {
      response.status(400).json({ error: 'Household address is only available for parent profiles' });
      return;
    }

    target.phoneNumber = input.phoneNumber || undefined;
    user.phoneNumber = input.phoneNumber || undefined;
    user.whatsappSameAsPhone = input.whatsappSameAsPhone;
    user.whatsappNumber = input.whatsappSameAsPhone ? undefined : input.whatsappNumber || undefined;
    if (isGuardian) user.householdAddress = input.householdAddress || undefined;
    await target.save();
    await user.save();

    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'contact.profile_updated',
      entityType: isGuardian ? 'User' : 'Staff',
      entityId: isGuardian ? request.user!.id : staff!.id,
      after: {
        hasPhoneNumber: Boolean(input.phoneNumber),
        hasWhatsappNumber: Boolean(input.whatsappSameAsPhone ? input.phoneNumber : input.whatsappNumber),
        whatsappSameAsPhone: input.whatsappSameAsPhone,
        ...(isGuardian ? { hasHouseholdAddress: Boolean(input.householdAddress) } : {})
      }
    });
    response.json({ profile: {
      kind: isGuardian ? 'guardian' : 'staff',
      email: user.email,
      phoneNumber: input.phoneNumber || undefined,
      whatsappNumber: input.whatsappSameAsPhone ? input.phoneNumber || undefined : input.whatsappNumber || undefined,
      whatsappSameAsPhone: input.whatsappSameAsPhone,
      ...(isGuardian ? { householdAddress: user.householdAddress } : {})
    } });
  } catch (error) { next(error); }
});

router.get('/staff', requirePermission('users:read'), requireContactRole(canReadStaffDirectory), async (_request, response, next) => {
  try {
    const profiles = await Staff.find({ employmentStatus: { $ne: 'ended' } })
      .select('employeeNumber jobTitle department phoneNumber employmentStatus userId')
      .populate({ path: 'userId', select: 'firstName lastName email status phoneNumber whatsappNumber whatsappSameAsPhone', match: { status: 'active' } })
      .sort({ employeeNumber: 1 })
      .lean();
    const staff = profiles.filter((profile) => profile.userId).map((profile) => {
      const user = profile.userId as unknown as { phoneNumber?: string; whatsappNumber?: string; whatsappSameAsPhone?: boolean };
      const phoneNumber = profile.phoneNumber ?? user.phoneNumber;
      return {
        ...profile,
        phoneNumber,
        whatsappNumber: user.whatsappSameAsPhone ? phoneNumber : user.whatsappNumber,
        whatsappSameAsPhone: Boolean(user.whatsappSameAsPhone)
      };
    });
    response.json({ staff });
  } catch (error) { next(error); }
});

router.patch('/staff/:id', requirePermission('users:manage'), requireContactRole(canReadStaffDirectory), async (request: AuthenticatedRequest, response, next) => {
  try {
    const staffId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = contactInput.omit({ householdAddress: true }).parse(request.body);
    const staff = await Staff.findOne({ _id: staffId, employmentStatus: { $ne: 'ended' } });
    if (!staff) { response.status(404).json({ error: 'Active staff profile not found' }); return; }
    const user = await User.findById(staff.userId).select('phoneNumber whatsappNumber whatsappSameAsPhone');
    if (!user) { response.status(404).json({ error: 'Staff account not found' }); return; }
    staff.phoneNumber = input.phoneNumber || undefined;
    user.phoneNumber = input.phoneNumber || undefined;
    user.whatsappSameAsPhone = input.whatsappSameAsPhone;
    user.whatsappNumber = input.whatsappSameAsPhone ? undefined : input.whatsappNumber || undefined;
    await Promise.all([staff.save(), user.save()]);
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'staff.contact_updated',
      entityType: 'Staff',
      entityId: staff.id,
      after: {
        hasPhoneNumber: Boolean(input.phoneNumber),
        hasWhatsappNumber: Boolean(input.whatsappSameAsPhone ? input.phoneNumber : input.whatsappNumber),
        whatsappSameAsPhone: input.whatsappSameAsPhone
      }
    });
    response.json({ staff: {
      phoneNumber: staff.phoneNumber,
      whatsappNumber: input.whatsappSameAsPhone ? staff.phoneNumber : input.whatsappNumber,
      whatsappSameAsPhone: input.whatsappSameAsPhone
    } });
  } catch (error) { next(error); }
});

router.get('/guardians', requirePermission('guardians:manage'), requireContactRole(canManageGuardianContacts), async (_request, response, next) => {
  try {
    const activeStudents = await Student.find({ enrollmentStatus: 'active' }).select('_id').lean();
    const relationships = await StudentGuardian.find({ studentId: { $in: activeStudents.map((student) => student._id) } })
      .select('studentId guardianId relationship phoneNumber isPrimaryContact createdAt updatedAt')
      .populate({ path: 'studentId', select: 'admissionNumber classId userId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level' }] })
      .populate('guardianId', 'firstName lastName email status phoneNumber whatsappNumber whatsappSameAsPhone householdAddress')
      .sort({ isPrimaryContact: -1, updatedAt: -1 })
      .limit(2000)
      .lean();
    response.json({
      relationships: relationships
        .filter((relationship) => isActivePopulatedGuardian(relationship.guardianId))
        .map((relationship) => {
          const guardian = relationship.guardianId as { phoneNumber?: string | null; whatsappNumber?: string | null; whatsappSameAsPhone?: boolean };
          return {
            ...relationship,
            guardianId: {
              ...guardian,
              whatsappNumber: guardian.whatsappSameAsPhone ? guardian.phoneNumber : guardian.whatsappNumber
            }
          };
        })
    });
  } catch (error) { next(error); }
});

export default router;
