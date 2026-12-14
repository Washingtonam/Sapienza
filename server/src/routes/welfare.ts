import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { Student } from '../models/Student.js';
import { StudentConductRecord } from '../models/StudentConductRecord.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { StudentHealthRecord } from '../models/StudentHealthRecord.js';
import { Role } from '../models/Role.js';
import { getTeacherScope, isTeacherScoped } from '../services/teacher-access.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);

const healthInput = z.object({
  studentId: z.string().regex(/^[a-f\d]{24}$/i),
  visitReason: z.string().trim().min(3).max(1000),
  medication: z.string().trim().max(1000).optional(),
  allergyNote: z.string().trim().max(1000).optional(),
  guardianSummary: z.string().trim().min(3).max(2000),
  internalNotes: z.string().trim().max(3000).optional()
});

const conductInput = z.object({
  studentId: z.string().regex(/^[a-f\d]{24}$/i),
  recordType: z.enum(['discipline', 'commendation']),
  category: z.string().trim().min(1).max(100),
  occurredAt: z.coerce.date().optional(),
  description: z.string().trim().min(5).max(3000),
  actionTaken: z.string().trim().max(2000).optional(),
  guardianSummary: z.string().trim().min(3).max(2000),
  internalNotes: z.string().trim().max(3000).optional()
});

const studentPopulation = { path: 'studentId', select: 'admissionNumber classId userId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level' }] };

async function teacherClassFilter(request: AuthenticatedRequest) {
  if (!await isTeacherScoped(request.user!.roleIds)) return null;
  const scope = await getTeacherScope(request.user!.id);
  return [...new Set([...scope.classTeacherClassIds, ...scope.assignments.map((assignment) => assignment.classId)])];
}

async function canManage(request: AuthenticatedRequest, permission: string) {
  const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('permissions').lean();
  return roles.some((role) => role.permissions.includes(permission));
}

router.get('/students', async (request: AuthenticatedRequest, response, next) => {
  try {
    const type = z.enum(['health', 'conduct']).safeParse(request.query.type);
    if (!type.success) { response.status(400).json({ error: 'Select a welfare record type' }); return; }
    const permission = type.data === 'health' ? 'welfare:health:manage' : 'welfare:conduct:manage';
    if (!await canManage(request, permission)) { response.status(403).json({ error: 'Insufficient permissions' }); return; }
    const filter: Record<string, unknown> = {};
    if (type.data === 'conduct') {
      const classIds = await teacherClassFilter(request);
      if (classIds) filter.classId = { $in: classIds };
    }
    const students = await Student.find(filter).select('_id admissionNumber userId classId').populate('userId', 'firstName lastName').populate('classId', 'name level').sort({ admissionNumber: 1 }).limit(1000).lean();
    response.json({ students });
  } catch (error) { next(error); }
});

router.post('/health', requirePermission('welfare:health:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = healthInput.parse(request.body);
    const student = await Student.findById(input.studentId).select('_id');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    const record = await StudentHealthRecord.create({ ...input, visitedAt: new Date(), loggedBy: request.user!.id });
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'welfare.health_record_created',
      entityType: 'StudentHealthRecord',
      entityId: record.id,
      after: { studentId: String(record.studentId), visitedAt: record.visitedAt, recordedFields: Object.keys(input).filter((key) => key !== 'studentId') }
    });
    await record.populate([{ path: 'studentId', select: 'admissionNumber userId', populate: { path: 'userId', select: 'firstName lastName' } }, { path: 'loggedBy', select: 'firstName lastName' }]);
    response.status(201).json({ record });
  } catch (error) { next(error); }
});

router.get('/health', requirePermission(['welfare:health:read', 'welfare:health:manage']), async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (request.query.studentId !== undefined) {
      const studentId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.query.studentId);
      filter.studentId = studentId;
    }
    const records = await StudentHealthRecord.find(filter).populate(studentPopulation).populate('loggedBy', 'firstName lastName').sort({ visitedAt: -1 }).limit(500).lean();
    response.json({ records });
  } catch (error) { next(error); }
});

router.post('/conduct', requirePermission('welfare:conduct:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = conductInput.parse(request.body);
    const student = await Student.findById(input.studentId).select('_id classId');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    const classIds = await teacherClassFilter(request);
    if (classIds && !classIds.includes(String(student.classId ?? ''))) {
      response.status(403).json({ error: 'You can only add conduct records for students in your assigned classes' });
      return;
    }
    const record = await StudentConductRecord.create({
      ...input,
      classId: student.classId,
      occurredAt: input.occurredAt ?? new Date(),
      recordedBy: request.user!.id
    });
    await writeAuditLog({ request, actorId: request.user!.id, action: `welfare.${input.recordType}_record_created`, entityType: 'StudentConductRecord', entityId: record.id, after: record.toObject() });
    await record.populate([studentPopulation, { path: 'recordedBy', select: 'firstName lastName' }]);
    response.status(201).json({ record });
  } catch (error) { next(error); }
});

router.get('/conduct', requirePermission(['welfare:conduct:read', 'welfare:conduct:manage']), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (request.query.studentId !== undefined) {
      const studentId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.query.studentId);
      filter.studentId = studentId;
    }
    if (request.query.recordType !== undefined) filter.recordType = z.enum(['discipline', 'commendation']).parse(request.query.recordType);
    const classIds = await teacherClassFilter(request);
    if (classIds) {
      filter.classId = { $in: classIds };
    }
    const records = await StudentConductRecord.find(filter).populate(studentPopulation).populate('recordedBy', 'firstName lastName').sort({ occurredAt: -1 }).limit(500).lean();
    response.json({ records });
  } catch (error) { next(error); }
});

router.get('/mine', async (request: AuthenticatedRequest, response, next) => {
  try {
    const [ownStudents, guardianships] = await Promise.all([
      Student.find({ userId: request.user!.id }).select('_id').lean(),
      StudentGuardian.find({ guardianId: request.user!.id }).select('studentId').lean()
    ]);
    const studentIds = [...ownStudents.map((student) => student._id), ...guardianships.map((link) => link.studentId)];
    if (!studentIds.length) { response.json({ students: [], healthRecords: [], conductRecords: [] }); return; }
    const [students, healthRecords, conductRecords] = await Promise.all([
      Student.find({ _id: { $in: studentIds } }).select('_id admissionNumber userId classId').populate('userId', 'firstName lastName').populate('classId', 'name level').lean(),
      StudentHealthRecord.find({ studentId: { $in: studentIds } }).select('studentId visitedAt visitReason medication allergyNote guardianSummary').populate(studentPopulation).sort({ visitedAt: -1 }).limit(500).lean(),
      StudentConductRecord.find({ studentId: { $in: studentIds } }).select('studentId recordType category occurredAt guardianSummary').populate(studentPopulation).sort({ occurredAt: -1 }).limit(500).lean()
    ]);
    response.json({ students, healthRecords, conductRecords });
  } catch (error) { next(error); }
});

export default router;
