import grading from './grading.js';
import { schoolConnection } from '../config/school.js';
import { AuditLog } from '../models/AuditLog.js';
import timetable, {Timetable} from './timetable.js';
import { readiness } from './readiness.js';
import subjectLibrary, { library } from "./subject-library.js";
import calendar from "./calendar.js";
import classStructure, { sections } from './class-structure.js';
import rollover from './rollover.js';
import { currentSchool, originalSchool } from '../config/school.js';
import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { Subject } from '../models/Subject.js';
import { SchoolClass } from '../models/Class.js';
import { Student } from '../models/Student.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';
import { AlumniProfile } from '../models/AlumniProfile.js';
import { Staff } from '../models/Staff.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { User } from '../models/User.js';
import { Role } from '../models/Role.js';
import { Assessment } from '../models/Assessment.js';
import { Assignment } from '../models/Assignment.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { SchoolSettings, defaultSchoolSettings, resolveSchoolSettings } from '../models/SchoolSettings.js';
import { CbtExam } from '../models/CbtExam.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { ReportCard } from '../models/ReportCard.js';
import { TeachingAssignment } from '../models/TeachingAssignment.js';
import { writeAuditLog } from '../services/audit.js';
import { getTeacherScope, isTeacherScoped } from '../services/teacher-access.js';
import { escapeRegex, parseStudentDirectoryQuery } from '../services/student-directory.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import bcrypt from 'bcryptjs';
import { createSchoolCodePrefix, createSchoolLoginCode } from '../services/login-codes.js';
import { encryptStaffNin, isStaffNinEncryptionConfigured } from '../services/staff-national-id.js';
import { env } from '../config/env.js';
import { isSameYearEnrollment, progressionStatus, type StudentProgressionDecision } from '../services/student-progression.js';
import { isValidStudentPhotoResource, type CloudinaryStudentPhoto } from '../services/student-photo.js';
import { ensureInvoicesForEnrollment, type EnrollmentInvoiceResult } from '../services/enrollment-invoices.js';

const router = Router();
router.use(authenticate);
router.use('/grading', grading);
router.use('/timetable', timetable);
router.get('/readiness/:year', requirePermission('academics:manage'), readiness);
router.use('/subject-library',subjectLibrary);
router.use('/calendar',calendar);
router.use('/rollover',rollover);

const schoolYearInput = z.object({ name: z.string().min(1), startsAt: z.coerce.date(), endsAt: z.coerce.date(), status: z.enum(['planned', 'active', 'closed']).optional() });
const schoolYearUpdateInput = schoolYearInput.partial();
const termInput = z.object({ name: z.string().min(1), schoolYearId: z.string(), order: z.number().int().min(1).max(3), startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional() });
const termUpdateInput = z.object({ name: z.string().trim().min(1).optional(), order: z.number().int().min(1).max(3).optional(), startsAt: z.coerce.date().nullable().optional(), endsAt: z.coerce.date().nullable().optional() });
const subjectInput = z.object({ name: z.string().min(1), code: z.string().min(1), description: z.string().optional() });
const objectIdInput = z.string().regex(/^[\da-f]{24}$/i, 'Invalid ID');
const classTeacherInput = z.object({ classTeacherId: z.string().nullable() });
const studentInput = z.object({ userId: z.string(), admissionNumber: z.string().min(1), dateOfBirth: z.coerce.date().optional(), gender: z.enum(['female', 'male', 'other', 'undisclosed']).optional(), address: z.string().optional(), classId: z.string().optional(), admissionDate: z.coerce.date() });
const studentPasswordInput = z.object({ password: z.string().min(8) });
const studentPhotoInput = z.object({
  url: z.string().url(),
  publicId: z.string().regex(/^sapienza-school\/student-photos\/[A-Za-z0-9_/-]+$/)
}).strict();
const progressionInput = z.object({
  sourceClassId: objectIdInput,
  sourceSchoolYearId: objectIdInput,
  nextSchoolYearId: objectIdInput.optional(),
  termId: objectIdInput.optional(),
  decisions: z.array(z.object({
    studentId: objectIdInput,
    decision: z.enum(['promoted', 'retained', 'withdrawn', 'graduated']),
    nextClassId: objectIdInput.optional(),
    alumniVisibility: z.enum(['members', 'public']).optional()
  }).strict()).min(1).max(250)
}).strict();
const enrollmentInput = z.object({
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  password: z.string().min(8),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(['female', 'male', 'other', 'undisclosed']).optional(),
  address: z.string().trim().optional(),
  admissionDate: z.coerce.date(),
  schoolYearId: z.string(),
  termId: z.string(),
  classId: z.string(),
  guardian: z.object({
    firstName: z.string().trim().optional(),
    lastName: z.string().trim().optional(),
    email: z.string().email(),
    phoneNumber: z.string().trim().max(40).optional(),
    relationship: z.string().trim().min(1).max(80)
  }).optional()
});
const studentProfileUpdateInput = z.object({
  firstName: z.string().trim().min(1),
  middleName: z.string().trim().optional(),
  lastName: z.string().trim().min(1),
  admissionDate: z.coerce.date().optional(),
  dateOfBirth: z.coerce.date().nullable().optional(),
  gender: z.enum(['female', 'male', 'other', 'undisclosed']).nullable().optional(),
  address: z.string().trim().optional(),
  guardian: enrollmentInput.shape.guardian
});
const returningEnrollmentInput = z.object({ loginCode: z.string().trim().min(1), schoolYearId: z.string(), termId: z.string(), classId: z.string() });
const staffInput = z.object({
  userId: z.string(),
  department: z.string().optional(),
  jobTitle: z.string().min(1),
  hireDate: z.coerce.date().optional(),
  phoneNumber: z.string().trim().max(40).optional(),
  nationalId: z.string().trim().min(1).max(64).optional()
});

async function generateEnrollmentInvoices(input: Parameters<typeof ensureInvoicesForEnrollment>[0]): Promise<EnrollmentInvoiceResult & { failed?: true }> {
  try {
    return await ensureInvoicesForEnrollment(input);
  } catch (error) {
    console.error('Automatic invoice generation failed after enrollment:', error);
    return { createdCount: 0, existingCount: 0, needsFeeSetup: false, failed: true };
  }
}
export const guardianInput = z.object({
  studentId: objectIdInput,
  guardianId: objectIdInput,
  relationship: z.string().trim().min(1).max(80),
  phoneNumber: z.string().trim().max(40).optional(),
  isPrimaryContact: z.boolean().optional()
}).strict();
const guardianUpdateInput = z.object({
  relationship: z.string().trim().min(1).max(80).optional(),
  phoneNumber: z.string().trim().max(40).nullable().optional(),
  isPrimaryContact: z.boolean().optional()
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one contact update is required');

type GuardianDetails = NonNullable<z.infer<typeof enrollmentInput>['guardian']>;
type GuardianAccountResolution =
  | { error: string; status: number }
  | { accountId: string; accountCreated: boolean; temporaryPassword?: string };

async function resolveGuardianAccount(input: GuardianDetails): Promise<GuardianAccountResolution> {
  const parentRole = await Role.findOne({ name: 'parent' }).select('_id');
  if (!parentRole) return { error: 'Parent role is not configured', status: 500 };
  const existing = await User.findOne({ email: input.email.toLowerCase() }).select('firstName lastName email status roleIds');
  if (existing) {
    const isActiveParent = existing.status === 'active'
      && existing.roleIds.some((roleId) => String(roleId) === String(parentRole._id));
    if (!isActiveParent) return { error: 'That email belongs to an account that is not an active parent or guardian account', status: 409 };
    return { accountId: String(existing._id), accountCreated: false };
  }
  if (!input.firstName || !input.lastName) {
    return { error: 'Enter the guardian first name and surname to create a new guardian account', status: 400 };
  }
  const temporaryPassword = randomBytes(18).toString('base64url');
  const account = await User.create({
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email.toLowerCase(),
    passwordHash: await bcrypt.hash(temporaryPassword, 12),
    roleIds: [parentRole._id],
    mustChangePassword: true
  });
  return { accountId: String(account._id), accountCreated: true, temporaryPassword };
}

async function linkPrimaryGuardian(studentId: string, guardianId: string, details: GuardianDetails) {
  const existingLink = await StudentGuardian.findOne({ studentId, guardianId });
  const previousPrimary = await StudentGuardian.find({ studentId, isPrimaryContact: true }).select('_id').lean();
  await StudentGuardian.updateMany(
    { studentId, isPrimaryContact: true, ...(existingLink ? { _id: { $ne: existingLink._id } } : {}) },
    { $set: { isPrimaryContact: false } }
  );
  try {
    if (existingLink) {
      existingLink.relationship = details.relationship;
      existingLink.phoneNumber = details.phoneNumber || undefined;
      existingLink.isPrimaryContact = true;
      await existingLink.save();
      return existingLink;
    }
    return await StudentGuardian.create({
      studentId,
      guardianId,
      relationship: details.relationship,
      phoneNumber: details.phoneNumber || undefined,
      isPrimaryContact: true
    });
  } catch (error) {
    await StudentGuardian.updateMany({ _id: { $in: previousPrimary.map((link) => link._id) } }, { $set: { isPrimaryContact: true } });
    throw error;
  }
}

async function findActiveTeacherStaff(staffId: string) {
  const teacherRole = await Role.findOne({ name: 'teacher' }).select('_id');
  if (!teacherRole) return null;
  const staff = await Staff.findOne({ _id: staffId, employmentStatus: 'active' }).select('_id userId');
  if (!staff || !await User.exists({ _id: staff.userId, roleIds: teacherRole._id, status: 'active' })) return null;
  return staff;
}

async function canManageAllEnrollments(roleIds: unknown[]) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('name permissions').lean();
  return roles.some((role) => role.name === 'secretary' || role.permissions.includes('academics:manage'));
}

router.get('/school-years', requirePermission('academics:read'), async (_request, response, next) => {
  try { response.json({ schoolYears: await SchoolYear.find().sort({ startsAt: -1 }).lean() }); } catch (error) { next(error); }
});

router.post('/school-years', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = schoolYearInput.parse(request.body);
    if (input.endsAt <= input.startsAt) { response.status(400).json({ error: 'The school year must end after it starts' }); return; }
    if (input.status === 'active' && await SchoolYear.exists({status:'active'})) {response.status(409).json({error:'Create a planned session and use Switch session.'}); return;}
    const schoolYear = await SchoolYear.create(input);
    await writeAuditLog({ request, actorId: request.user!.id, action: 'school_year.created', entityType: 'SchoolYear', entityId: schoolYear.id, after: input });
    response.status(201).json({ schoolYear });
  } catch (error) { next(error); }
});

router.patch('/school-years/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = schoolYearUpdateInput.parse(request.body);
    if (!Object.keys(input).length) { response.status(400).json({ error: 'Provide at least one school year field to update' }); return; }
    const schoolYear = await SchoolYear.findById(request.params.id);
    if (!schoolYear) { response.status(404).json({ error: 'School year not found' }); return; }
    const before = { name: schoolYear.name, startsAt: schoolYear.startsAt, endsAt: schoolYear.endsAt, status: schoolYear.status };
    const updated = { ...before, ...input };
    if (updated.endsAt <= updated.startsAt) { response.status(400).json({ error: 'The school year must end after it starts' }); return; }
    const linkedTerms = await Term.find({ schoolYearId: schoolYear._id }).select('startsAt endsAt').lean();
    if (linkedTerms.some((term) => (term.startsAt && (term.startsAt < updated.startsAt || term.startsAt > updated.endsAt)) || (term.endsAt && (term.endsAt < updated.startsAt || term.endsAt > updated.endsAt)))) { response.status(400).json({ error: 'School year dates cannot exclude existing term dates' }); return; }
    if (input.name && await SchoolYear.exists({ _id: { $ne: schoolYear._id }, name: input.name })) { response.status(409).json({ error: 'A school year with this name already exists' }); return; }
    if (input.status === 'active' && schoolYear.status !== 'active' && await SchoolYear.exists({status:'active'})) { response.status(409).json({error:'Use Switch session to close the active session and activate the next one together.'});return; }
    Object.assign(schoolYear, input);
    await schoolYear.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'school_year.updated', entityType: 'SchoolYear', entityId: schoolYear.id, before, after: updated });
    response.json({ schoolYear });
  } catch (error) { next(error); }
});

router.delete('/school-years/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const schoolYear = await SchoolYear.findById(request.params.id);
    if (!schoolYear) { response.status(404).json({ error: 'School year not found' }); return; }
    const [hasClasses, hasTerms, hasAssessments, hasFees, hasReportCards, hasEnrollments] = await Promise.all([
      SchoolClass.exists({ schoolYearId: schoolYear._id }), Term.exists({ schoolYearId: schoolYear._id }), Assessment.exists({ schoolYearId: schoolYear._id }),
      FeeStructure.exists({ schoolYearId: schoolYear._id }), ReportCard.exists({ schoolYearId: schoolYear._id }), StudentEnrollment.exists({ schoolYearId: schoolYear._id })
    ]);
    if (hasClasses || hasTerms || hasAssessments || hasFees || hasReportCards || hasEnrollments) { response.status(409).json({ error: 'This school year has linked academic or financial records and cannot be deleted' }); return; }
    await schoolYear.deleteOne();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'school_year.deleted', entityType: 'SchoolYear', entityId: schoolYear.id, before: { name: schoolYear.name } });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.get('/terms', requirePermission('academics:read'), async (request, response, next) => {
  try {
    const filter = request.query.schoolYearId ? { schoolYearId: request.query.schoolYearId } : {};
    response.json({ terms: await Term.find(filter).sort({ schoolYearId: -1, order: 1 }).lean() });
  } catch (error) { next(error); }
});

async function termConflict(schoolYearId:string,order:number,start?:Date|null,end?:Date|null,id?:string) {
  const others = await Term.find({schoolYearId,...(id ? {_id:{$ne:id}} : {})}).lean();
  return others.some(t => t.order < order ? start && t.endsAt && t.endsAt >= start : end && t.startsAt && t.startsAt <= end);
}

router.post('/terms', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = termInput.parse(request.body);
    if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) { response.status(400).json({ error: 'The term must end after it starts' }); return; }
    const schoolYear = await SchoolYear.findById(input.schoolYearId).select('startsAt endsAt');
    if (!schoolYear) { response.status(404).json({ error: 'School year not found' }); return; }
    if ((input.startsAt && (input.startsAt < schoolYear.startsAt || input.startsAt > schoolYear.endsAt)) || (input.endsAt && (input.endsAt < schoolYear.startsAt || input.endsAt > schoolYear.endsAt))) { response.status(400).json({ error: 'Term dates must fall within the school year' }); return; }
    if (await termConflict(input.schoolYearId, input.order, input.startsAt, input.endsAt)) {
      response.status(409).json({error:'Term dates must follow the term order without overlap.'}); return;
    }
    const term = await Term.create(input);
    await writeAuditLog({ request, actorId: request.user!.id, action: 'term.created', entityType: 'Term', entityId: term.id, after: input });
    response.status(201).json({ term });
  } catch (error) { next(error); }
});

router.patch('/terms/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = termUpdateInput.parse(request.body);
    if (!Object.keys(input).length) { response.status(400).json({ error: 'Provide at least one term field to update' }); return; }
    const term = await Term.findById(request.params.id);
    if (!term) { response.status(404).json({ error: 'Term not found' }); return; }
    const schoolYear = await SchoolYear.findById(term.schoolYearId).select('startsAt endsAt');
    if (!schoolYear) { response.status(404).json({ error: 'School year not found' }); return; }
    const startsAt = input.startsAt === null ? undefined : input.startsAt ?? term.startsAt;
    const endsAt = input.endsAt === null ? undefined : input.endsAt ?? term.endsAt;
    if (startsAt && endsAt && endsAt <= startsAt) { response.status(400).json({ error: 'The term must end after it starts' }); return; }
    if ((startsAt && (startsAt < schoolYear.startsAt || startsAt > schoolYear.endsAt)) || (endsAt && (endsAt < schoolYear.startsAt || endsAt > schoolYear.endsAt))) { response.status(400).json({ error: 'Term dates must fall within the school year' }); return; }
    if (input.name && await Term.exists({ _id: { $ne: term._id }, schoolYearId: term.schoolYearId, name: input.name })) { response.status(409).json({ error: 'A term with this name already exists for this school year' }); return; }
    if (input.order && await Term.exists({ _id: { $ne: term._id }, schoolYearId: term.schoolYearId, order: input.order })) { response.status(409).json({ error: 'Another term already uses this order in the school year' }); return; }
    if (term.events?.length && (!startsAt || !endsAt || term.events.some(e => !e.start || !e.end || new Date(e.start)<startsAt || new Date(e.end)>endsAt))) {
      response.status(409).json({error:'Review breaks and exams in the calendar before changing these dates.'}); return;
    }
    if (await termConflict(String(term.schoolYearId), input.order ?? term.order, startsAt, endsAt, term.id)) {
      response.status(409).json({error:'Term dates must follow the term order without overlap.'}); return;
    }
    const before = { name: term.name, order: term.order, startsAt: term.startsAt, endsAt: term.endsAt };
    if (input.name !== undefined) term.name = input.name;
    if (input.order !== undefined) term.order = input.order;
    if (input.startsAt !== undefined) term.startsAt = input.startsAt ?? undefined;
    if (input.endsAt !== undefined) term.endsAt = input.endsAt ?? undefined;
    await term.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'term.updated', entityType: 'Term', entityId: term.id, before, after: { name: term.name, order: term.order, startsAt: term.startsAt, endsAt: term.endsAt } });
    response.json({ term });
  } catch (error) { next(error); }
});

router.delete('/terms/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const term = await Term.findById(request.params.id);
    if (!term) { response.status(404).json({ error: 'Term not found' }); return; }
    if (await Timetable.exists({_id:term._id,$or:[{'slots.0':{$exists:true}},{publishedAt:{$ne:null}}]})) { response.status(409).json({error:'Withdraw the timetable and remove weekly periods before deleting this term.'}); return; }
    if (await StudentEnrollment.exists({ $or:[{termId:term._id},{additionalTerms:term._id}] })) { response.status(409).json({ error: 'This term has student enrollments and cannot be deleted' }); return; }
    await term.deleteOne();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'term.deleted', entityType: 'Term', entityId: term.id, before: { name: term.name, schoolYearId: term.schoolYearId } });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.get('/subjects', requirePermission('academics:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    if (await isTeacherScoped(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const subjectIds = [...new Set(scope.assignments.map((assignment) => assignment.subjectId))];
      response.json({ subjects: await Subject.find({ _id: { $in: subjectIds } }).sort({ name: 1 }).lean() });
      return;
    }
    response.json({ library, subjects: await Subject.find().sort({ name: 1 }).lean() });
  } catch (error) { next(error); }
});

router.post('/subjects', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = subjectInput.parse(request.body);
    const subject = await Subject.create(input);
    await writeAuditLog({ request, actorId: request.user!.id, action: 'subject.created', entityType: 'Subject', entityId: subject.id, after: input });
    response.status(201).json({ subject });
  } catch (error) { next(error); }
});

router.get('/classes', requirePermission('academics:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.schoolYearId ? { schoolYearId: request.query.schoolYearId } : {};
    if (await isTeacherScoped(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const classIds = [...new Set([...scope.classTeacherClassIds, ...scope.assignments.map((assignment) => assignment.classId)])];
      filter._id = { $in: classIds };
    }
    response.json({ sections, classes: await SchoolClass.find(filter).populate('classTeacherId').populate({ path: 'classTeacherId', populate: { path: 'userId', select: 'firstName lastName' } }).sort({ level: 1, name: 1 }).lean() });
  } catch (error) { next(error); }
});

router.get('/teachers', requirePermission('academics:manage'), async (_request, response, next) => {
  try {
    const teacherRole = await Role.findOne({ name: 'teacher' }).select('_id');
    const teacherUsers = teacherRole ? await User.find({ roleIds: teacherRole._id, status: 'active' }).distinct('_id') : [];
    const teachers = await Staff.find({ userId: { $in: teacherUsers }, employmentStatus: 'active' }).populate('userId', 'firstName lastName').sort({ employeeNumber: 1 }).lean();
    response.json({ teachers });
  } catch (error) { next(error); }
});

router.get('/teaching-assignments', requirePermission('academics:manage'), async (_request, response, next) => {
  try {
    const assignments = await TeachingAssignment.find()
      .populate({ path: 'staffId', select: 'employeeNumber userId', populate: { path: 'userId', select: 'firstName lastName' } })
      .populate('classId', 'name level')
      .populate('subjectId', 'name code')
      .sort({ createdAt: -1 })
      .lean();
    response.json({ assignments });
  } catch (error) { next(error); }
});

router.post('/teaching-assignments', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.object({
      staffId: objectIdInput,
      classId: objectIdInput,
      subjectId: objectIdInput
    }).parse(request.body);
    const [staff, schoolClass, subject] = await Promise.all([
      findActiveTeacherStaff(input.staffId),
      SchoolClass.findById(input.classId).select('_id'),
      Subject.findById(input.subjectId).select('_id')
    ]);
    if (!staff || !schoolClass || !subject) {
      response.status(404).json({ error: 'Active teacher, class, or subject not found' });
      return;
    }
    const assignment = await TeachingAssignment.create({ ...input, assignedBy: request.user!.id });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'teaching_assignment.created', entityType: 'TeachingAssignment', entityId: assignment.id, after: input });
    response.status(201).json({ assignment });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      response.status(409).json({ error: 'This teacher is already assigned to that class and subject' });
      return;
    }
    next(error);
  }
});

router.post('/teaching-assignments/reset', requirePermission('academics:manage'), async (request:AuthenticatedRequest,response,next)=>{
 try {
  const {year,confirm}=z.object({year:objectIdInput,confirm:z.string().length(64).optional()}).strict().parse(request.body);
  const result=await schoolConnection().transaction(async session=>{
    const schoolYear=await SchoolYear.findById(year).session(session);
    if(!schoolYear||schoolYear.status==='closed')return {error:'Choose an active or planned session.'};
    const classes=await SchoolClass.find({schoolYearId:year}).distinct('_id').session(session);
    const rows=await TeachingAssignment.find({classId:{$in:classes}}).select('staffId subjectId classId').sort({_id:1}).session(session).lean();
    const tables=await Timetable.find({}).select('slots.assignmentId published.assignmentId').session(session).lean();
    const locked=new Set(tables.flatMap(t=>[...t.slots,...t.published].map(s=>s.assignmentId)));
    const removable=rows.filter(r=>!locked.has(String(r._id)));
    const token=createHash('sha256').update(JSON.stringify([year,rows,removable])).digest('hex');
    if(confirm===undefined)return {token,count:removable.length,protectedCount:rows.length-removable.length};
    if(confirm!==token||!removable.length)return {error:'Assignments changed. Refresh and review the reset again.'};
    const {deletedCount}=await TeachingAssignment.deleteMany({_id:{$in:removable.map(r=>r._id)}}).session(session);
    if(deletedCount!==removable.length)throw Error('Reset interrupted');
    await AuditLog.create([{actorId:request.user!.id,action:'teaching_assignment.reset',entityType:'SchoolYear',entityId:year,before:removable,after:{deletedCount}}],{session});
    return {deletedCount};
  });
  response.status('error' in result?409:200).json(result);
 }catch(e){next(e)}
});

router.patch('/teaching-assignments/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const id = objectIdInput.parse(request.params.id);
    const {previous, staffId} = z.object({previous:objectIdInput, staffId:objectIdInput}).parse(request.body);
    const assignment = await TeachingAssignment.findOne({_id:id,staffId:previous});
    const group = assignment && await SchoolClass.findById(assignment.classId);
    if (!group || !await SchoolYear.exists({_id:group.schoolYearId,status:{$ne:'closed'}}) || !await findActiveTeacherStaff(staffId)) {
      response.status(409).json({error:'Refresh assignments and select an active teacher in an open session.'});
      return;
    }
    if (await Timetable.exists({$or:[{'slots.assignmentId':id},{'published.assignmentId':id}]})) {
      response.status(409).json({error:'Move or remove linked lessons and update the published timetable before reassigning this teacher.'});
      return;
    }
    const changed=await TeachingAssignment.updateOne({_id:id,staffId:previous},{$set:{staffId,assignedBy:request.user!.id}});
    if (!changed.modifiedCount) {
      response.status(409).json({error:'Assignment changed. Refresh and try again.'});
      return;
    }
    await writeAuditLog({request,actorId:request.user!.id,action:'teaching_assignment.reassigned',entityType:'TeachingAssignment',entityId:id,before:{staffId:previous},after:{staffId}});
    response.json({success:true});
  } catch(error) {
    if ((error as {code?:number}).code===11000) {
      response.status(409).json({error:'This teacher is already assigned.'});
      return;
    }
    next(error);
  }
});

router.delete('/teaching-assignments/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const id = objectIdInput.parse(request.params.id);
    if (await Timetable.exists({$or:[{'slots.assignmentId':id},{'published.assignmentId':id}]})) {
      response.status(409).json({error:'Remove linked lessons and update the published timetable first.'});
      return;
    }
    const assignment = await TeachingAssignment.findByIdAndDelete(id);
    if (!assignment) { response.status(404).json({ error: 'Teaching assignment not found' }); return; }
    const before = { staffId: String(assignment.staffId), classId: String(assignment.classId), subjectId: String(assignment.subjectId) };
    await writeAuditLog({ request, actorId: request.user!.id, action: 'teaching_assignment.deleted', entityType: 'TeachingAssignment', entityId: assignment.id, before });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.use('/classes', classStructure);

router.patch('/classes/:id/teacher', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = classTeacherInput.parse(request.body);
    const schoolClass = await SchoolClass.findById(request.params.id);
    if (!schoolClass) { response.status(404).json({ error: 'Class not found' }); return; }
    const teacher = input.classTeacherId ? await findActiveTeacherStaff(input.classTeacherId) : null;
    if (input.classTeacherId && !teacher) { response.status(400).json({ error: 'Select an active teacher account' }); return; }
    const previousTeacherId = schoolClass.classTeacherId ? String(schoolClass.classTeacherId) : null;
    schoolClass.classTeacherId = teacher?._id;
    await schoolClass.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'class.teacher_assigned', entityType: 'Class', entityId: schoolClass.id, before: { classTeacherId: previousTeacherId }, after: { classTeacherId: input.classTeacherId } });
    response.json({ class: schoolClass });
  } catch (error) { next(error); }
});

router.delete('/classes/:id', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const schoolClass = await SchoolClass.findById(request.params.id);
    if (!schoolClass) { response.status(404).json({ error: 'Class not found' }); return; }
    const [hasEnrollments, hasStudents, hasAssessments, hasAssignments, hasAttendance, hasExams, hasFees, hasTeachingAssignments] = await Promise.all([
      StudentEnrollment.exists({ classId: schoolClass._id }), Student.exists({ classId: schoolClass._id }), Assessment.exists({ classId: schoolClass._id }),
      Assignment.exists({ classId: schoolClass._id }), AttendanceRecord.exists({ classId: schoolClass._id }), CbtExam.exists({ classId: schoolClass._id }), FeeStructure.exists({ classId: schoolClass._id }), TeachingAssignment.exists({ classId: schoolClass._id })
    ]);
    if (hasEnrollments || hasStudents || hasAssessments || hasAssignments || hasAttendance || hasExams || hasFees || hasTeachingAssignments) { response.status(409).json({ error: 'This class has linked student, academic, or financial records and cannot be deleted' }); return; }
    await schoolClass.deleteOne();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'class.deleted', entityType: 'Class', entityId: schoolClass.id, before: { name: schoolClass.name, schoolYearId: schoolClass.schoolYearId } });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.get('/students', requirePermission('academics:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.classId ? { classId: request.query.classId } : {};
    if (await isTeacherScoped(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const classIds = [...new Set([...scope.classTeacherClassIds, ...scope.assignments.map((assignment) => assignment.classId)])];
      filter.classId = request.query.classId && classIds.includes(String(request.query.classId))
        ? request.query.classId
        : { $in: request.query.classId ? [] : classIds };
    }
    response.json({ students: await Student.find(filter).select('-photoUrl -photoPublicId').populate('userId', 'firstName lastName email').populate('classId', 'name level').sort({ admissionNumber: 1 }).lean() });
  } catch (error) { next(error); }
});

router.get('/student-directory', requirePermission('academics:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const administrator = await Role.exists({ _id: { $in: request.user!.roleIds }, name: { $in: ['admin', 'super_admin'] } });
    if (!administrator) { response.status(403).json({ error: 'Student directory profiles are available to school administrators only' }); return; }
    const query = parseStudentDirectoryQuery(request.query);
    const filter: Record<string, unknown> = {};
    if (query.classId) filter.classId = query.classId;
    if (query.studentId) filter._id = query.studentId;
    if (query.q) {
      const terms = query.q.split(/\s+/).filter(Boolean);
      const matcher = new RegExp(escapeRegex(query.q), 'i');
      const users = await User.find({
        $and: terms.map((term) => {
          const termMatcher = new RegExp(escapeRegex(term), 'i');
          return { $or: [{ firstName: termMatcher }, { middleName: termMatcher }, { lastName: termMatcher }, { loginCode: termMatcher }] };
        })
      }).select('_id').lean();
      filter.$or = [
        { admissionNumber: matcher },
        { userId: { $in: users.map((account) => account._id) } }
      ];
    }
    const [students, total] = await Promise.all([
      Student.find(filter)
      .select('admissionNumber admissionDate dateOfBirth gender address enrollmentStatus userId classId photoUrl')
      .populate('userId', 'firstName middleName lastName email loginCode')
      .populate('classId', 'name level')
      .sort({ admissionNumber: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
      Student.countDocuments(filter)
    ]);
    response.json({ students, pagination: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) } });
  } catch (error) { next(error); }
});

router.post('/students/check-codes', requirePermission('academics:enroll'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const { codes } = z.object({ codes: z.array(z.string().trim().min(1).max(100).transform(v => v.toUpperCase())).min(1).max(250) }).strict().parse(request.body);
    const role = await Role.findOne({ name: 'student' }).select('_id');
    if (!role) { response.status(409).json({ error: 'Student role is not configured.' }); return; }
    const users = await User.find({ loginCode: { $in: codes }, roleIds: role._id }).select('loginCode').lean();
    const filter: Record<string, unknown> = { userId: { $in: users.map(u => u._id) } };
    if (!await canManageAllEnrollments(request.user!.roleIds)) {
      const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
      if (!staff) { response.status(403).json({ error: 'An assigned class is required.' }); return; }
      filter.classId = { $in: await SchoolClass.distinct('_id', { classTeacherId: staff._id }) };
    }
    const allowed = new Set((await Student.distinct('userId', filter)).map(String));
    response.set('Cache-Control','no-store').json({ codes: users.filter(u => allowed.has(String(u._id))).map(u => u.loginCode) });
  } catch (error) { next(error); }
});

router.patch('/students/by-login-code/:loginCode', requirePermission('academics:enroll'), updateRosterStudent);
export async function updateRosterStudent(request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) {
  try {
    const loginCode = request.params.loginCode;
    if (typeof loginCode !== 'string' || !loginCode.trim()) {
      response.status(400).json({ error: 'Provide a valid student login code' });
      return;
    }
    const input = studentProfileUpdateInput.parse(request.body);
    const studentRole = await Role.findOne({ name: 'student' }).select('_id');
    if (!studentRole) { response.status(500).json({ error: 'Student role is not configured' }); return; }
    const user = await User.findOne({ loginCode: loginCode.trim().toUpperCase(), roleIds: studentRole._id });
    if (!user) { response.status(404).json({ error: 'Student login code was not found' }); return; }
    const student = await Student.findOne({ userId: user._id }).select('admissionDate dateOfBirth gender address classId');
    if (!student) { response.status(404).json({ error: 'Student profile was not found for this login code' }); return; }
    if (!await canManageAllEnrollments(request.user!.roleIds)) {
      const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
      const schoolClass = staff && student.classId
        ? await SchoolClass.findOne({ _id: student.classId, classTeacherId: staff._id }).select('_id')
        : null;
      if (!schoolClass) { response.status(403).json({ error: 'You can only update students in your assigned class' }); return; }
    }

    const guardianAccount = input.guardian ? await resolveGuardianAccount(input.guardian) : undefined;
    if (guardianAccount && 'error' in guardianAccount) {
      response.status(guardianAccount.status).json({ error: guardianAccount.error });
      return;
    }

    const updatedFields = ['firstName', 'lastName', ...Object.keys(input).filter((key) => key !== 'firstName' && key !== 'lastName')];
    user.firstName = input.firstName;
    if (input.middleName !== undefined) user.middleName = input.middleName || undefined;
    user.lastName = input.lastName;
    student.admissionDate = input.admissionDate ?? student.admissionDate;
    if (input.dateOfBirth !== undefined) student.dateOfBirth = input.dateOfBirth ?? undefined;
    if (input.gender !== undefined) student.gender = input.gender ?? undefined;
    if (input.address !== undefined) student.address = input.address;
    await user.save();
    await student.save();

    if (input.guardian && guardianAccount && 'accountId' in guardianAccount) {
      const relationship = await linkPrimaryGuardian(student.id, guardianAccount.accountId, input.guardian);
      if (guardianAccount.accountCreated) {
        await writeAuditLog({
          request,
          actorId: request.user!.id,
          action: 'parent.account_created',
          entityType: 'User',
          entityId: guardianAccount.accountId,
          after: { hasEmail: true, source: 'student_update' }
        });
      }
      await writeAuditLog({
        request,
        actorId: request.user!.id,
        action: 'student.guardian_updated',
        entityType: 'StudentGuardian',
        entityId: relationship.id,
        after: { studentId: student.id, relationship: input.guardian.relationship, isPrimaryContact: true, hasPhoneNumber: Boolean(input.guardian.phoneNumber) }
      });
    }
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'student.updated',
      entityType: 'Student',
      entityId: student.id,
      after: { updatedFields }
    });
    response.json({
      student: {
        id: student.id,
        firstName: user.firstName,
        middleName: user.middleName,
        lastName: user.lastName,
        loginCode: user.loginCode
      },
      ...(input.guardian && guardianAccount && 'accountId' in guardianAccount ? {
        guardian: {
          email: input.guardian.email.toLowerCase(),
          accountCreated: guardianAccount.accountCreated,
          ...(guardianAccount.temporaryPassword ? { temporaryPassword: guardianAccount.temporaryPassword } : {})
        }
      } : {})
    });
  } catch (error) { next(error); }
}

router.patch('/students/:id/password', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = studentPasswordInput.parse(request.body);
    const student = await Student.findById(request.params.id).select('userId');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    const user = await User.findById(student.userId).select('+passwordHash authVersion');
    if (!user) { response.status(404).json({ error: 'Student account not found' }); return; }
    user.passwordHash = await bcrypt.hash(input.password, 12);
    user.mustChangePassword = true;
    user.authVersion = (user.authVersion ?? 0) + 1;
    await user.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'student.password_reset', entityType: 'Student', entityId: student.id, after: { userId: user.id } });
    response.json({ success: true });
  } catch (error) { next(error); }
});

router.get('/enrollment-classes', requirePermission('academics:enroll'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const canManageAll = await canManageAllEnrollments(request.user!.roleIds);
    if (canManageAll) {
      response.json({ classes: await SchoolClass.find().populate('schoolYearId', 'name status startsAt endsAt').sort({ schoolYearId: -1, level: 1, name: 1 }).lean() });
      return;
    }
    if (request.query.teaching === '1' && await isTeacherScoped(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const assignments = scope.assignments;
      const classes = await SchoolClass.find({ _id: { $in: assignments.map(a=>a.classId) } })
        .select('name level arm section schoolYearId').populate('schoolYearId','name status startsAt endsAt').sort({level:1,name:1}).lean();
      response.json({ classes: classes.map(c=>({...c,teachingSubjects:assignments.filter(a=>a.classId===String(c._id)).map(a=>a.subjectId)})) });
      return;
    }
    const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
    const classes = staff ? await SchoolClass.find({ classTeacherId: staff._id }).populate('schoolYearId', 'name status startsAt endsAt').sort({ schoolYearId: -1, level: 1, name: 1 }).lean() : [];
    response.json({ classes });
  } catch (error) { next(error); }
});

router.get('/enrollments', requirePermission('academics:enroll'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const classId = String(request.query.classId ?? '');
    const schoolYearId = String(request.query.schoolYearId ?? '');
    const schoolClass = await SchoolClass.findOne({ _id: classId, schoolYearId }).select('_id classTeacherId');
    if (!schoolClass) { response.status(404).json({ error: 'Class not found for that school year' }); return; }
    const canManageAll = await canManageAllEnrollments(request.user!.roleIds);
    if (!canManageAll) {
      // Subject teachers need names for grading, never login codes or register management.
      if (request.query.teaching === '1' && await isTeacherScoped(request.user!.roleIds)) {
        const scope = await getTeacherScope(request.user!.id);
        if (!scope.assignments.some(a=>a.classId===classId)) {
          response.status(403).json({error:'Only assigned teaching classes are available.'}); return;
        }
        const roster=await StudentEnrollment.find({classId,schoolYearId}).select('studentId')
          .populate<{studentId:{userId:unknown}|null}>({path:'studentId',select:'admissionNumber userId',populate:{path:'userId',select:'firstName middleName lastName'}}).lean();
        response.json({enrollments:roster.filter(e=>e.studentId?.userId)});return;
      }
      const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
      if (!staff || String(schoolClass.classTeacherId) !== String(staff._id)) { response.status(403).json({ error: 'You can only access your assigned class register' }); return; }
    }
    const enrollments = await StudentEnrollment.find({ classId, schoolYearId }).populate({ path: 'studentId', populate: { path: 'userId', select: 'firstName middleName lastName loginCode' } }).sort({ createdAt: 1 }).lean();
    response.json({ enrollments });
  } catch (error) { next(error); }
});

router.post('/enrollments', requirePermission('academics:enroll'), createRosterStudent);
export async function createRosterStudent(request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) {
  let createdUserId: string | undefined;
  let createdStudentId: string | undefined;
  let createdEnrollmentId: string | undefined;
  let createdGuardianUserId: string | undefined;
  let createdGuardianRelationshipId: string | undefined;
  try {
    const input = enrollmentInput.parse(request.body);
    const schoolClass = await SchoolClass.findById(input.classId).select('_id schoolYearId classTeacherId');
    const term = await Term.findById(input.termId).select('_id schoolYearId');
    const schoolYear = await SchoolYear.findById(input.schoolYearId).select('_id');
    const studentRole = await Role.findOne({ name: 'student' }).select('_id');
    if (!schoolClass || !schoolYear || String(schoolClass.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'Select a class in the chosen school year' }); return; }
    if (!term || String(term.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'Select a term in the chosen school year' }); return; }
    if (!studentRole) { response.status(500).json({ error: 'Student role is not configured' }); return; }
    const canManageAll = await canManageAllEnrollments(request.user!.roleIds);
    if (!canManageAll) {
      const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
      if (!staff || String(schoolClass.classTeacherId) !== String(staff._id)) { response.status(403).json({ error: 'You can only enroll students in your assigned class' }); return; }
    }

    const savedSettings = await SchoolSettings.findOne({ status: 'published' }).lean();
    const settings = resolveSchoolSettings(savedSettings ?? defaultSchoolSettings);
    const prefix = createSchoolCodePrefix(settings.schoolName, settings.tagline);
    const loginCode = await createSchoolLoginCode(async (code) => Boolean(
      await User.exists({ loginCode: code }) || await Staff.exists({ employeeNumber: code })
    ), prefix);
    if (!loginCode) { response.status(503).json({ error: 'Unable to generate a student login code. Please try again.' }); return; }
    const guardianAccount = input.guardian ? await resolveGuardianAccount(input.guardian) : undefined;
    if (guardianAccount && 'error' in guardianAccount) {
      response.status(guardianAccount.status).json({ error: guardianAccount.error });
      return;
    }
    if (guardianAccount?.accountCreated) createdGuardianUserId = guardianAccount.accountId;

    const user = await User.create({
      email: `${loginCode.toLowerCase()}@student.school.invalid`,
      loginCode,
      passwordHash: await bcrypt.hash(input.password, 12),
      mustChangePassword: true,
      firstName: input.firstName,
      ...(input.middleName ? { middleName: input.middleName } : {}),
      lastName: input.lastName,
      roleIds: [studentRole._id]
    });
    createdUserId = user.id;
    const student = await Student.create({
      userId: user._id,
      admissionNumber: loginCode,
      dateOfBirth: input.dateOfBirth,
      gender: input.gender,
      address: input.address,
      classId: input.classId,
      admissionDate: input.admissionDate
    });
    createdStudentId = student.id;
    const enrollment = await StudentEnrollment.create({
      studentId: student._id,
      schoolYearId: input.schoolYearId,
      termId: input.termId,
      classId: input.classId,
      registeredBy: request.user!.id
    });
    createdEnrollmentId = enrollment.id;
    if (input.guardian && guardianAccount && 'accountId' in guardianAccount) {
      const guardianRelationship = await linkPrimaryGuardian(student.id, guardianAccount.accountId, input.guardian);
      createdGuardianRelationshipId = guardianRelationship.id;
      if (guardianAccount.accountCreated) {
        await writeAuditLog({
          request,
          actorId: request.user!.id,
          action: 'parent.account_created',
          entityType: 'User',
          entityId: guardianAccount.accountId,
          after: { hasEmail: true, source: 'student_enrollment' }
        });
      }
      await writeAuditLog({
        request,
        actorId: request.user!.id,
        action: 'student.guardian_added',
        entityType: 'StudentGuardian',
        entityId: guardianRelationship.id,
        after: { studentId: student.id, relationship: input.guardian.relationship, isPrimaryContact: true, hasPhoneNumber: Boolean(input.guardian.phoneNumber) }
      });
    }
    await writeAuditLog({ request, actorId: request.user!.id, action: 'student.enrolled', entityType: 'StudentEnrollment', entityId: enrollment.id, after: { studentId: student.id, schoolYearId: input.schoolYearId, termId: input.termId, classId: input.classId, loginCode } });
    const invoiceGeneration = await generateEnrollmentInvoices({
      request,
      actorId: request.user!.id,
      studentId: student.id,
      classId: input.classId,
      schoolYearId: input.schoolYearId,
      termId: input.termId
    });
    response.status(201).json({
      enrollment,
      student: { id: student.id, firstName: user.firstName, lastName: user.lastName, loginCode },
      invoiceGeneration,
    ...(input.guardian && guardianAccount && 'accountId' in guardianAccount ? {
        guardian: {
          email: input.guardian.email.toLowerCase(),
        accountCreated: guardianAccount.accountCreated,
        ...(guardianAccount.temporaryPassword ? { temporaryPassword: guardianAccount.temporaryPassword } : {})
        }
      } : {})
    });
  } catch (error) {
    if (createdGuardianRelationshipId) await StudentGuardian.findByIdAndDelete(createdGuardianRelationshipId);
    if (createdGuardianUserId) await User.findByIdAndDelete(createdGuardianUserId);
    if (createdEnrollmentId) await StudentEnrollment.findByIdAndDelete(createdEnrollmentId);
    if (createdStudentId) await Student.findByIdAndDelete(createdStudentId);
    if (createdUserId) await User.findByIdAndDelete(createdUserId);
    next(error);
  }
}

router.post('/enrollments/returning', requirePermission('academics:enroll'), async (request: AuthenticatedRequest, response, next) => {
  let enrollmentId: string | undefined;
  try {
    const input = returningEnrollmentInput.parse(request.body);
    const [schoolClass, term, schoolYear] = await Promise.all([
      SchoolClass.findById(input.classId).select('_id schoolYearId classTeacherId'),
      Term.findById(input.termId).select('_id schoolYearId'),
      SchoolYear.findById(input.schoolYearId).select('_id')
    ]);
    if (!schoolClass || !schoolYear || String(schoolClass.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'Select a class in the chosen school year' }); return; }
    if (!term || String(term.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'Select a term in the chosen school year' }); return; }
    const normalizedLoginCode = input.loginCode.toUpperCase();
    let studentUser = await User.findOne({ loginCode: normalizedLoginCode }).select('_id firstName lastName loginCode');
    if (!studentUser) {
      const legacyStudent = await Student.findOne({ admissionNumber: normalizedLoginCode }).select('userId');
      if (legacyStudent) studentUser = await User.findById(legacyStudent.userId).select('_id firstName lastName loginCode');
    }
    if (!studentUser) { response.status(404).json({ error: 'No student was found with that login code' }); return; }
    const student = await Student.findOne({ userId: studentUser._id }).select('_id classId');
    if (!student) { response.status(404).json({ error: 'That account is not linked to a student profile' }); return; }
    if (!studentUser.loginCode && !await User.exists({ loginCode: normalizedLoginCode, _id: { $ne: studentUser._id } })) {
      studentUser.loginCode = normalizedLoginCode;
      await studentUser.save();
    }
    if (await StudentEnrollment.exists({ studentId: student._id, schoolYearId: input.schoolYearId })) { response.status(409).json({ error: 'This student is already enrolled for that school year' }); return; }
    const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('permissions').lean();
    const canManageAll = roles.some((role) => role.permissions.includes('academics:manage'));
    if (!canManageAll) {
      const staff = await Staff.findOne({ userId: request.user!.id, employmentStatus: 'active' }).select('_id');
      if (!staff || String(schoolClass.classTeacherId) !== String(staff._id)) { response.status(403).json({ error: 'You can only enroll students in your assigned class' }); return; }
    }
    const enrollment = await StudentEnrollment.create({ studentId: student._id, schoolYearId: input.schoolYearId, termId: input.termId, classId: input.classId, registeredBy: request.user!.id });
    enrollmentId = enrollment.id;
    student.classId = schoolClass._id;
    await student.save();
    const loginCode = studentUser.loginCode ?? normalizedLoginCode;
    await writeAuditLog({ request, actorId: request.user!.id, action: 'student.re_enrolled', entityType: 'StudentEnrollment', entityId: enrollment.id, after: { studentId: student.id, schoolYearId: input.schoolYearId, termId: input.termId, classId: input.classId, loginCode } });
    const invoiceGeneration = await generateEnrollmentInvoices({
      request,
      actorId: request.user!.id,
      studentId: String(student._id),
      classId: input.classId,
      schoolYearId: input.schoolYearId,
      termId: input.termId
    });
    response.status(201).json({ enrollment, student: { id: student.id, firstName: studentUser.firstName, lastName: studentUser.lastName, loginCode }, invoiceGeneration });
  } catch (error) {
    if (enrollmentId) await StudentEnrollment.findByIdAndDelete(enrollmentId);
    next(error);
  }
});

router.post('/students/progression', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = progressionInput.parse(request.body);
    const studentIds = input.decisions.map((decision) => decision.studentId);
    if (new Set(studentIds).size !== studentIds.length) { response.status(400).json({ error: 'Each student can appear only once in a progression batch' }); return; }
    if (input.decisions.some((decision) => (decision.decision === 'promoted' || decision.decision === 'retained') && !decision.nextClassId)) {
      response.status(400).json({ error: 'Choose a next-year class for every promoted or retained student' });
      return;
    }

    const continuingDecisions = input.decisions.filter((decision) => decision.decision === 'promoted' || decision.decision === 'retained');
    if (continuingDecisions.length && !input.nextSchoolYearId) {
      response.status(400).json({ error: 'Choose a next school year for promoted and retained students' });
      return;
    }
    const [sourceClass, sourceYear] = await Promise.all([
      SchoolClass.findOne({ _id: input.sourceClassId, schoolYearId: input.sourceSchoolYearId }).select('_id name schoolYearId'),
      SchoolYear.findById(input.sourceSchoolYearId).select('_id name startsAt endsAt')
    ]);
    const nextYear = input.nextSchoolYearId
      ? await SchoolYear.findById(input.nextSchoolYearId).select('_id name startsAt endsAt status')
      : null;
    if (!sourceClass || !sourceYear) { response.status(400).json({ error: 'The source class does not belong to the selected school year' }); return; }
    if (input.nextSchoolYearId && (!nextYear || nextYear.status === 'closed' || String(input.nextSchoolYearId) === String(sourceYear._id) || nextYear.startsAt <= sourceYear.endsAt)) {
      response.status(400).json({ error: 'Choose a later school year that starts after the source year ends' });
      return;
    }

    let term: Awaited<ReturnType<typeof Term.findById>> = null;
    if (continuingDecisions.length) {
      if (!input.termId) { response.status(400).json({ error: 'Choose a term in the next school year for promoted and retained students' }); return; }
      term = await Term.findOne({ _id: input.termId, schoolYearId: input.nextSchoolYearId! });
      if (!term) { response.status(400).json({ error: 'The selected term does not belong to the next school year' }); return; }
    }
    const nextClassIds = [...new Set(continuingDecisions.map((decision) => decision.nextClassId!))];
    const nextClasses = nextClassIds.length
      ? await SchoolClass.find({ _id: { $in: nextClassIds }, schoolYearId: input.nextSchoolYearId! }).select('_id name')
      : [];
    if (nextClasses.length !== nextClassIds.length) { response.status(400).json({ error: 'Every selected next-year class must belong to the next school year' }); return; }

    const [sourceEnrollments, students] = await Promise.all([
      StudentEnrollment.find({ studentId: { $in: studentIds }, schoolYearId: sourceYear._id, classId: sourceClass._id }).select('studentId classId termId'),
      Student.find({ _id: { $in: studentIds } }).populate('userId', 'firstName lastName').select('userId enrollmentStatus classId graduationDate graduationYear formerClass')
    ]);
    const nextEnrollments = nextYear
      ? await StudentEnrollment.find({ studentId: { $in: studentIds }, schoolYearId: input.nextSchoolYearId! }).select('studentId classId termId progressionDecision')
      : [];
    if (sourceEnrollments.length !== studentIds.length || students.length !== studentIds.length) {
      response.status(400).json({ error: 'Every selected student must have an enrollment in the selected source class and year' });
      return;
    }
    const studentsById = new Map(students.map((student) => [String(student._id), student]));
    const sourceByStudent = new Map(sourceEnrollments.map((enrollment) => [String(enrollment.studentId), enrollment]));
    const nextByStudent = new Map(nextEnrollments.map((enrollment) => [String(enrollment.studentId), enrollment]));
    for (const decision of input.decisions) {
      const student = studentsById.get(decision.studentId)!;
      const continuing = decision.decision === 'promoted' || decision.decision === 'retained';
      const repeat = continuing && nextByStudent.has(decision.studentId) && String(student.classId) === decision.nextClassId;
      if ((student.enrollmentStatus === 'active' && String(student.classId) !== input.sourceClassId && !repeat)
          || (student.enrollmentStatus === 'withdrawn' && decision.decision !== 'withdrawn')) {
        response.status(409).json({error:'A selected student has already left this class. Refresh the register before continuing.'});return;
      }
      if (student.enrollmentStatus === 'graduated' && decision.decision !== 'graduated') {
        response.status(409).json({ error: `Student ${decision.studentId} is already graduated and cannot be re-enrolled through year-end progression` });
        return;
      }
      if (student.enrollmentStatus === 'graduated' && (
        student.graduationYear !== sourceYear.endsAt.getFullYear()
        || student.formerClass !== sourceClass.name
        || student.graduationDate?.getTime() !== sourceYear.endsAt.getTime()
      )) {
        response.status(409).json({ error: `Student ${decision.studentId} already has different graduation details; review the existing record before changing it` });
        return;
      }
    }
    for (const decision of continuingDecisions) {
      const existing = nextByStudent.get(decision.studentId);
      if (existing && !isSameYearEnrollment(
        { classId: String(existing.classId), termId: String(existing.termId), progressionDecision: existing.progressionDecision },
        { classId: decision.nextClassId!, termId: input.termId!, progressionDecision: decision.decision }
      )) {
        response.status(409).json({ error: 'A selected student already has a different enrollment in the next school year; review that record before continuing' });
        return;
      }
    }

    const results: Array<{ studentId: string; decision: StudentProgressionDecision; outcome: 'created' | 'unchanged'; invoiceGeneration?: EnrollmentInvoiceResult & { failed?: true } }> = [];
    for (const decision of input.decisions) {
      const student = studentsById.get(decision.studentId)!;
      const sourceEnrollment = sourceByStudent.get(decision.studentId)!;
      const existingNextEnrollment = nextByStudent.get(decision.studentId);
      if (decision.decision === 'promoted' || decision.decision === 'retained') {
        const requestedClassId = decision.nextClassId!;
        let nextEnrollment = existingNextEnrollment;
        const beforeStudent = { enrollmentStatus: student.enrollmentStatus, classId: student.classId };
        if (!nextEnrollment) {
          nextEnrollment = await StudentEnrollment.create({
            studentId: student._id,
            schoolYearId: input.nextSchoolYearId!,
            termId: input.termId!,
            classId: requestedClassId,
            progressionDecision: decision.decision,
            registeredBy: request.user!.id
          });
          await writeAuditLog({
            request,
            actorId: request.user!.id,
            action: 'student.enrollment_changed',
            entityType: 'StudentEnrollment',
            entityId: nextEnrollment.id,
            before: { schoolYearId: sourceYear.id, classId: sourceEnrollment.classId },
            after: { studentId: student.id, decision: decision.decision, schoolYearId: nextYear!.id, classId: requestedClassId, termId: input.termId! }
          });
        } else if (!nextEnrollment.progressionDecision) {
          nextEnrollment.progressionDecision = decision.decision;
          await nextEnrollment.save();
          await writeAuditLog({
            request,
            actorId: request.user!.id,
            action: 'student.progression_decided',
            entityType: 'StudentEnrollment',
            entityId: nextEnrollment.id,
            before: { schoolYearId: nextYear!.id, classId: requestedClassId, progressionDecision: undefined },
            after: { studentId: student.id, decision: decision.decision, schoolYearId: nextYear!.id, classId: requestedClassId, termId: input.termId! }
          });
        }
        const status = progressionStatus(decision.decision);
        const studentChanged = student.enrollmentStatus !== status || String(student.classId ?? '') !== requestedClassId;
        if (studentChanged) {
          student.enrollmentStatus = status;
          student.classId = new Types.ObjectId(requestedClassId);
          await student.save();
        }
        if (studentChanged) {
          await writeAuditLog({
            request,
            actorId: request.user!.id,
            action: 'student.progression_decided',
            entityType: 'Student',
            entityId: student.id,
            before: beforeStudent,
            after: { decision: decision.decision, fromSchoolYearId: sourceYear.id, toSchoolYearId: nextYear!.id, classId: requestedClassId }
          });
        }
        const invoiceGeneration = await generateEnrollmentInvoices({
          request,
          actorId: request.user!.id,
          studentId: decision.studentId,
          classId: requestedClassId,
          schoolYearId: input.nextSchoolYearId!,
          termId: input.termId!
        });
        results.push({ studentId: decision.studentId, decision: decision.decision, outcome: existingNextEnrollment && !studentChanged ? 'unchanged' : 'created', invoiceGeneration });
        continue;
      }

      if (decision.decision === 'withdrawn') {
        const changed = student.enrollmentStatus !== 'withdrawn' || Boolean(student.classId);
        if (changed) {
          const before = { enrollmentStatus: student.enrollmentStatus, classId: student.classId };
          student.enrollmentStatus = 'withdrawn';
          student.classId = undefined;
          await student.save();
          await writeAuditLog({ request, actorId: request.user!.id, action: 'student.progression_decided', entityType: 'Student', entityId: student.id, before, after: { decision: 'withdrawn', fromSchoolYearId: sourceYear.id } });
        }
        results.push({ studentId: decision.studentId, decision: decision.decision, outcome: changed ? 'created' : 'unchanged' });
        continue;
      }

      const graduationDate = sourceYear.endsAt;
      const graduationYear = graduationDate.getFullYear();
      const alumniVisibility = decision.alumniVisibility ?? 'members';
      const wasAlreadyGraduated = student.enrollmentStatus === 'graduated'
        && student.graduationYear === graduationYear
        && student.formerClass === sourceClass.name
        && student.graduationDate?.getTime() === graduationDate.getTime();
      if (!wasAlreadyGraduated) {
        const before = { enrollmentStatus: student.enrollmentStatus, graduationDate: student.graduationDate, graduationYear: student.graduationYear, formerClass: student.formerClass };
        student.enrollmentStatus = 'graduated';
        student.graduationDate = graduationDate;
        student.graduationYear = graduationYear;
        student.formerClass = sourceClass.name;
        student.classId = undefined;
        await student.save();
        await writeAuditLog({
          request,
          actorId: request.user!.id,
          action: 'student.graduated',
          entityType: 'Student',
          entityId: student.id,
          before,
          after: { graduationDate, graduationYear, formerClass: sourceClass.name, sourceSchoolYearId: sourceYear.id }
        });
      }
      const existingProfile = await AlumniProfile.findOne({ userId: student.userId }).lean();
      const profile = await AlumniProfile.findOneAndUpdate(
        { userId: student.userId },
        { $set: { graduationYear, formerClass: sourceClass.name, visibility: alumniVisibility }, $setOnInsert: { userId: student.userId } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      );
      if (!existingProfile || existingProfile.graduationYear !== graduationYear || existingProfile.formerClass !== sourceClass.name || existingProfile.visibility !== alumniVisibility) {
        await writeAuditLog({
          request,
          actorId: request.user!.id,
          action: existingProfile ? 'alumni.profile_verified' : 'alumni.profile_created',
          entityType: 'AlumniProfile',
          entityId: profile!.id,
          before: existingProfile ? { graduationYear: existingProfile.graduationYear, formerClass: existingProfile.formerClass, visibility: existingProfile.visibility } : undefined,
          after: { graduationYear, formerClass: sourceClass.name, visibility: alumniVisibility, verifiedBy: request.user!.id }
        });
      }
      results.push({ studentId: decision.studentId, decision: decision.decision, outcome: wasAlreadyGraduated && existingProfile ? 'unchanged' : 'created' });
    }
    response.json({ results });
  } catch (error) { next(error); }
});

router.post('/students/:id/photo-upload-signature', requirePermission('academics:manage'), async (request, response, next) => {
  try {
    const student = await Student.findById(request.params.id).select('_id');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
    if (!cloudName || !apiKey || !apiSecret) {
      response.status(503).json({ error: 'Student photo uploads are not configured. Add the Cloudinary credentials to the server environment.' });
      return;
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = studentPhotoFolder();
    const publicId = `${student.id}-${randomBytes(16).toString('hex')}`;
    const signature = createHash('sha1').update(`allowed_formats=jpg,png,webp&folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`).digest('hex');
    response.json({ cloudName, apiKey, timestamp, folder, publicId, signature });
  } catch (error) { next(error); }
});

router.patch('/students/:id/photo', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = studentPhotoInput.parse(request.body);
    const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = env;
    if (!cloudName || !apiKey || !apiSecret) { response.status(503).json({ error: 'Student photo uploads are not configured' }); return; }
    const student = await Student.findById(request.params.id).select('photoUrl photoPublicId');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    if (!input.publicId.startsWith(`${studentPhotoFolder()}/${student.id}-`)) {
      response.status(400).json({ error: 'This photo upload was not signed for the selected student' });
      return;
    }
    const publicIdPath = input.publicId.split('/').map(encodeURIComponent).join('/');
    const cloudinaryResponse = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/image/upload/${publicIdPath}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` }
    });
    if (!cloudinaryResponse.ok) {
      response.status(cloudinaryResponse.status >= 500 ? 502 : 400).json({ error: 'The uploaded student photo could not be verified with Cloudinary' });
      return;
    }
    const asset = await cloudinaryResponse.json() as CloudinaryStudentPhoto;
    if (!isValidStudentPhotoResource(input, asset, cloudName)) {
      response.status(400).json({ error: 'Student photo must be JPEG, PNG, or WebP and no larger than 5 MB in the authorized Cloudinary folder' });
      return;
    }
    const before = { photoUrl: student.photoUrl, photoPublicId: student.photoPublicId };
    student.photoUrl = input.url;
    student.photoPublicId = input.publicId;
    await student.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'student.photo_updated',
      entityType: 'Student',
      entityId: student.id,
      before: { hasPhoto: Boolean(before.photoUrl), publicId: before.photoPublicId },
      after: { hasPhoto: true, publicId: student.photoPublicId }
    });
    response.json({ student: { _id: student.id, photoUrl: student.photoUrl } });
  } catch (error) { next(error); }
});

router.post('/students', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = studentInput.parse(request.body);
    const user = await User.findById(input.userId).select('_id');
    if (!user) { response.status(404).json({ error: 'Student user account not found' }); return; }
    const student = await Student.create(input);
    await writeAuditLog({ request, actorId: request.user!.id, action: 'student.created', entityType: 'Student', entityId: student.id, after: input });
    response.status(201).json({ student });
  } catch (error) { next(error); }
});

router.get('/staff', requirePermission('academics:read'), async (_request, response, next) => {
  try { response.json({ staff: await Staff.find().populate('userId', 'firstName lastName email').sort({ employeeNumber: 1 }).lean() }); } catch (error) { next(error); }
});

router.post('/staff', requirePermission('academics:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = staffInput.parse(request.body);
    if (input.nationalId && !isStaffNinEncryptionConfigured()) {
      response.status(503).json({ error: 'NIN storage is unavailable until STAFF_NIN_ENCRYPTION_KEY is configured' });
      return;
    }
    const user = await User.findById(input.userId).select('_id loginCode');
    if (!user) { response.status(404).json({ error: 'Staff user account not found' }); return; }
    const existingStaff = await Staff.findOne({ userId: input.userId });
    if (existingStaff && existingStaff.employmentStatus !== 'ended') {
      response.status(409).json({ error: 'This account already has a staff profile that is not ended' });
      return;
    }
    let loginCode = user.loginCode;
    if (!loginCode || await Staff.exists({ employeeNumber: loginCode, ...(existingStaff ? { _id: { $ne: existingStaff._id } } : {}) })) {
      const savedSettings = await SchoolSettings.findOne({ status: 'published' }).lean();
      const settings = resolveSchoolSettings(savedSettings ?? defaultSchoolSettings);
      const prefix = createSchoolCodePrefix(settings.schoolName, settings.tagline);
      loginCode = await createSchoolLoginCode(async (code) => Boolean(
        await User.exists({ loginCode: code }) || await Staff.exists({ employeeNumber: code })
      ), prefix);
      if (!loginCode) { response.status(503).json({ error: 'Unable to generate a staff login code. Please try again.' }); return; }
      user.loginCode = loginCode;
      await user.save();
    }
    if (existingStaff) {
      const before = { employeeNumber: existingStaff.employeeNumber, jobTitle: existingStaff.jobTitle, employmentStatus: existingStaff.employmentStatus };
      existingStaff.employeeNumber = loginCode;
      existingStaff.jobTitle = input.jobTitle;
      existingStaff.department = input.department;
      existingStaff.hireDate = input.hireDate;
      if (input.phoneNumber) existingStaff.phoneNumber = input.phoneNumber;
      if (input.nationalId) existingStaff.nationalIdEncrypted = encryptStaffNin(input.nationalId);
      existingStaff.employmentStatus = 'active';
      await existingStaff.save();
      await writeAuditLog({ request, actorId: request.user!.id, action: 'staff.reactivated', entityType: 'Staff', entityId: existingStaff.id, before, after: { employeeNumber: existingStaff.employeeNumber, jobTitle: existingStaff.jobTitle, employmentStatus: existingStaff.employmentStatus, hasPhoneNumber: Boolean(existingStaff.phoneNumber), hasNationalId: Boolean(input.nationalId) } });
      response.json({ staff: existingStaff, loginCode });
      return;
    }
    const staff = await Staff.create({
      userId: input.userId,
      employeeNumber: loginCode,
      department: input.department,
      jobTitle: input.jobTitle,
      hireDate: input.hireDate,
      phoneNumber: input.phoneNumber,
      ...(input.nationalId ? { nationalIdEncrypted: encryptStaffNin(input.nationalId) } : {})
    });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'staff.created', entityType: 'Staff', entityId: staff.id, after: { userId: input.userId, employeeNumber: loginCode, jobTitle: input.jobTitle, department: input.department, hireDate: input.hireDate, hasPhoneNumber: Boolean(input.phoneNumber), hasNationalId: Boolean(input.nationalId) } });
    response.status(201).json({ staff, loginCode });
  } catch (error) { next(error); }
});

router.get('/guardians', requirePermission('guardians:manage'), async (_request, response, next) => {
  try {
    const activeStudents = await Student.find({ enrollmentStatus: 'active' }).select('_id').lean();
    const relationships = await StudentGuardian.find({ studentId: { $in: activeStudents.map((student) => student._id) } })
      .select('studentId guardianId relationship phoneNumber isPrimaryContact createdAt updatedAt')
      .populate({ path: 'studentId', select: 'admissionNumber classId userId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level' }] })
      .populate('guardianId', 'firstName lastName email status')
      .sort({ isPrimaryContact: -1, updatedAt: -1 })
      .limit(2000)
      .lean();
    response.json({ relationships });
  } catch (error) { next(error); }
});

router.get('/guardians/options', requirePermission('guardians:manage'), async (_request, response, next) => {
  try {
    const parentRole = await Role.findOne({ name: 'parent' }).select('_id').lean();
    const [students, guardians] = await Promise.all([
      Student.find({ enrollmentStatus: 'active' })
        .select('_id admissionNumber userId classId')
        .populate('userId', 'firstName lastName')
        .populate('classId', 'name level')
        .sort({ admissionNumber: 1 })
        .lean(),
      parentRole
        ? User.find({ roleIds: parentRole._id, status: 'active' }).select('_id firstName lastName email').sort({ lastName: 1, firstName: 1 }).lean()
        : Promise.resolve([])
    ]);
    response.json({ students, guardians });
  } catch (error) { next(error); }
});

router.post('/guardians', requirePermission('guardians:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = guardianInput.parse(request.body);
    const parentRole = await Role.findOne({ name: 'parent' }).select('_id').lean();
    if (!parentRole) { response.status(500).json({ error: 'Parent role is not configured' }); return; }
    const [student, guardian] = await Promise.all([
      Student.findOne({ _id: input.studentId, enrollmentStatus: 'active' }).select('_id'),
      User.findOne({ _id: input.guardianId, roleIds: parentRole._id, status: 'active' }).select('_id')
    ]);
    if (!student || !guardian) { response.status(404).json({ error: 'Active student or parent account not found' }); return; }
    const relationship = await StudentGuardian.create({ ...input, phoneNumber: input.phoneNumber || undefined });
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'student.guardian_added',
      entityType: 'StudentGuardian',
      entityId: relationship.id,
      after: { studentId: input.studentId, guardianId: input.guardianId, relationship: input.relationship, isPrimaryContact: input.isPrimaryContact ?? false, hasPhoneNumber: Boolean(input.phoneNumber) }
    });
    response.status(201).json({ relationship });
  } catch (error) { next(error); }
});

router.patch('/guardians/:id', requirePermission('guardians:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const relationshipId = objectIdInput.parse(request.params.id);
    const input = guardianUpdateInput.parse(request.body);
    const relationship = await StudentGuardian.findById(relationshipId);
    if (!relationship) { response.status(404).json({ error: 'Guardian relationship not found' }); return; }
    const before = {
      relationship: relationship.relationship,
      isPrimaryContact: relationship.isPrimaryContact,
      hasPhoneNumber: Boolean(relationship.phoneNumber)
    };
    if (input.relationship !== undefined) relationship.relationship = input.relationship;
    if (input.phoneNumber !== undefined) relationship.phoneNumber = input.phoneNumber || undefined;
    if (input.isPrimaryContact !== undefined) relationship.isPrimaryContact = input.isPrimaryContact;
    await relationship.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'student.guardian_contact_updated',
      entityType: 'StudentGuardian',
      entityId: relationship.id,
      before,
      after: {
        relationship: relationship.relationship,
        isPrimaryContact: relationship.isPrimaryContact,
        hasPhoneNumber: Boolean(relationship.phoneNumber)
      }
    });
    await relationship.populate([
      { path: 'studentId', select: 'admissionNumber userId', populate: { path: 'userId', select: 'firstName lastName' } },
      { path: 'guardianId', select: 'firstName lastName email status' }
    ]);
    response.json({ relationship });
  } catch (error) { next(error); }
});

export default router;

function studentPhotoFolder() {
  const school = currentSchool();
  return 'sapienza-school/student-photos' + (school === originalSchool ? '' : '/' + school.id);
}
