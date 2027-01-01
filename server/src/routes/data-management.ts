import {financeReset,resetEnabled} from './finance-reset.js';
import { schoolConnection } from '../config/school.js';
import { Router } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import { env } from '../config/env.js';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { Role } from '../models/Role.js';

const router = Router();
const id = z.string().regex(/^[a-f0-9]{24}$/);
const categories = [
  'attendance',
  'billing',
  'results',
  'coursework',
  'clocks',
  'support',
  'maintenance',
  'guardians',
] as const;
const input = z
  .object({
    action: z.enum(['archive', 'delete', 'reset', 'restore', 'purge']),
    users: z.array(id).max(200).default([]),
    groups: z.array(z.enum(categories)).max(categories.length).default([]),
    batch: id.optional(),
    review: z.string().optional(),
    confirmation: z.string().optional(),
  })
  .strict();
type Input = z.infer<typeof input>;
type Row = mongoose.mongo.WithId<mongoose.mongo.Document>;
type Snapshot = Record<string, Row[]>;
const oid = (v: string) => new mongoose.Types.ObjectId(v);
const db = () => schoolConnection().db!;
const bin = () => db().collection('schoolRecoveryBatches');
const collection = (name: string) => db().collection(schoolConnection().model(name).collection.name);
const testMode = () => process.env.SCHOOL_DATA_MODE === 'test';
class Conflict extends Error {}
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Conflict(message);
}
const days30 = 30 * 86400000;

router.use(authenticate, requirePermission('users:manage'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const roles = await Role.find({ _id: { $in: req.user!.roleIds } })
      .select('name')
      .lean();
    const root = roles.some((r) => r.name === 'super_admin');
    if (req.user!.officeMode || (!root && !roles.some((r) => r.name === 'admin'))) {
      res.status(403).json({ error: 'Use your administrator workspace.' });
      return;
    }
    res.locals.root = root;
    res.set('Cache-Control', 'no-store');
    next();
  } catch (e) {
    next(e);
  }
});

router.post('/finance-reset', financeReset);
async function directory(actor: string, root: boolean, session?: ClientSession, ids?: string[]) {
  const query = ids ? { _id: { $in: ids.map(oid) } } : {};
  const users = await collection('User')
    .find(query, { session, projection: { firstName: 1, lastName: 1, roleIds: 1, status: 1 } })
    .sort({ _id: 1 })
    .toArray();
  const roles = await collection('Role').find({}, { session }).toArray();
  const filter = ids ? { userId: { $in: ids.map(oid) } } : {};
  const students = await collection('Student')
    .find(filter, { session, projection: { userId: 1, admissionNumber: 1 } })
    .toArray();
  const staff = await collection('Staff')
    .find(filter, { session, projection: { userId: 1, employeeNumber: 1 } })
    .toArray();
  const byUser = (rows: Row[]) => new Map(rows.map((r) => [String(r.userId), r]));
  const pupils = byUser(students),
    employees = byUser(staff);
  return users.flatMap((u) => {
    const key = String(u._id),
      student = pupils.get(key),
      employee = employees.get(key);
    const role = roles.find((r) => r._id.equals(u.roleIds[0]))?.name;
    if (
      !student &&
      !employee &&
      ![
        'parent',
        'student',
        'teacher',
        'school_nurse',
        'secretary',
        'bursar',
        'registrar',
        'head_teacher',
      ].includes(role)
    )
      return [];
    const kind = student || role === 'student' ? 'Student' : role === 'parent' ? 'Guardian' : 'Staff';
    const safe =
      kind === 'Student'
        ? role === 'student'
        : kind === 'Staff'
          ? ['teacher', 'school_nurse', 'secretary', 'bursar', 'registrar', 'head_teacher'].includes(role)
          : role === 'parent';
    const locked =
      key === actor ||
      !safe ||
      u.roleIds.length !== 1 ||
      !!(employee && kind !== 'Staff') ||
      (!root && role !== 'student' && role !== 'teacher');
    return [
      {
        id: key,
        kind,
        name: u.firstName + ' ' + u.lastName,
        code: student?.admissionNumber ?? employee?.employeeNumber ?? kind + ' account',
        status: u.status,
        locked,
      },
    ];
  });
}

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const batches = await bin()
      .find(res.locals.root ? {} : { rootOnly: false }, { projection: { snapshot: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    res.json({
      people: await directory(req.user!.id, res.locals.root),
      root: res.locals.root,
      test: testMode(),
      financeTest: res.locals.root && resetEnabled(),
      batches,
    });
  } catch (e) {
    next(e);
  }
});

async function plan(i: Input, actor: string, root: boolean, s: ClientSession) {
  const ids = i.users.map(oid);
  const people = await directory(actor, root, s, i.users);
  check(
    people.length === ids.length && !people.some((p) => p.locked),
    'Selection includes a protected, shared or unavailable account.',
  );
  const all = (key: Input['groups'][number]) => i.groups.includes(key);
  const rows: Snapshot = {};
  let bytes = 0;
  async function take(name: string, filter: mongoose.mongo.Filter<Row>) {
    const docs: Row[] = [];
    for await (const doc of collection(name).find(filter, { session: s }).sort({ _id: 1 })) {
      bytes += mongoose.mongo.BSON.calculateObjectSize(doc);
      check(bytes < 11000000, 'This batch is too large. Select fewer people or categories.');
      docs.push(doc);
    }
    if (docs.length) rows[name] = docs;
    return docs.map((r) => r._id);
  }
  const userId = { $in: ids };
  await take('User', { _id: userId });
  const studentId = { $in: await take('Student', { userId }) };
  const staffId = { $in: await take('Staff', { userId }) };
  const personal = { studentId };
  await take('StudentGuardian', all('guardians') ? {} : { $or: [personal, { guardianId: userId }] });
  await take('Notification', { recipientId: userId });
  await take('NotificationDelivery', all('attendance') ? {} : { $or: [personal, { recipientId: userId }] });
  await take('AttendanceRecord', all('attendance') ? {} : personal);
  for (const name of [
    'StudentEnrollment',
    'StudentConductRecord',
    'StudentHealthRecord',
    'ResultGateException',
  ])
    await take(name, personal);
  for (const name of ['Grade', 'ReportCard']) await take(name, all('results') ? {} : personal);
  for (const name of ['AssignmentSubmission', 'CbtAttempt'])
    await take(name, all('coursework') ? {} : personal);
  if (all('coursework')) for (const name of ['Assignment', 'CbtQuestion', 'CbtExam']) await take(name, {});
  if (all('results')) await take('Assessment', {});
  await take('StaffClockRecord', all('clocks') ? {} : { $or: [{ staffId }, { userId }] });
  await take('TeachingAssignment', { staffId });
  // Classes stay in place. Only the departing teacher reference is detached.
  await take('Class', { classTeacherId: staffId });
  if (all('support')) await take('SupportTicket', {});
  if (all('maintenance')) await take('MaintenanceRequest', {});
  const invoices = await take('Invoice', all('billing') ? {} : personal);
  await take('Payment', all('billing') ? {} : { $or: [personal, { invoiceId: { $in: invoices } }] });
  const issues: string[] = [];
  if (rows.Invoice || rows.Payment) {
    if (!root || i.action !== 'reset') issues.push('Linked billing records require Super Admin test reset.');
    if (
      rows.Invoice?.some(
        (r) => r.amountPaid !== 0 || r.balance !== r.amount || !['unpaid', 'overdue'].includes(r.status),
      ) ||
      rows.Payment?.some((r) => r.status !== 'failed')
    )
      issues.push(
        'Payments or adjusted balances require finance review. Only unpaid bills and failed attempts can be reset.',
      );
  }
  if (!all('coursework') && (await collection('Assignment').findOne({ teacherId: userId }, { session: s })))
    issues.push('Reassign coursework first or include test coursework.');
  if (
    !all('support') &&
    (await collection('SupportTicket').findOne(
      { $or: [{ assignedTo: userId }, { submitterId: userId }] },
      { session: s },
    ))
  )
    issues.push('Resolve linked support records or include test support.');
  if (
    !all('maintenance') &&
    (await collection('MaintenanceRequest').findOne(
      { $or: [{ assignedTo: userId }, { requestedBy: userId }] },
      { session: s },
    ))
  )
    issues.push('Reassign maintenance or include test maintenance.');
  if (
    (await collection('StudentGuardian').findOne(
      { guardianId: userId, studentId: { $nin: studentId.$in } },
      { session: s },
    )) &&
    !all('guardians')
  )
    issues.push('A guardian is linked to other students. Keep that account or include the linked students.');
  check(Object.keys(rows).length, 'No matching records.');
  return { rows, issues, people };
}

// Never recreate a child with a missing owner, class or assessment. References
// contained in this same batch become available atomically on commit.
async function validateRestore(rows: Snapshot, s: ClientSession) {
  const links: Record<string, string> = {
    studentId: 'Student',
    userId: 'User',
    guardianId: 'User',
    recipientId: 'User',
    classId: 'Class',
    staffId: 'Staff',
    assignmentId: 'Assignment',
    examId: 'CbtExam',
    assessmentId: 'Assessment',
    invoiceId: 'Invoice',
    feeStructureId: 'FeeStructure',
    schoolYearId: 'SchoolYear',
    termId: 'Term',
    subjectId: 'Subject',
    teacherId: 'User',
    roleIds: 'Role',
  };
  const needed = new Map<string, Set<string>>();
  for (const [name, list] of Object.entries(rows)) {
    if (name === 'Class') continue;
    for (const row of list)
      for (const [key, model] of Object.entries(links)) {
        if (!row[key]) continue;
        const ids = needed.get(model) ?? new Set<string>();
        for (const value of [row[key]].flat()) ids.add(String(value));
        needed.set(model, ids);
      }
  }
  for (const [model, ids] of needed) {
    if (model !== 'Class') for (const row of rows[model] ?? []) ids.delete(String(row._id));
    if (!ids.size) continue;
    const found = await collection(model).countDocuments(
      { _id: { $in: Array.from(ids, oid) } },
      { session: s },
    );
    check(found === ids.size, 'Missing linked ' + model + ' records. Restore their batch first.');
  }
}
router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const i = input.parse(req.body),
      actor = req.user!.id,
      root = Boolean(res.locals.root);
    const recovery = i.action === 'restore' || i.action === 'purge';
    check(root || ['archive', 'restore'].includes(i.action), 'Super Admin access required.');
    check(i.action !== 'reset' || testMode(), 'Test reset is disabled for this deployment.');
    check(!i.groups.length || i.action === 'reset', 'Categories are reserved for test reset.');
    check(
      recovery ? !!i.batch && !i.users.length : !i.batch && !!(i.users.length || i.groups.length),
      'Choose records or a recovery batch.',
    );
    const result = await schoolConnection().transaction(
      async (s) => {
        const batch = i.batch ? await bin().findOne({ _id: oid(i.batch) }, { session: s }) : null;
        if (recovery) {
          check(batch && (!batch.rootOnly || root), 'Batch unavailable.');
          check(
            i.action !== 'purge' || (batch.purgeAfter && batch.purgeAfter <= new Date()),
            'Recovery period is still active or this is an indefinite archive.',
          );
        }
        const { rows, issues, people } = batch
          ? { rows: batch.snapshot as Snapshot, issues: [] as string[], people: batch.people }
          : await plan(i, actor, root, s);
        if (i.action === 'restore') await validateRestore(rows, s);
        const counts = Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, list.length]));
        const review = createHmac('sha256', env.JWT_SECRET)
          .update(JSON.stringify([actor, i.action, i.batch, i.groups, rows]))
          .digest('hex');
        const phrase = i.action.toUpperCase() + ' ' + review.slice(0, 6).toUpperCase();
        if (!i.review) return { counts, people, issues, review, phrase };
        check(
          i.review === review && i.confirmation === phrase,
          'Records changed or confirmation did not match. Preview again.',
        );
        check(!issues.length, issues.join(' '));
        const now = new Date();
        let batchId = batch?._id;
        if (batch) {
          if (i.action === 'restore') {
            for (const [name, list] of Object.entries(rows)) {
              if (name === 'Class') {
                for (const r of list)
                  check(
                    (
                      await collection(name).updateOne(
                        { _id: r._id, classTeacherId: null },
                        { $set: { classTeacherId: r.classTeacherId } },
                        { session: s },
                      )
                    ).matchedCount,
                    'A class has been removed or reassigned.',
                  );
              } else {
                if (name === 'User') for (const r of list) r.authVersion = (r.authVersion ?? 0) + 1;
                await collection(name).insertMany(list, { session: s });
              }
            }
          }
          check((await bin().deleteOne({ _id: batch._id }, { session: s })).deletedCount, 'Batch changed.');
        } else {
          const saved = await bin().insertOne(
            {
              snapshot: rows,
              counts,
              people,
              action: i.action,
              rootOnly: root,
              createdAt: now,
              purgeAfter: i.action === 'archive' ? null : new Date(+now + days30),
            },
            { session: s },
          );
          batchId = saved.insertedId;
          for (const [name, list] of Object.entries(rows)) {
            const filter = { _id: { $in: list.map((r) => r._id) } };
            if (name === 'Class')
              await collection(name).updateMany(filter, { $unset: { classTeacherId: '' } }, { session: s });
            else
              check(
                (await collection(name).deleteMany(filter, { session: s })).deletedCount === list.length,
                'Records changed.',
              );
          }
        }
        await collection('AuditLog').insertOne(
          {
            actorId: oid(actor),
            action: 'records.' + i.action,
            entityType: 'RecoveryBatch',
            entityId: String(batchId),
            after: { counts, groups: i.groups, userIds: people.map((p: { id: string }) => p.id) },
            createdAt: now,
            updatedAt: now,
          },
          { session: s },
        );
        return { done: true };
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
    res.json(result);
  } catch (e) {
    if (e instanceof Conflict) {
      res.status(409).json({ error: e.message });
      return;
    }
    if (e instanceof mongoose.mongo.MongoServerError && [11000, 20].includes(e.code as number)) {
      res.status(409).json({
        error:
          e.code === 20
            ? 'A MongoDB replica set is required.'
            : 'An identifier is already in use. No changes saved.',
      });
      return;
    }
    next(e);
  }
});
export default router;
