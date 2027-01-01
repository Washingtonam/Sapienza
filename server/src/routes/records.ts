import {cbtMarks} from '../services/cbt-marks.js';
import {CbtExam} from '../models/CbtExam.js';
import {weightedResult,weightsFor,weightsSchema} from '../services/weighting.js';
import { evaluate, scaleFor, defaults, type Bands } from '../services/grading.js';
import { mutedRecipients } from '../services/alert-preferences.js';
import { afterSave, assignmentAlert, resultAlert } from '../services/school-alerts.js';
import { attendanceInsights } from '../services/attendance-insights.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { SchoolSettings } from '../models/SchoolSettings.js';
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { Assignment } from '../models/Assignment.js';
import { AssignmentSubmission } from '../models/AssignmentSubmission.js';
import { Assessment } from '../models/Assessment.js';
import { Grade } from '../models/Grade.js';
import { ReportCard } from '../models/ReportCard.js';
import { Notification } from '../models/Notification.js';
import { NotificationDelivery } from '../models/NotificationDelivery.js';
import { AbsenceNotificationPolicy } from '../models/AbsenceNotificationPolicy.js';
import { Staff } from '../models/Staff.js';
import { Role } from '../models/Role.js';
import { Student } from '../models/Student.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { User } from '../models/User.js';
import { Term } from '../models/Term.js';
import { Subject } from '../models/Subject.js';
import { SchoolClass } from '../models/Class.js';
import { writeAuditLog } from '../services/audit.js';
import { getTeacherScope, hasSchoolwideRecordAccess, isAssignedSubject, teacherRecordFilter } from '../services/teacher-access.js';
import { resultGateStatus } from '../services/result-gating.js';
import { absenceNotificationDedupeKey, consecutiveRecordedAbsences, currentAbsenceStreak, isAbsenceAlertEligible } from '../services/attendance.js';
import { sendAbsenceWebhook } from '../services/absence-notifications.js';
import { reportCardPositions } from '../services/report-card-ranking.js';
import { intersectStudentIds } from '../services/student-directory.js';
import { resolveReportCardClassIds } from '../services/student-progression.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);

const attendanceInput = z.object({ studentId: z.string(), classId: z.string(), subjectId: z.string().optional(), date: z.coerce.date(), status: z.enum(['present', 'absent', 'late', 'excused']), remarks: z.string().optional() });
const assignmentQuestion=z.object({
  questionText:z.string().trim().min(1).max(3000),topic:z.string().trim().max(120).optional(),
  options:z.array(z.string().trim().min(1).max(300)).max(10),points:z.number().int().min(1).max(1000),
  type:z.enum(['multiple_choice','true_false','short_answer']),correctAnswer:z.string().trim().min(1).max(500)
}).refine(q=>q.type==='short_answer'?q.options.length===0:q.options.length>=2&&q.options.includes(q.correctAnswer)&&new Set(q.options).size===q.options.length,'Check question choices and answer.');
const assignmentInput = z.object({ questions:z.array(assignmentQuestion).max(30).optional(),title: z.string().trim().min(1), description: z.string().trim().min(1), subjectId: z.string(), classId: z.string(), dueAt: z.coerce.date(), attachments: z.array(z.object({ name: z.string(), url: z.string().url() })).optional(), status: z.enum(['draft', 'published', 'closed']).optional() });
const submissionInput = z.object({ answers:z.array(z.string().trim().min(1).max(5000)).max(30).optional(),assignmentId: z.string(), studentId: z.string().optional(), answerText: z.string().optional(), files: z.array(z.object({ name: z.string(), url: z.string().url() })).optional(), status: z.enum(['draft', 'submitted']).default('submitted') });
const assessmentInput = z.object({ cbtExamId:z.string().regex(/^[a-f0-9]{24}$/i).optional(), title: z.string().min(1), type: z.enum(['test', 'exam', 'project', 'assignment']), subjectId: z.string(), classId: z.string(), schoolYearId: z.string(), term: z.string().min(1), maxScore: z.number().positive(), published: z.boolean().optional() });
const gradeInput = z.object({ assessmentId: z.string(), studentId: z.string(), score: z.number().min(0), grade: z.string().optional(), remarks: z.string().optional() });
const reportInput = z.object({ schoolYearId: z.string(), term: z.string().min(1), teacherComment: z.string().optional(), principalComment: z.string().optional() });
const rollCallInput = z.object({
  classId: z.string().regex(/^[\da-f]{24}$/i),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z.array(z.object({
    studentId: z.string().regex(/^[\da-f]{24}$/i),
    status: z.enum(['present', 'absent', 'late', 'excused']),
    remarks: z.string().optional()
  })).min(1)
});

async function isStudentAccount(request: AuthenticatedRequest) {
  return Boolean(await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'student' }));
}

async function ownStudent(request: AuthenticatedRequest) {
  return Student.findOne({ userId: request.user!.id }).select('_id classId').lean();
}

async function teacherCanAccessClass(userId: string, classId: string) {
  const scope = await getTeacherScope(userId);
  return scope.classTeacherClassIds.includes(classId);
}

async function deliverAbsenceNotifications(input: {
  inAppOnly?: boolean;
  classTeacherId?: string;
  entries: Array<{ studentId: string; status: string }>;
  date: Date;
  actorId: string;
}) {
  const policy = await AbsenceNotificationPolicy.findById('absence-notifications').lean();
  if (!policy?.enabled) return;
  const eligibleEntries = input.entries.filter((entry) => entry.status === 'absent');
  if (!eligibleEntries.length) return;
  const studentIds = eligibleEntries.map((entry) => entry.studentId);
  const records = await AttendanceRecord.find({ studentId: { $in: studentIds }, subjectId: null, date: { $lte: input.date } })
    .select('studentId status date')
    .sort({ date: -1 })
    .lean();
  const recordsByStudent = new Map<string, typeof records>();
  for (const record of records) {
    const key = String(record.studentId);
    recordsByStudent.set(key, [...(recordsByStudent.get(key) ?? []), record]);
  }
  const alerts = eligibleEntries.flatMap((entry) => {
    const streak = currentAbsenceStreak(recordsByStudent.get(entry.studentId) ?? []);
    return isAbsenceAlertEligible(streak.count) && streak.startDate
      ? [{ studentId: entry.studentId, count: streak.count, startDate: streak.startDate }]
      : [];
  });
  if (!alerts.length) return;

  const alertStudentIds = alerts.map((alert) => alert.studentId);
  const guardianLinks = await StudentGuardian.find({ studentId: { $in: alertStudentIds } })
    .select('studentId guardianId phoneNumber')
    .lean();
  const guardianIds = guardianLinks.map((link) => link.guardianId);
  const schoolwideRoles = await Role.find({ permissions: 'records:schoolwide' }).select('_id').lean();
  const [guardianUsers, administratorUsers, classTeacher] = await Promise.all([
    User.find({ _id: { $in: guardianIds }, status: 'active' }).select('_id email').lean(),
    User.find({ roleIds: { $in: schoolwideRoles.map((role) => role._id) }, status: 'active' }).select('_id email').lean(),
    input.classTeacherId ? Staff.findById(input.classTeacherId).select('userId').lean() : Promise.resolve(null)
  ]);
  const teacherUser = classTeacher ? await User.findById(classTeacher.userId).select('_id email status').lean() : null;
  const staffById = new Map([...administratorUsers, ...(teacherUser?.status === 'active' ? [teacherUser] : [])].map((user) => [String(user._id), user]));
  const guardiansById = new Map(guardianUsers.map((user) => [String(user._id), user]));
  const linksByStudent = new Map<string, typeof guardianLinks>();
  for (const link of guardianLinks) {
    const key = String(link.studentId);
    linksByStudent.set(key, [...(linksByStudent.get(key) ?? []), link]);
  }
  const recipientsForStudent = (studentId: string) => {
    const recipients = new Map<string, { id: string; email?: string; phone?: string; audience: 'guardian' | 'staff' }>();
    for (const user of staffById.values()) recipients.set(String(user._id), { id: String(user._id), email: user.email, audience: 'staff' });
    for (const link of linksByStudent.get(studentId) ?? []) {
      const guardian = guardiansById.get(String(link.guardianId));
      if (guardian) recipients.set(String(guardian._id), { id: String(guardian._id), email: guardian.email, ...(link.phoneNumber ? { phone: link.phoneNumber } : {}), audience: 'guardian' });
    }
    return [...recipients.values()];
  };
  const muted = policy.channels?.inApp ? await mutedRecipients('attendance', [...staffById.keys(), ...guardiansById.keys()]) : new Set<string>();
  for (const alert of alerts) {
    for (const recipient of recipientsForStudent(alert.studentId)) {
      const channels = [
        ...(policy.channels?.inApp && !muted.has(recipient.id) ? ['in_app' as const] : []),
        ...(!input.inAppOnly && policy.channels?.email ? ['email' as const] : []),
        ...(!input.inAppOnly && policy.channels?.sms ? ['sms' as const] : [])
      ];
      for (const channel of channels) {
        const dedupeKey = absenceNotificationDedupeKey(alert.studentId, alert.startDate, recipient.id, channel);
        const existingDelivery = await NotificationDelivery.findOne({ dedupeKey }).select('status').lean();
        if (existingDelivery && existingDelivery.status !== 'skipped') continue;
        const attemptedAt = new Date();
        try {
          if (existingDelivery) {
            const retry = await NotificationDelivery.updateOne({ dedupeKey, status: 'skipped' }, {
              $set: { status: 'attempting', attemptedAt, outcome: undefined },
              $push: { attempts: { attemptedAt, status: 'attempting' } }
            });
            if (retry.modifiedCount !== 1) continue;
          } else {
            await NotificationDelivery.create({
              dedupeKey,
              studentId: alert.studentId,
              recipientId: recipient.id,
              triggeredBy: input.actorId,
              channel,
              status: 'attempting',
              attemptedAt,
              attempts: [{ attemptedAt, status: 'attempting' }]
            });
          }
        } catch (error) {
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) continue;
          throw error;
        }
        let outcome: { status: 'delivered' | 'accepted' | 'failed' | 'skipped'; outcome: string };
        if (channel === 'in_app') {
          await Notification.create({
            recipientId: recipient.id,
            type: 'attendance.absence_alert',
            title: 'Attendance follow-up',
            message: `A student in your authorized school scope has ${alert.count} consecutive recorded absences.`,
            data: { studentId: alert.studentId },
            dedupeKey,
            deliveredAt: new Date()
          });
          outcome = { status: 'delivered', outcome: 'in_app_notification_created' };
        } else {
          const to = channel === 'email' ? recipient.email : recipient.phone;
          outcome = to
            ? await sendAbsenceWebhook({ channel, to, consecutiveAbsences: alert.count, audience: recipient.audience })
            : { status: 'skipped', outcome: 'recipient_contact_unavailable' };
        }
        await NotificationDelivery.updateOne({ dedupeKey }, {
          $set: { status: outcome.status, outcome: outcome.outcome },
          $push: { attempts: { attemptedAt: new Date(), status: outcome.status, outcome: outcome.outcome } }
        });
      }
    }
  }
}

router.get('/attendance/command', requirePermission('records:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const parsedDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(request.query.date);
    if (!parsedDate.success) { response.status(400).json({ error: 'Provide an attendance date in YYYY-MM-DD format' }); return; }
    const start = new Date(`${parsedDate.data}T00:00:00.000Z`);
    if (!Number.isFinite(start.valueOf()) || start.toISOString().slice(0,10)!==parsedDate.data) {
      response.status(400).json({error:'Choose a valid attendance date.'}); return;
    }
    const end = new Date(start.getTime() + 86400000);
    const schoolwide = await hasSchoolwideRecordAccess(request.user!.roleIds);
    const teacherRole = await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' });
    if (!schoolwide && !teacherRole) {
      response.status(403).json({ error: 'Attendance command view is not available to this role' });
      return;
    }
    const scope = teacherRole && !schoolwide ? await getTeacherScope(request.user!.id) : null;
    const classFilter = scope ? { _id: { $in: scope.classTeacherClassIds } } : {};
    const classes = await SchoolClass.find(classFilter).select('_id name level section arm schoolYearId').sort({ level: 1, name: 1 }).lean();
    const classIds = classes.map((schoolClass) => schoolClass._id);
    const selected = request.query.classId;
    if (selected !== undefined && !classes.some(c=>String(c._id)===selected)) {
      response.status(404).json({error:'This class is unavailable.'}); return;
    }
    const years = await SchoolYear.find({_id:{$in:classes.map(c=>c.schoolYearId).filter(Boolean)}})
      .select('name status').sort({startsAt:-1}).lean();
    const students = await Student.find({ classId: { $in: classIds }, enrollmentStatus: 'active' })
      .select('_id admissionNumber userId classId')
      .sort({ admissionNumber: 1 })
      .lean();
    const studentIds = students.map((student) => student._id);
    const analytics=request.query.insights==='1';
    const periods=analytics ? await Term.find({schoolYearId:{$in:years.map(y=>y._id)},startsAt:{$lte:start},endsAt:{$gte:start}})
      .select('name schoolYearId startsAt endsAt').lean() : [];
    const streakStart=start.getTime()-90*86400000;
    const historyStart=new Date(Math.min(streakStart,...periods.map(t=>t.startsAt?.getTime()??streakStart)));
    const [todayRecords, recentRecords, users] = await Promise.all([
      AttendanceRecord.find({ studentId: { $in: studentIds }, subjectId: null, date: { $gte: start, $lt: end } }).select('studentId classId status').lean(),
      AttendanceRecord.find({ studentId: { $in: studentIds }, subjectId: null, date: { $gte: historyStart, $lt: end } }).select('studentId classId status date').sort({ date: -1 }).lean(),
      User.find({ _id: { $in: students.map((student) => student.userId) } }).select('firstName lastName').lean()
    ]);
    const placement = new Map(students.map(s=>[String(s._id),String(s.classId)]));
    const sameClass = (record:{studentId:unknown;classId:unknown}) =>
      placement.get(String(record.studentId))===String(record.classId);
    const attendanceByStudent = new Map(todayRecords.filter(sameClass).map((record) => [String(record.studentId), record]));
    const usersById = new Map(users.map((user) => [String(user._id), user]));
    const studentsByClass = new Map<string, typeof students>();
    for (const student of students) {
      const key = String(student.classId);
      studentsByClass.set(key, [...(studentsByClass.get(key) ?? []), student]);
    }
    const history=recentRecords.filter(sameClass);
    const streaks = consecutiveRecordedAbsences(history.filter(r=>r.date.getTime()>=streakStart));
    const analysis=analytics?attendanceInsights(end,history,classes,periods):undefined;
    const reviewStudents=analysis?students.filter(s=>analysis.flagged.has(String(s._id))):[];
    const classesWithAttendance = classes.map((schoolClass) => {
      const roster = studentsByClass.get(String(schoolClass._id)) ?? [];
      const counts = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 };
      for (const student of roster) {
        const status = attendanceByStudent.get(String(student._id))?.status;
        if (status) counts[status]++;
        else counts.unmarked++;
      }
      return { ...schoolClass, enrolled: roster.length, counts };
    });
    const alertStudents = students.filter((student) => (streaks.get(String(student._id)) ?? 0) >= 2);
    const absentStudents = students.filter((student) => attendanceByStudent.get(String(student._id))?.status === 'absent');
    const followUpStudents = [...new Map([...alertStudents, ...absentStudents, ...reviewStudents].map((student) => [String(student._id), student])).values()];
    const guardianRelationships = followUpStudents.length
      ? await StudentGuardian.find({ studentId: { $in: followUpStudents.map((student) => student._id) } })
        .select('studentId guardianId relationship phoneNumber isPrimaryContact')
        .lean()
      : [];
    const guardianUsers = guardianRelationships.length
      ? await User.find({ _id: { $in: guardianRelationships.map((relationship) => relationship.guardianId) }, status: 'active' })
        .select('firstName lastName email')
        .lean()
      : [];
    const guardianUsersById = new Map(guardianUsers.map((guardian) => [String(guardian._id), guardian]));
    const guardianContactsByStudent = new Map<string, Array<{ name: string; email: string; phoneNumber?: string; relationship: string; isPrimaryContact: boolean }>>();
    for (const relationship of guardianRelationships) {
      const guardian = guardianUsersById.get(String(relationship.guardianId));
      if (!guardian) continue;
      const studentId = String(relationship.studentId);
      guardianContactsByStudent.set(studentId, [...(guardianContactsByStudent.get(studentId) ?? []), {
        name: `${guardian.firstName} ${guardian.lastName}`,
        email: guardian.email,
        ...(relationship.phoneNumber ? { phoneNumber: relationship.phoneNumber } : {}),
        relationship: relationship.relationship,
        isPrimaryContact: relationship.isPrimaryContact
      }]);
    }
    const contactsForStudent = (studentId: string) => (guardianContactsByStudent.get(studentId) ?? [])
      .sort((left, right) => Number(right.isPrimaryContact) - Number(left.isPrimaryContact));
    const absentStudentFollowUps = absentStudents.flatMap((student) => {
      const user = usersById.get(String(student.userId));
      if (!user) return [];
      const schoolClass = classes.find((item) => String(item._id) === String(student.classId));
      return [{
        studentId: student._id,
        admissionNumber: student.admissionNumber,
        studentName: `${user.firstName} ${user.lastName}`,
        classId: student.classId,
        className: schoolClass?.name ?? 'Unknown class',
        guardianContacts: contactsForStudent(String(student._id))
      }];
    });
    const absenceAlerts = alertStudents.flatMap((student) => {
      const user = usersById.get(String(student.userId));
      if (!user) return [];
      const guardianContacts = contactsForStudent(String(student._id));
      return [{
        studentId: student._id,
        admissionNumber: student.admissionNumber,
        studentName: `${user.firstName} ${user.lastName}`,
        classId: student.classId,
        consecutiveRecordedAbsences: streaks.get(String(student._id)),
        guardianContacts
      }];
    });
    const roster = selected ? (studentsByClass.get(String(selected)) ?? []).map(student=>{
      const user=usersById.get(String(student.userId));
      return { studentId:student._id, admissionNumber:student.admissionNumber,
        name:user ? [user.firstName,user.lastName].filter(Boolean).join(' ') : student.admissionNumber,
        status:attendanceByStudent.get(String(student._id))?.status ?? 'unmarked' };
    }) : undefined;
    const insights=analysis && {
      daily:analysis.daily, terms:analysis.terms, threshold:analysis.threshold,
      followUps:reviewStudents.map(s=>{
        const user=usersById.get(String(s.userId));
        return {studentId:s._id,classId:s.classId,admissionNumber:s.admissionNumber,
          name:user?[user.firstName,user.lastName].filter(Boolean).join(' '):s.admissionNumber,
          ...analysis.flagged.get(String(s._id)),guardianContacts:contactsForStudent(String(s._id))};
      })
    };
    response.json({ insights, years, roster, date: parsedDate.data, classes: classesWithAttendance, absenceAlerts, absentStudents: absentStudentFollowUps });
  } catch (error) { next(error); }
});

router.post('/attendance/roll-call', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = rollCallInput.parse(request.body);
    if (new Set(input.entries.map((entry) => entry.studentId)).size !== input.entries.length) {
      response.status(400).json({ error: 'Each student can appear only once in the roll call' });
      return;
    }
    const schoolClass = await SchoolClass.findById(input.classId).select('_id classTeacherId');
    if (!schoolClass) { response.status(404).json({ error: 'Class not found' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)
      && !await teacherCanAccessClass(request.user!.id, input.classId)) {
      response.status(403).json({ error: 'You can only submit a roll call for your assigned class' });
      return;
    }
    const students = await Student.find({ _id: { $in: input.entries.map((entry) => entry.studentId) }, classId: input.classId, enrollmentStatus: 'active' }).select('_id').lean();
    if (students.length !== input.entries.length) {
      response.status(400).json({ error: 'Every roll-call student must be actively enrolled in the selected class' });
      return;
    }
    const date = new Date(`${input.date}T00:00:00.000Z`);
    const beforeRecords = await AttendanceRecord.find({
      studentId: { $in: input.entries.map((entry) => entry.studentId) },
      subjectId: null,
      date
    }).select('_id studentId status remarks').lean();
    const beforeByStudent = new Map(beforeRecords.map((record) => [String(record.studentId), record]));
    await AttendanceRecord.bulkWrite(input.entries.map((entry) => ({
      updateOne: {
        filter: { studentId: new Types.ObjectId(entry.studentId), subjectId: null, date },
        update: {
          $set: { classId: new Types.ObjectId(input.classId), status: entry.status, ...(entry.remarks === undefined ? {} : { remarks: entry.remarks }), recordedBy: new Types.ObjectId(request.user!.id) },
          $setOnInsert: { studentId: new Types.ObjectId(entry.studentId), subjectId: null, date }
        },
        upsert: true
      }
    })));
    const savedRecords = await AttendanceRecord.find({
      studentId: { $in: input.entries.map((entry) => entry.studentId) },
      subjectId: null,
      date
    }).select('_id studentId status remarks').lean();
    const savedByStudent = new Map(savedRecords.map((record) => [String(record.studentId), record]));
    await Promise.all(input.entries.map((entry) => {
      const before = beforeByStudent.get(entry.studentId);
      const saved = savedByStudent.get(entry.studentId);
      if (!saved) throw new Error('Attendance roll-call record could not be reloaded for audit');
      return writeAuditLog({
        request,
        actorId: request.user!.id,
        action: before ? 'attendance.updated' : 'attendance.created',
        entityType: 'AttendanceRecord',
        entityId: String(saved._id),
        before: before ? { status: before.status, remarks: before.remarks } : undefined,
        after: { studentId: entry.studentId, classId: input.classId, date: input.date, status: entry.status, remarks: entry.remarks }
      });
    }));
    await deliverAbsenceNotifications({
      classTeacherId: schoolClass.classTeacherId ? String(schoolClass.classTeacherId) : undefined,
      entries: input.entries.map((entry) => ({ studentId: entry.studentId, status: entry.status })),
      date,
      actorId: request.user!.id
    });
    response.json({ saved: input.entries.length, date: input.date, classId: input.classId });
  } catch (error) { next(error); }
});

router.get('/attendance', requirePermission('records:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    if (request.query.studentId) filter.studentId = request.query.studentId;
    if (request.query.classId) filter.classId = request.query.classId;
    if (request.query.rollCall === 'true') filter.subjectId = null;
    if (request.query.date) filter.date = { $gte: new Date(String(request.query.date)), $lt: new Date(new Date(String(request.query.date)).getTime() + 86400000) };
    if (await isStudentAccount(request)) {
      const student = await ownStudent(request);
      filter.studentId = student?._id ?? { $in: [] };
    }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      filter.$and = [teacherRecordFilter(await getTeacherScope(request.user!.id))];
    }
    response.json({ attendance: await AttendanceRecord.find(filter).populate('studentId').sort({ date: -1 }).lean() });
  } catch (error) { next(error); }
});

router.post('/attendance', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = attendanceInput.parse(request.body);
    const [student, schoolClass] = await Promise.all([
      Student.findById(input.studentId).select('classId'),
      SchoolClass.findById(input.classId).select('_id classTeacherId')
    ]);
    if (!student || !schoolClass) { response.status(404).json({ error: 'Student or class not found' }); return; }
    if (String(student.classId) !== input.classId) { response.status(400).json({ error: 'The student is not currently enrolled in the selected class' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const allowed = input.subjectId
        ? isAssignedSubject(scope, input.classId, input.subjectId)
        : scope.classTeacherClassIds.includes(input.classId);
      if (!allowed) { response.status(403).json({ error: 'You are not assigned to record attendance for this class and subject' }); return; }
    }
    const filter = { studentId: input.studentId, subjectId: input.subjectId ?? null, date: input.date };
    const before = await AttendanceRecord.findOne(filter).lean();
    const attendance = await AttendanceRecord.findOneAndUpdate(filter, { ...input, recordedBy: request.user!.id }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: before ? 'attendance.updated' : 'attendance.created', entityType: 'AttendanceRecord', entityId: attendance!.id, before, after: attendance!.toObject() });
    if (!input.subjectId && input.status === 'absent') {
      await afterSave(() => deliverAbsenceNotifications({
        inAppOnly: true, actorId: request.user!.id, date: input.date,
        classTeacherId: schoolClass.classTeacherId?.toString(),
        entries: [{ studentId: input.studentId, status: input.status }]
      }));
    }
    response.status(before ? 200 : 201).json({ attendance });
  } catch (error) { next(error); }
});

router.get('/assignments', requirePermission('records:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.classId ? { classId: request.query.classId } : {};
    if (await isStudentAccount(request)) {
      const student = await ownStudent(request);
      filter.classId = student?.classId ?? { $in: [] };
      filter.status = 'published';
    }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      filter.$and = [teacherRecordFilter(await getTeacherScope(request.user!.id))];
    }
    const assignments=await Assignment.find(filter).select('-answerKey').populate('subjectId','name code').sort({dueAt:1}).lean();
    if(await isStudentAccount(request)){
      const student=await ownStudent(request);
      const responses=student?await AssignmentSubmission.find({assignmentId:{$in:assignments.map(a=>a._id)},studentId:student._id}).select('assignmentId status submittedAt answers answerText').lean():[];
      response.json({assignments:assignments.map(a=>({...a,submission:responses.find(r=>String(r.assignmentId)===String(a._id))}))});return;
    }
    response.json({assignments});
  } catch (error) { next(error); }
});

router.post('/assignments', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = assignmentInput.parse(request.body);
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!isAssignedSubject(scope, input.classId, input.subjectId)) { response.status(403).json({ error: 'You are not assigned to this class and subject' }); return; }
    }
    const {questions=[],...details}=input;
    const assignment = await Assignment.create({ ...details,questions:questions.map(({correctAnswer,...prompt})=>prompt),answerKey:questions.map(q=>q.correctAnswer), teacherId: request.user!.id });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'assignment.created', entityType: 'Assignment', entityId: assignment.id, after: {...details,questionCount:questions.length} });
    if(assignment.status==='published') await assignmentAlert(assignment);
    const {answerKey,...safe}=assignment.toObject();
    response.status(201).json({ assignment:safe });
  } catch (error) { next(error); }
});

router.get('/assignments/:id/review',requirePermission('records:manage'),async(request:AuthenticatedRequest,response,next)=>{
  try{
    const assignment=await Assignment.findById(request.params.id).select('classId subjectId +answerKey').lean();
    if(!assignment){response.status(404).json({error:'Assignment not found'});return}
    if(!await hasSchoolwideRecordAccess(request.user!.roleIds)&&!isAssignedSubject(await getTeacherScope(request.user!.id),String(assignment.classId),String(assignment.subjectId))){
      response.status(403).json({error:'Choose an assigned class and subject.'});return;
    }
    const submissions=await AssignmentSubmission.find({assignmentId:assignment._id,status:{$ne:'draft'}}).select('studentId submittedAt status answers answerText')
      .populate({path:'studentId',select:'userId admissionNumber',populate:{path:'userId',select:'firstName lastName'}}).sort({submittedAt:-1}).lean();
    response.json({answerKey:assignment.answerKey??[],submissions});
  }catch(error){next(error)}
});

router.post('/assignments/:id/publish',requirePermission('records:manage'),async(request:AuthenticatedRequest,response,next)=>{
  try{
    const assignment=await Assignment.findById(request.params.id).select('classId subjectId');
    if(!assignment){response.status(404).json({error:'Assignment not found'});return}
    if(!await hasSchoolwideRecordAccess(request.user!.roleIds)&&!isAssignedSubject(await getTeacherScope(request.user!.id),String(assignment.classId),String(assignment.subjectId))){
      response.status(403).json({error:'Choose an assigned class and subject.'});return;
    }
    const updated=await Assignment.findOneAndUpdate({_id:assignment._id,status:'draft'},{status:'published'},{new:true});
    if(!updated){response.status(409).json({error:'Only drafts can be published.'});return}
    await writeAuditLog({request,actorId:request.user!.id,action:'assignment.published',entityType:'Assignment',entityId:updated.id});
    await assignmentAlert(updated);
    response.json({status:updated.status});
  }catch(error){next(error)}
});

router.post('/assignment-submissions', requirePermission('records:submit'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = submissionInput.parse(request.body);
    const currentStudent = await ownStudent(request);
    if (!currentStudent) { response.status(403).json({ error: 'Student profile not found for this account' }); return; }
    const studentId = String(currentStudent._id);
    const assignment = await Assignment.findById(input.assignmentId).select('dueAt classId status questions');
    if (!assignment) { response.status(404).json({ error: 'Assignment not found' }); return; }
    if (String(assignment.classId) !== String(currentStudent.classId) || assignment.status !== 'published') { response.status(403).json({ error: 'This assignment is not available to your class' }); return; }
    if(assignment.questions?.length){
      const answers=input.answers;
      if(!answers||answers.length!==assignment.questions.length||assignment.questions.some((q,i)=>q.options.length&&!q.options.includes(answers[i]))){
        response.status(400).json({error:'Answer each question using the available choices.'});return;
      }
      input.answerText=answers.map((answer,i)=>(i+1)+'. '+answer).join('\n');
    }else if(input.status==='submitted'&&!input.answerText?.trim()&&!input.files?.length){
      response.status(400).json({error:'Enter your answer before submitting.'});return;
    }
    const status = input.status === 'submitted' && new Date() > assignment.dueAt ? 'late' : input.status;
    const before = await AssignmentSubmission.findOne({ assignmentId: input.assignmentId, studentId }).lean();
    if(before?.status==='graded'){response.status(409).json({error:'This assignment has already been graded.'});return}
    const submission = await AssignmentSubmission.findOneAndUpdate({ assignmentId: input.assignmentId, studentId }, { ...input, studentId, submittedAt: input.status === 'submitted' ? new Date() : undefined, status }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: before ? 'assignment.submission_updated' : 'assignment.submitted', entityType: 'AssignmentSubmission', entityId: submission!.id, before, after: submission!.toObject() });
    response.status(before ? 200 : 201).json({ submission });
  } catch (error) { next(error); }
});

router.get('/assessment-weights', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const { classId, term } = z.object({ classId: z.string().regex(/^[a-f0-9]{24}$/i), term: z.string().min(1) }).parse(request.query);
    if (!await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!scope.assignments.some(a => a.classId === classId)) {
        response.status(403).json({error: 'Choose an assigned class.'}); return;
      }
    }
    const group = await SchoolClass.findById(classId).select('schoolYearId');
    if (!group) { response.status(404).json({error:'Class not found'}); return; }
    const published = await ReportCard.findOne({ classId, schoolYearId:group.schoolYearId, term, publishedAt:{$ne:null} }).select('weights').lean();
    response.json({locked:Boolean(published),weights:published ? published.weights ?? null : await weightsFor(classId)});
  } catch (error) { next(error); }
});

router.get('/assessments', requirePermission('records:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.classId ? { classId: request.query.classId } : {};
    if (await isStudentAccount(request)) {
      const student = await ownStudent(request);
      filter.classId = student?.classId ?? { $in: [] };
      filter.published = true;
    }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      filter.$and = [teacherRecordFilter(await getTeacherScope(request.user!.id))];
    }
    response.json({ assessments: await Assessment.find(filter).populate('subjectId', 'name code').sort({ createdAt: -1 }).lean() });
  } catch (error) { next(error); }
});

router.post('/assessments', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = assessmentInput.parse(request.body);
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!isAssignedSubject(scope, input.classId, input.subjectId)) { response.status(403).json({ error: 'You are not assigned to this class and subject' }); return; }
    }
    const [schoolClass, subject] = await Promise.all([
      SchoolClass.findById(input.classId).select('schoolYearId'),
      Subject.findById(input.subjectId).select('_id')
    ]);
    if (!schoolClass || !subject) { response.status(404).json({ error: 'Class or subject not found' }); return; }
    if (String(schoolClass.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'The selected class does not belong to this school year' }); return; }
    const term = await Term.findOne({ schoolYearId: input.schoolYearId, name: input.term }).select('_id');
    if (!term) { response.status(400).json({ error: 'Select a configured term for this school year' }); return; }
    if(input.cbtExamId){
      if(!await CbtExam.exists({_id:input.cbtExamId,classId:input.classId,subjectId:input.subjectId})){response.status(400).json({error:'Choose a CBT for this class and subject.'});return}
      if(await ReportCard.exists({classId:input.classId,schoolYearId:input.schoolYearId,term:input.term,publishedAt:{$ne:null}})){response.status(409).json({error:'Reports are already published for this class and term.'});return}
      const weights=await weightsFor(input.classId);
      if(weights&&weights[input.type]===0){response.status(400).json({error:'That category has zero weight. Choose a category that counts.'});return}
      if(await Assessment.exists({cbtExamId:input.cbtExamId})){response.status(409).json({error:'This CBT already counts toward an assessment.'});return}
    }
    const assessment = await Assessment.create(input).catch(error=>{
      if(error.code===11000 && input.cbtExamId)return null;
      throw error;
    });
    if(!assessment){response.status(409).json({error:'This CBT already counts toward an assessment.'});return}
    await writeAuditLog({ request, actorId: request.user!.id, action: 'assessment.created', entityType: 'Assessment', entityId: assessment.id, after: input });
    response.status(201).json({ assessment });
  } catch (error) { next(error); }
});

router.get('/grades', requirePermission('records:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.studentId ? { studentId: request.query.studentId } : {};
    if (await isStudentAccount(request)) {
      const student = await ownStudent(request);
      filter.studentId = student?._id ?? { $in: [] };
      const publishedAssessments = await Assessment.find({ classId: student?.classId ?? { $in: [] }, published: true }).select('_id schoolYearId term').lean();
      const allowedAssessments = await Promise.all(publishedAssessments.map(async (assessment) => ({
        id: assessment._id,
        allowed: student ? (await resultGateStatus({ studentId: String(student._id), schoolYearId: String(assessment.schoolYearId), term: assessment.term })).allowed : false
      })));
      filter.assessmentId = { $in: allowedAssessments.filter((assessment) => assessment.allowed).map((assessment) => assessment.id) };
    }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const assignedAssessments = await Assessment.find(teacherRecordFilter(await getTeacherScope(request.user!.id))).select('_id').lean();
      filter.assessmentId = { $in: assignedAssessments.map((assessment) => assessment._id) };
    }
    if(request.query.classId){
      const classId=z.string().regex(/^[a-f0-9]{24}$/i).parse(request.query.classId);
      const ids=await Assessment.find({classId,...(filter.assessmentId?{_id:filter.assessmentId}:{})}).distinct('_id');
      filter.assessmentId={$in:ids};
    }
    const linked=await Assessment.find({cbtExamId:{$exists:true},...(filter.assessmentId?{_id:filter.assessmentId}:{})}).lean();
    const manual=await Grade.find(filter).populate('assessmentId').sort({createdAt:-1}).lean();
    const computed=typeof filter.studentId==='object' && !(filter.studentId instanceof Types.ObjectId) ? [] : await cbtMarks(linked,filter.studentId?String(filter.studentId):undefined);
    response.json({grades:[...computed,...manual]});
  } catch (error) { next(error); }
});

router.post('/grades', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = gradeInput.parse(request.body);
    const assessment = await Assessment.findById(input.assessmentId).select('maxScore classId subjectId cbtExamId');
    if(assessment?.cbtExamId){response.status(409).json({error:'Linked scores come directly from CBT submissions.'});return}
    if (!assessment) { response.status(404).json({ error: 'Assessment not found' }); return; }
    const student = await Student.findById(input.studentId).select('classId');
    if (!student || String(student.classId) !== String(assessment.classId)) { response.status(400).json({ error: 'The student is not enrolled in the assessment class' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!isAssignedSubject(scope, String(assessment.classId), String(assessment.subjectId))) { response.status(403).json({ error: 'You are not assigned to this assessment class and subject' }); return; }
    }
    if (input.score > assessment.maxScore) { response.status(400).json({ error: 'Score cannot exceed the assessment maximum' }); return; }
    input.grade = evaluate(await scaleFor(assessment.classId), Math.round(input.score / assessment.maxScore * 10000) / 100).grade;
    const before = await Grade.findOne({ assessmentId: input.assessmentId, studentId: input.studentId }).lean();
    const grade = await Grade.findOneAndUpdate({ assessmentId: input.assessmentId, studentId: input.studentId }, { ...input, gradedBy: request.user!.id, gradedAt: new Date() }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    await writeAuditLog({ request, actorId: request.user!.id, action: before ? 'grade.updated' : 'grade.created', entityType: 'Grade', entityId: grade!.id, before, after: grade!.toObject() });
    response.status(before ? 200 : 201).json({ grade });
  } catch (error) { next(error); }
});

router.get('/my-report-cards', async (request: AuthenticatedRequest, response, next) => {
  try {
    const [students, guardianships] = await Promise.all([
      Student.find({ userId: request.user!.id }).select('_id').lean(),
      StudentGuardian.find({ guardianId: request.user!.id }).select('studentId').lean()
    ]);
    const studentIds = [...students.map((student) => student._id), ...guardianships.map((link) => link.studentId)];
    const filter: Record<string, unknown> = { studentId: { $in: studentIds }, publishedAt: { $exists: true, $ne: null } };
    if (request.query.schoolYearId) filter.schoolYearId = request.query.schoolYearId;
    if (request.query.term) filter.term = request.query.term;
    const reportCards = await ReportCard.find(filter)
      .populate<{ studentId: { _id: Types.ObjectId; admissionNumber: string; photoUrl?: string; userId: { firstName: string; lastName: string } }; schoolYearId: { _id: Types.ObjectId; name: string } }>('schoolYearId', 'name startsAt endsAt')
      .populate({ path: 'studentId', select: 'admissionNumber userId photoUrl classId', populate: { path: 'userId', select: 'firstName lastName' } })
      .populate('classId', 'name level section arm')
      .sort({ createdAt: -1 })
      .lean();
    const cardsMissingClass = reportCards.filter((card) => !card.classId);
    const enrollments = cardsMissingClass.length ? await StudentEnrollment.find({
      $or: cardsMissingClass.map((card) => ({ studentId: card.studentId._id, schoolYearId: card.schoolYearId._id }))
    }).select('studentId schoolYearId classId').lean() : [];
    const resolvedClasses = resolveReportCardClassIds(
      reportCards.map((card) => ({
        id: String(card._id),
        studentId: String(card.studentId._id),
        schoolYearId: String(card.schoolYearId._id),
        classId: card.classId ? String(card.classId._id) : undefined
      })),
      enrollments.map((enrollment) => ({ studentId: String(enrollment.studentId), schoolYearId: String(enrollment.schoolYearId), classId: String(enrollment.classId) }))
    );
    const classIds = [...new Set([...resolvedClasses.values()].filter((id): id is string => Boolean(id)))];
    const classes = await SchoolClass.find({ _id: { $in: classIds } }).select('name level section arm').lean();
    const classesById = new Map(classes.map((schoolClass) => [String(schoolClass._id), schoolClass]));
    const historicalCards = reportCards.map((card) => {
      const historicalClassId = resolvedClasses.get(String(card._id));
      return { ...card, classId: card.classId ?? (historicalClassId ? classesById.get(historicalClassId) ?? null : null) };
    });
    const historicalCardsById = new Map(historicalCards.map((card) => [String(card._id), card]));
    const gateResults = await Promise.all(reportCards.map(async (reportCard) => ({
      reportCard: historicalCardsById.get(String(reportCard._id))!,
      gate: await resultGateStatus({ studentId: String(reportCard.studentId._id), schoolYearId: String(reportCard.schoolYearId._id), term: reportCard.term })
    })));
    const marks=gateResults.some(item=>item.gate.allowed)?await SchoolSettings.findOne({status:'published'}).select('reportSignature reportStamp').lean():null;
    response.json({
      marks: {signature:marks?.reportSignature, stamp:marks?.reportStamp},
      reportCards: gateResults.filter((item) => item.gate.allowed).map((item) => item.reportCard),
      blockedReportCards: gateResults.filter((item) => !item.gate.allowed).map((item) => ({
        studentId: item.reportCard.studentId._id,
        studentName: `${item.reportCard.studentId.userId.firstName} ${item.reportCard.studentId.userId.lastName}`,
        schoolYearId: item.reportCard.schoolYearId._id,
        schoolYear: item.reportCard.schoolYearId.name,
        term: item.reportCard.term
      }))
    });
  } catch (error) { next(error); }
});

router.get('/report-cards', requirePermission('records:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    for (const key of ['studentId', 'classId'] as const) {
      const value = request.query[key];
      if (value !== undefined && (typeof value !== 'string' || !/^[\da-f]{24}$/i.test(value))) {
        response.status(400).json({ error: `Invalid ${key}` });
        return;
      }
    }
    const scopes: Array<string[] | undefined> = [];
    if (request.query.classId) {
      const [enrolledStudents, snapshotStudents] = await Promise.all([
        StudentEnrollment.find({ classId: request.query.classId }).distinct('studentId'),
        ReportCard.find({ classId: request.query.classId }).distinct('studentId')
      ]);
      scopes.push([...new Set([...enrolledStudents, ...snapshotStudents].map(String))]);
    }
    if (request.query.studentId) scopes.push([String(request.query.studentId)]);
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      const students = await Student.find({ classId: { $in: scope.classTeacherClassIds } }).select('_id').lean();
      scopes.push(students.map((student) => String(student._id)));
    }
    const allowedStudentIds = intersectStudentIds(scopes);
    const filter: Record<string, unknown> = allowedStudentIds ? { studentId: { $in: allowedStudentIds } } : {};
    const reportCards = await ReportCard.find(filter).populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level section arm' }] }).populate('classId', 'name level section arm').populate<{ schoolYearId: { _id: Types.ObjectId; name: string } }>('schoolYearId', 'name').sort({ createdAt: -1 }).lean();
    const cardsMissingClass = reportCards.filter((card) => !card.classId);
    const historicalEnrollments = cardsMissingClass.length ? await StudentEnrollment.find({
      $or: cardsMissingClass.map((card) => ({ studentId: card.studentId, schoolYearId: card.schoolYearId }))
    }).select('studentId schoolYearId classId').lean() : [];
    const resolvedClasses = resolveReportCardClassIds(
      reportCards.map((card) => ({
        id: String(card._id),
        studentId: String(card.studentId._id),
        schoolYearId: String(card.schoolYearId._id),
        classId: card.classId ? String(card.classId._id) : undefined
      })),
      historicalEnrollments.map((enrollment) => ({
        studentId: String(enrollment.studentId),
        schoolYearId: String(enrollment.schoolYearId),
        classId: String(enrollment.classId)
      }))
    );
    const missingHistoricalClassIds = [...new Set([...resolvedClasses.values()].filter((classId): classId is string => Boolean(classId)))];
    const classRecords = await SchoolClass.find({ _id: { $in: missingHistoricalClassIds } }).select('name level section arm').lean();
    const classesById = new Map(classRecords.map((schoolClass) => [String(schoolClass._id), schoolClass]));
    const resolvedReportCards = reportCards.map((card) => {
      const resolvedClassId = resolvedClasses.get(String(card._id));
      const schoolClass = resolvedClassId ? classesById.get(resolvedClassId) : undefined;
      return {
        ...card,
        classId: card.classId ?? schoolClass ?? null,
        classResolution: card.classId ? 'snapshot' : schoolClass ? 'enrollment' : 'unresolved'
      };
    });
    const matchingReportCards = typeof request.query.classId === 'string'
      ? resolvedReportCards.filter((card) => card.classId && String(card.classId._id) === request.query.classId)
      : resolvedReportCards;
    const unresolvedHistoricalRecords = resolvedReportCards
      .filter((card) => card.classResolution === 'unresolved')
      .map((card) => ({ id: String(card._id), studentId: String(card.studentId._id), schoolYear: card.schoolYearId.name, term: card.term }));
    response.json({ reportCards: matchingReportCards, unresolvedHistoricalRecords });
  } catch (error) { next(error); }
});

router.post('/report-cards/:studentId/publish', requirePermission('records:publish'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = reportInput.parse(request.body);
    const term = await Term.findOne({ schoolYearId: input.schoolYearId, name: input.term }).select('_id');
    if (!term) { response.status(400).json({ error: 'Select a configured term for this school year' }); return; }
    const student = await Student.findById(request.params.studentId).select('classId');
    if (!student) { response.status(404).json({ error: 'Student not found' }); return; }
    const enrollment = await StudentEnrollment.findOne({ studentId: student._id, schoolYearId: input.schoolYearId }).select('classId');
    if (!enrollment) { response.status(400).json({ error: 'No class enrollment exists for this student in the selected school year. Review the historical record before publishing.' }); return; }
    const reportClassId = enrollment.classId;
    const assessments = await Assessment.find({ classId: reportClassId, schoolYearId: input.schoolYearId, term: input.term }).select('_id subjectId maxScore title type cbtExamId').lean();
    const linkedMarks=await cbtMarks(assessments,String(student._id));
    const grades = await Grade.find({ assessmentId: { $in: assessments.map((assessment) => assessment._id) }, studentId: student._id }).lean();
    const subjects = await Subject.find({ _id: { $in: assessments.map((assessment) => assessment.subjectId) } }).select('name').lean();
    // Re-publication keeps the original rules, including the legacy scale for older cards.
    const previous = await ReportCard.findOne({studentId:student._id,schoolYearId:input.schoolYearId,term:input.term}).select('publishedAt gradingBands weights').lean();
    const gradingBands = previous?.gradingBands?.length ? previous.gradingBands as Bands : previous?.publishedAt ? defaults : await scaleFor(reportClassId);
    // Keep the same scoring method for classmates ranked together.
    const prior = previous?.publishedAt ? previous : await ReportCard.findOne({classId:reportClassId,schoolYearId:input.schoolYearId,term:input.term,publishedAt:{$ne:null}}).select('weights').lean();
    const rule = prior ? prior.weights : await weightsFor(reportClassId);
    const weights = rule ? weightsSchema.parse(rule) : null;
    if(weights && !subjects.length){response.status(400).json({error:'Add assessments before publishing a weighted report.'});return}
    const missing:string[]=[];
    const marks=new Map(grades.map(g=>[String(g.assessmentId),g.score]));
    for(const mark of linkedMarks)marks.set(String(mark.assessmentId._id),mark.score);
    const subjectSnapshots = subjects.map((subject) => {
      const subjectAssessments = assessments.filter((assessment) => String(assessment.subjectId) === String(subject._id));
      const cbt=subjectAssessments.filter(a=>a.cbtExamId && (!weights||weights[a.type])).map(a=>{
        const score=marks.get(String(a._id));
        if(score===undefined&&!weights)missing.push(subject.name+' — missing CBT submission for '+a.title);
        return {title:a.title,score,maxScore:a.maxScore,type:a.type};
      });
      if(weights){
        const result=weightedResult(weights,subjectAssessments.map(a=>({type:a.type,title:a.title,maxScore:a.maxScore,score:marks.get(String(a._id))})));
        if(result.missing.length)missing.push(subject.name+' — '+result.missing.join(', '));
        return {subjectId:subject._id,subjectName:subject.name,cbt,average:result.average,components:result.components,...evaluate(gradingBands,result.average)};
      }

      const totalMax = subjectAssessments.reduce((total, assessment) => total + assessment.maxScore, 0);
      const totalScore = subjectAssessments.reduce((total, item) => total + (marks.get(String(item._id))??0), 0);
      const average = totalMax ? Math.round((totalScore / totalMax) * 10000) / 100 : 0;
      return { subjectId: subject._id, subjectName: subject.name, cbt, average, ...evaluate(gradingBands, average) };
    });
    if(missing.length){response.status(400).json({error:'Complete the marks before publishing. '+missing.join('. ')});return}
    const average = subjectSnapshots.length ? Math.round(subjectSnapshots.reduce((total, subject) => total + subject.average, 0) / subjectSnapshots.length * 100) / 100 : 0;
    const reportCard = await ReportCard.findOneAndUpdate({ studentId: student._id, schoolYearId: input.schoolYearId, term: input.term }, { ...input, studentId: student._id, classId: reportClassId, subjects: subjectSnapshots, weights, gradingBands, average, publishedAt: new Date(), publishedBy: request.user!.id }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
    const classmates = await ReportCard.find({ schoolYearId: input.schoolYearId, term: input.term, publishedAt: { $exists: true, $ne: null } })
      .select('_id studentId classId average')
      .lean();
    const classmatesMissingClass = classmates.filter((card) => !card.classId);
    const classmatesEnrollments = classmatesMissingClass.length ? await StudentEnrollment.find({
      schoolYearId: input.schoolYearId,
      studentId: { $in: classmatesMissingClass.map((card) => card.studentId) }
    }).select('studentId schoolYearId classId').lean() : [];
    const classByReportCard = resolveReportCardClassIds(
      classmates.map((card) => ({ id: String(card._id), studentId: String(card.studentId), schoolYearId: input.schoolYearId, classId: card.classId ? String(card.classId) : undefined })),
      classmatesEnrollments.map((record) => ({ studentId: String(record.studentId), schoolYearId: String(record.schoolYearId), classId: String(record.classId) }))
    );
    const classCards = classmates
      .filter((card) => classByReportCard.get(String(card._id)) === String(reportClassId))
      .map((card) => ({ id: String(card._id), average: card.average }));
    const positions = reportCardPositions(classCards);
    if (positions.size) {
      await ReportCard.bulkWrite(classCards.map((card) => ({
        updateOne: { filter: { _id: card.id }, update: { $set: { position: positions.get(card.id) } } }
      })));
      await writeAuditLog({
        request,
        actorId: request.user!.id,
        action: 'report_card.class_positions_recalculated',
        entityType: 'Class',
        entityId: String(student.classId),
        after: { schoolYearId: input.schoolYearId, term: input.term, studentCount: positions.size }
      });
    }
    const updatedReportCard = await ReportCard.findById(reportCard!._id);
    if (!updatedReportCard) throw new Error('Published report card could not be reloaded after ranking');
    await writeAuditLog({ request, actorId: request.user!.id, action: 'report_card.published', entityType: 'ReportCard', entityId: updatedReportCard.id, after: updatedReportCard.toObject() });
    await resultAlert(updatedReportCard);
    response.status(201).json({ reportCard: updatedReportCard });
  } catch (error) { next(error); }
});

export default router;
