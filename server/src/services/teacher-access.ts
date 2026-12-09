import { SchoolClass } from '../models/Class.js';
import { Role } from '../models/Role.js';
import { Staff } from '../models/Staff.js';
import { TeachingAssignment } from '../models/TeachingAssignment.js';

export type TeacherScope = {
  classTeacherClassIds: string[];
  assignments: Array<{ classId: string; subjectId: string }>;
};

export async function getTeacherScope(userId: string): Promise<TeacherScope> {
  const staff = await Staff.findOne({ userId, employmentStatus: 'active' }).select('_id').lean();
  if (!staff) return { classTeacherClassIds: [], assignments: [] };
  const [classes, assignments] = await Promise.all([
    SchoolClass.find({ classTeacherId: staff._id }).select('_id').lean(),
    TeachingAssignment.find({ staffId: staff._id }).select('classId subjectId').lean()
  ]);
  return {
    classTeacherClassIds: classes.map((item) => String(item._id)),
    assignments: assignments.map((item) => ({ classId: String(item.classId), subjectId: String(item.subjectId) }))
  };
}

export function isAssignedSubject(scope: TeacherScope, classId: string, subjectId: string) {
  return scope.assignments.some((assignment) => assignment.classId === classId && assignment.subjectId === subjectId);
}

export function teacherRecordFilter(scope: TeacherScope) {
  const filters: Record<string, unknown>[] = [
    ...scope.assignments.map((assignment) => ({ classId: assignment.classId, subjectId: assignment.subjectId })),
    ...(scope.classTeacherClassIds.length ? [{ classId: { $in: scope.classTeacherClassIds }, subjectId: null }] : [])
  ];
  return filters.length ? { $or: filters } : { _id: { $in: [] } };
}

export async function hasSchoolwideRecordAccess(roleIds: unknown[]) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('permissions').lean();
  return roles.some((role) => role.permissions.includes('records:schoolwide'));
}

export async function isTeacherScoped(roleIds: unknown[]) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('name permissions').lean();
  return roles.some((role) => role.name === 'teacher')
    && !roles.some((role) => role.permissions.includes('records:schoolwide'));
}
