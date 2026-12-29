import { Schema } from 'mongoose';
import { model } from '../config/school.js';
import { mutedRecipients, Preferences } from './alert-preferences.js';
import { Notification } from '../models/Notification.js';
import { Role } from '../models/Role.js';
import { Staff } from '../models/Staff.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { User } from '../models/User.js';

type Alert = {
  key: string;
  type: string;
  title: string;
  message: string;
  studentId?: string;
  classes?: string[];
  teachers?: string[];
};

// Only run after the source write succeeds. An inbox failure must not make a
// successful payment look unsuccessful or prompt the user to submit it again.
export async function afterSave(task: () => Promise<void>) {
  try {
    await task();
  } catch (error) {
    console.error(
      'In-app school alert failed',
      error instanceof Error ? error.name : 'Unknown error',
    );
  }
}

const schema = new Schema(
  {
    type: { type: String, required: true },
    payload: Schema.Types.Mixed,
    audience: { type: [String], default: undefined },
    status: { type: String, default: 'sending' },
    count: Number,
    attempts: { type: Number, default: 1 },
    retriedBy: String,
  },
  { timestamps: true },
);
schema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 86400 });
export const Delivery = model('AlertDelivery', schema);

async function deliver(alert: Alert) {
  // Logging outages should never suppress an otherwise deliverable alert.
  const job = await Delivery.create({ type: alert.type, payload: alert }).catch(
    () => null,
  );
  if (!job) {
    await send(alert);
    return;
  }
  await attempt(job);
}

async function attempt(job: InstanceType<typeof Delivery>) {
  try {
    const count = await send(job.payload, job);
    job.status = count ? 'delivered' : 'skipped';
    job.count = count;
    job.payload = undefined;
    job.audience = undefined;
  } catch {
    job.status = 'failed';
  }
  await job.save();
  return job.status;
}

export async function retryDelivery(
  id: string,
  userId: string,
  attempts: number,
) {
  const job = await Delivery.findOneAndUpdate(
    {
      _id: id,
      attempts,
      status: 'failed',
      createdAt: { $gte: new Date(Date.now() - 86400000) },
    },
    { $set: { status: 'sending', retriedBy: userId }, $inc: { attempts: 1 } },
    { new: true },
  );
  return job && attempt(job);
}

async function send(alert: Alert, job?: InstanceType<typeof Delivery>) {
  const category = alert.type.split('.')[0];
  if (await Preferences.exists({ _id: 'school', muted: category })) return 0;
  const pupils = await Student.find({
    enrollmentStatus: 'active',
    ...(alert.studentId
      ? { _id: alert.studentId }
      : { classId: { $in: alert.classes ?? [] } }),
  })
    .select('userId')
    .lean();
  const [guardians, staff, roles] = await Promise.all([
    StudentGuardian.find({
      studentId: { $in: pupils.map((p) => p._id) },
    }).distinct('guardianId'),
    Staff.find({
      _id: { $in: alert.teachers ?? [] },
      employmentStatus: 'active',
    }).distinct('userId'),
    Role.find({ name: { $in: ['student', 'parent', 'teacher'] } })
      .select('name')
      .lean(),
  ]);
  const groups = {
    student: pupils.map((p) => p.userId),
    parent: guardians,
    teacher: staff,
  };
  const match = roles.map((role) => ({
    roleIds: role._id,
    _id: { $in: groups[role.name as keyof typeof groups] },
  }));
  if (!match.length) return 0;
  const eligible = await User.find({ status: 'active', $or: match }).distinct(
    '_id',
  );
  const muted = await mutedRecipients(category, eligible.map(String));
  const original = job?.audience && new Set(job.audience);
  const recipients = eligible.filter(
    (id) => !muted.has(String(id)) && (!original || original.has(String(id))),
  );
  if (job && !original) job.audience = recipients.map(String);
  if (!recipients.length) return 0;
  const now = new Date();
  await Notification.bulkWrite(
    recipients.map((recipientId) => {
      const dedupeKey = [
        'auto',
        alert.type,
        alert.key,
        String(recipientId),
      ].join(':');
      return {
        updateOne: {
          filter: { dedupeKey },
          update: {
            $setOnInsert: {
              dedupeKey,
              recipientId,
              type: alert.type,
              title: alert.title,
              message: alert.message,
              deliveredAt: now,
            },
          },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );
  return recipients.length;
}

export function paymentAlert(payment: {
  _id: unknown;
  studentId: unknown;
  status: string;
  approvalStatus?: string;
}) {
  if (
    payment.status !== 'successful' ||
    ['pending', 'rejected'].includes(payment.approvalStatus ?? '')
  )
    return;
  return afterSave(() =>
    deliver({
      type: 'payment.confirmed',
      key: String(payment._id),
      studentId: String(payment.studentId),
      title: 'School fee payment confirmed',
      message:
        'A payment has been applied to a school invoice. Check Fees for the updated balance.',
    }),
  );
}
export function resultAlert(card: {
  _id: unknown;
  studentId: unknown;
  term: string;
}) {
  return afterSave(() =>
    deliver({
      type: 'results.published',
      key: String(card._id),
      studentId: String(card.studentId),
      title: 'Report card published',
      message:
        'The ' +
        card.term +
        ' report card has been published. Access through the student portal is subject to school clearance.',
    }),
  );
}
export function assignmentAlert(a: {
  _id: unknown;
  classId: unknown;
  status: string;
  title: string;
  dueAt: Date;
}) {
  if (a.status !== 'published') return;
  return afterSave(() =>
    deliver({
      type: 'assignment.published',
      key: String(a._id),
      classes: [String(a.classId)],
      title: 'New assignment',
      message:
        a.title +
        ' — due ' +
        a.dueAt.toLocaleString('en-GB', {
          timeZone: 'Africa/Lagos',
          dateStyle: 'medium',
          timeStyle: 'short',
        }) +
        ' WAT. See Assignments in the student portal.',
    }),
  );
}

type Lesson = {
  classId: string;
  staffId?: string | null;
  assignmentId: string;
  day?: number | null;
  start?: string | null;
  end?: string | null;
  className?: string | null;
  subject?: string | null;
  teacher?: string | null;
};
export function timetableAlert(
  key: string,
  term: string,
  previous: Lesson[],
  current: Lesson[],
) {
  const signature = (s: Lesson) =>
    JSON.stringify([
      s.classId,
      s.staffId,
      s.assignmentId,
      s.day,
      s.start,
      s.end,
      s.className,
      s.subject,
      s.teacher,
    ]);
  const old = new Set(previous.map(signature)),
    updated = new Set(current.map(signature));
  const changed = [
    ...previous.filter((l) => !updated.has(signature(l))),
    ...current.filter((l) => !old.has(signature(l))),
  ];
  if (!changed.length) return;
  const action = !current.length
    ? 'withdrawn'
    : previous.length
      ? 'updated'
      : 'published';
  return afterSave(() =>
    deliver({
      key,
      type: 'timetable.' + action,
      title: 'Weekly timetable ' + action,
      message:
        'The ' +
        term +
        ' timetable has been ' +
        action +
        '. ' +
        (current.length
          ? 'Check Weekly timetable for your latest lessons.'
          : 'Wait for the school to publish a replacement.'),
      classes: [...new Set(changed.map((l) => l.classId))],
      teachers: [
        ...new Set(changed.flatMap((l) => (l.staffId ? [l.staffId] : []))),
      ],
    }),
  );
}
