import push from './push.js';
import { downloadNotice } from '../services/notice-files.js';
import type { ClientSession } from 'mongoose';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { AuditLog } from '../models/AuditLog.js';
import { requirePermission } from '../middleware/auth.js';
import { User } from '../models/User.js';
import alertPreferences from './alert-preferences.js';
import { Router } from 'express';
import { Schema, Types } from 'mongoose';
import { z } from 'zod';
import { model, schoolConnection } from '../config/school.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { Notification } from '../models/Notification.js';
import { Notice } from '../models/Notice.js';
import { Role } from '../models/Role.js';

const schema = new Schema({
  recipientId: { type: Schema.Types.ObjectId, required: true },
  noticeId: { type: Schema.Types.ObjectId, required: true },
  readAt: { type: Date, required: true },
  acknowledgedAt: Date,
});
schema.index({ recipientId: 1, noticeId: 1 }, { unique: true });
schema.index({ noticeId: 1, recipientId: 1 });
export const Receipt = model('NoticeReceipt', schema);
const router = Router();
const staff = [
  'super_admin',
  'admin',
  'teacher',
  'head_teacher',
  'school_nurse',
  'secretary',
  'bursar',
  'registrar',
  'pta_executive',
];
const audienceRoles: Record<string, string[]> = {
  students: ['student'],
  parents: ['parent'],
  alumni: ['alumni'],
  staff,
};
export async function recipientFilter(
  notice: {
    audience: string;
    classIds?: Types.ObjectId[];
    classTarget?: string | null;
  },
  session: ClientSession | null = null,
) {
  if (notice.audience === 'public') return {};
  if (notice.audience !== 'classes') {
    const ids = await Role.find({
      name: { $in: audienceRoles[notice.audience] ?? [] },
    })
      .session(session)
      .distinct('_id');
    return { roleIds: { $in: ids } };
  }
  const pupils = await Student.find({
    classId: { $in: notice.classIds ?? [] },
    enrollmentStatus: 'active',
  })
    .select('userId')
    .session(session)
    .lean();
  const roles = await Role.find({ name: { $in: ['student', 'parent'] } })
    .session(session)
    .lean();
  const matches = [];
  if (['students', 'both'].includes(notice.classTarget ?? ''))
    matches.push({
      roleIds: {
        $in: roles.filter((r) => r.name === 'student').map((r) => r._id),
      },
      _id: { $in: pupils.map((p) => p.userId) },
    });
  if (['parents', 'both'].includes(notice.classTarget ?? ''))
    matches.push({
      roleIds: {
        $in: roles.filter((r) => r.name === 'parent').map((r) => r._id),
      },
      _id: {
        $in: await StudentGuardian.find({
          studentId: { $in: pupils.map((p) => p._id) },
        })
          .session(session)
          .distinct('guardianId'),
      },
    });
  return { $or: matches.length ? matches : [{ _id: { $in: [] } }] };
}
async function scope(req: AuthenticatedRequest) {
  const recipientId = new Types.ObjectId(req.user!.id);
  const names = await Role.find({ _id: { $in: req.user!.roleIds } }).distinct(
    'name',
  );
  const audience = ['public'];
  for (const [group, roles] of Object.entries(audienceRoles)) {
    if (names.some((name) => roles.includes(name))) audience.push(group);
  }
  const now = new Date();
  const groups = [];
  if (names.includes('student')) {
    const ids = await Student.find({
      userId: recipientId,
      enrollmentStatus: 'active',
    }).distinct('classId');
    groups.push({
      audience: 'classes',
      classTarget: { $in: ['students', 'both'] },
      classIds: { $in: ids },
    });
  }
  if (names.includes('parent')) {
    const linked = await StudentGuardian.find({
      guardianId: recipientId,
    }).distinct('studentId');
    const ids = await Student.find({
      _id: { $in: linked },
      enrollmentStatus: 'active',
    }).distinct('classId');
    groups.push({
      audience: 'classes',
      classTarget: { $in: ['parents', 'both'] },
      classIds: { $in: ids },
    });
  }
  const notices = {
    $and: [
      liveFilter(now),
      { $or: [{ audience: { $in: audience } }, ...groups] },
    ],
  };
  return { recipientId, notices, now };
}
router.use((req: AuthenticatedRequest, res, next) => {
  if (req.user!.officeMode) {
    res.status(403).json({ error: 'Leave office preview to open your inbox.' });
    return;
  }
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.use('/push', push);
router.use('/preferences', alertPreferences);
export function liveFilter(now: Date) {
  return {
    status: 'published',
    publishAt: { $lte: now },
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }],
  };
}
router.get(
  '/announcements/:id/files/:index',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { notices } = await scope(req);
      await downloadNotice(
        res,
        notices,
        String(req.params.id),
        String(req.params.index),
      );
    } catch (error) {
      next(error);
    }
  },
);
const id = z.string().regex(/^[0-9a-f]{24}$/);
router.get(
  '/engagement/:id',
  requirePermission('content:manage'),
  async (req, res, next) => {
    try {
      const key = id.safeParse(req.params.id);
      if (!key.success)
        return res.status(400).json({ error: 'Invalid notice ID' });
      const now = new Date();
      const notice = await Notice.findOne({ _id: key.data, ...liveFilter(now) })
        .select(
          'audience classIds classTarget requireAcknowledgement +remindedAt',
        )
        .lean();
      if (!notice)
        return res
          .status(404)
          .json({ error: 'This notice is no longer live.' });

      const recipients = await recipientFilter(notice);
      // Start with accounts so multiple matching roles still count once.
      const [summary] = await User.aggregate<{
        total: number;
        read: number;
        acknowledged: number;
      }>([
        {
          $match: {
            status: 'active',
            ...recipients,
          },
        },
        {
          $lookup: {
            from: Receipt.collection.name,
            let: { account: '$_id' },
            pipeline: [
              {
                $match: {
                  noticeId: notice._id,
                  $expr: { $eq: ['$recipientId', '$$account'] },
                },
              },
              { $project: { _id: 1, acknowledgedAt: 1 } },
              { $limit: 1 },
            ],
            as: 'receipt',
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            read: { $sum: { $size: '$receipt' } },
            acknowledged: { $sum: { $size: '$receipt.acknowledgedAt' } },
          },
        },
      ]);
      const { total, read } = summary ?? { total: 0, read: 0 };
      res.json({
        total,
        read,
        unread: total - read,
        ...(notice.requireAcknowledgement && {
          acknowledged: summary?.acknowledged ?? 0,
          pending: total - (summary?.acknowledged ?? 0),
        }),
        remindedAt: notice.remindedAt,
      });
    } catch (error) {
      next(error);
    }
  },
);
router.post(
  '/engagement/:id/remind',
  requirePermission('content:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const key = id.safeParse(req.params.id);
      const input = z
        .object({ maximum: z.number().int().positive() })
        .strict()
        .safeParse(req.body);
      if (!key.success || !input.success)
        return res
          .status(400)
          .json({ error: 'Confirm the unread count first.' });
      const result = await schoolConnection().transaction(async (session) => {
        const now = new Date();
        const notice = await Notice.findOne({
          _id: key.data,
          ...liveFilter(now),
        })
          .select('title audience classIds classTarget +remindedAt')
          .session(session);
        if (!notice)
          return { status: 404, error: 'This announcement is no longer live.' };
        if (notice.remindedAt)
          return { status: 409, error: 'A reminder has already been sent.' };
        const recipients = await recipientFilter(notice, session);
        const read = await Receipt.find({ noticeId: notice._id })
          .session(session)
          .distinct('recipientId');
        const accounts = await User.find({
          status: 'active',
          _id: { $nin: read },
          ...recipients,
        })
          .session(session)
          .distinct('_id');
        if (accounts.length > input.data.maximum)
          return {
            status: 409,
            error: 'The audience grew. Refresh counts and confirm again.',
          };
        if (!accounts.length) return { sent: 0 };
        // The notice write serializes competing sends. All inbox writes commit together.
        await Notice.updateOne(
          { _id: notice._id },
          { $set: { remindedAt: now } },
          { session },
        );
        await Notification.insertMany(
          accounts.map((recipientId) => ({
            recipientId,
            type: 'notice.reminder',
            title: 'Announcement reminder',
            message: 'Please check “' + notice.title + '” in Announcements.',
            data: { noticeId: notice._id },
            deliveredAt: now,
            dedupeKey: 'notice:' + notice.id + ':' + recipientId,
          })),
          { session },
        );
        await AuditLog.create(
          [
            {
              actorId: req.user!.id,
              action: 'notice.reminded',
              entityType: 'Notice',
              entityId: notice.id,
              after: { sent: accounts.length },
            },
          ],
          { session },
        );
        return { sent: accounts.length };
      });
      if (result.error)
        return res.status(result.status!).json({ error: result.error });
      res.json(result);
    } catch (error) {
      next(error);
    }
  },
);
router.post(
  '/announcements/:id/acknowledge',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const key = id.safeParse(req.params.id);
      if (!key.success || req.body?.confirm !== true)
        return res
          .status(400)
          .json({ error: 'Confirm receipt of this announcement.' });
      const { recipientId, notices, now } = await scope(req);
      const notice = await Notice.exists({
        ...notices,
        _id: key.data,
        requireAcknowledgement: true,
      });
      if (!notice)
        return res.status(404).json({
          error: 'This announcement is unavailable for acknowledgement.',
        });
      const receipt = await Receipt.findOneAndUpdate(
        { recipientId, noticeId: notice._id },
        { $setOnInsert: { readAt: now }, $min: { acknowledgedAt: now } },
        { upsert: true, new: true },
      );
      res.json({ acknowledgedAt: receipt.acknowledgedAt });
    } catch (error) {
      next(error);
    }
  },
);
const reportPermissions = [
  requirePermission('content:manage'),
  requirePermission('users:read'),
];
const followupKey = (notice: string, user: string) =>
  'ack:' + notice + ':' + user;

router.get(
  '/engagement/:id/confirmations',
  ...reportPermissions,
  async (req, res, next) => {
    try {
      const key = id.safeParse(req.params.id);
      if (!key.success)
        return res.status(400).json({ error: 'Invalid notice ID' });
      const notice = await Notice.findOne({
        _id: key.data,
        ...liveFilter(new Date()),
        requireAcknowledgement: true,
      })
        .select('audience classIds classTarget')
        .lean();
      if (!notice)
        return res
          .status(404)
          .json({ error: 'No live acknowledgement request found.' });
      const eligible = await recipientFilter(notice);
      const users = await User.find({ status: 'active', ...eligible })
        .select('firstName lastName middleName')
        .sort({ lastName: 1, firstName: 1, _id: 1 })
        .lean();
      const [receipts, sent] = await Promise.all([
        Receipt.find({
          noticeId: notice._id,
          acknowledgedAt: { $type: 'date' },
        })
          .select('recipientId acknowledgedAt')
          .lean(),
        Notification.find({
          dedupeKey: {
            $in: users.map((u) => followupKey(key.data, String(u._id))),
          },
        })
          .select('recipientId deliveredAt')
          .lean(),
      ]);
      const confirmed = new Map(
        receipts.map((r) => [String(r.recipientId), r.acknowledgedAt]),
      );
      const reminders = new Map(
        sent.map((r) => [String(r.recipientId), r.deliveredAt]),
      );
      res.json({
        rows: users.map((u) => {
          const account = String(u._id);
          return {
            id: account,
            name:
              [u.firstName, u.middleName, u.lastName]
                .filter(Boolean)
                .join(' ') || 'Unnamed account',
            acknowledgedAt: confirmed.get(account),
            remindedAt: reminders.get(account),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/engagement/:id/confirmations/remind',
  ...reportPermissions,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const key = id.safeParse(req.params.id);
      const input = z
        .object({ recipients: z.array(id).min(1).max(100) })
        .strict()
        .safeParse(req.body);
      if (!key.success || !input.success)
        return res
          .status(400)
          .json({ error: 'Choose 1 to 100 pending recipients.' });
      const result = await schoolConnection().transaction(async (session) => {
        const now = new Date();
        const notice = await Notice.findOne({
          _id: key.data,
          ...liveFilter(now),
          requireAcknowledgement: true,
        })
          .select('title audience classIds classTarget')
          .session(session);
        if (!notice) return null;
        const eligible = await recipientFilter(notice, session);
        const selected = input.data.recipients;
        const confirmed = await Receipt.find({
          noticeId: notice._id,
          recipientId: { $in: selected },
          acknowledgedAt: { $type: 'date' },
        })
          .session(session)
          .distinct('recipientId');
        const accounts = await User.find({
          status: 'active',
          ...eligible,
          _id: { $in: selected, $nin: confirmed },
        })
          .session(session)
          .distinct('_id');
        if (!accounts.length) return { sent: 0 };
        const result = await Notification.bulkWrite(
          accounts.map((recipientId) => {
            const dedupeKey = followupKey(key.data, String(recipientId));
            return {
              updateOne: {
                filter: { dedupeKey },
                upsert: true,
                update: {
                  $setOnInsert: {
                    dedupeKey,
                    recipientId,
                    type: 'notice.confirmation',
                    title: 'Please confirm receipt',
                    message:
                      'Open Awaiting confirmation in Notifications to confirm receipt of “' +
                      notice.title +
                      '”.',
                    data: { noticeId: notice._id },
                    deliveredAt: now,
                  },
                },
              },
            };
          }),
          { session },
        );
        const sent = result.upsertedCount;
        if (sent)
          await AuditLog.create(
            [
              {
                actorId: req.user!.id,
                action: 'notice.confirmation_reminded',
                entityType: 'Notice',
                entityId: notice.id,
                after: { sent },
              },
            ],
            { session },
          );
        return { sent };
      });
      if (!result)
        return res
          .status(404)
          .json({ error: 'No live acknowledgement request found.' });
      res.json(result);
    } catch (error) {
      next(error);
    }
  },
);
router.get(
  '/communications',
  requirePermission('content:manage'),
  async (_req, res, next) => {
    try {
      const asOf = new Date();
      const notices = await Notice.find(liveFilter(asOf))
        .select(
          'title audience classIds classNames classTarget publishAt requireAcknowledgement urgent pinned',
        )
        .sort({ publishAt: -1, _id: -1 })
        .lean();
      // Resolve each shared audience only once, including class combinations.
      const groups = new Map<string, typeof notices>();
      for (const n of notices) {
        const key = JSON.stringify([
          n.audience,
          n.classTarget,
          (n.classIds ?? []).map(String).sort(),
        ]);
        const group = groups.get(key);
        if (group) group.push(n);
        else groups.set(key, [n]);
      }
      const counts = new Map<
        string,
        { total: number; read: number; acknowledged: number }
      >();
      for (const group of groups.values()) {
        const eligible = await recipientFilter(group[0]);
        const accounts = await User.find({
          status: 'active',
          ...eligible,
        }).distinct('_id');
        const receipts = await Receipt.aggregate<{
          _id: Types.ObjectId;
          read: number;
          acknowledged: number;
        }>([
          {
            $match: {
              noticeId: { $in: group.map((n) => n._id) },
              recipientId: { $in: accounts },
            },
          },
          {
            $group: {
              _id: '$noticeId',
              read: { $sum: 1 },
              acknowledged: {
                $sum: {
                  $cond: [
                    { $eq: [{ $type: '$acknowledgedAt' }, 'date'] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ]);
        for (const n of group)
          counts.set(String(n._id), {
            total: accounts.length,
            read: 0,
            acknowledged: 0,
          });
        for (const r of receipts)
          counts.set(String(r._id), {
            total: accounts.length,
            read: r.read,
            acknowledged: r.acknowledged,
          });
      }
      res.json({
        asOf,
        rows: notices.map((n) => {
          const { total, read, acknowledged } = counts.get(String(n._id))!;
          return {
            ...n,
            total,
            read,
            unread: total - read,
            ...(n.requireAcknowledgement && {
              acknowledged,
              pending: total - acknowledged,
            }),
          };
        }),
      });
    } catch (error) {
      next(error);
    }
  },
);
const query = z.object({
  tab: z
    .enum(['all', 'unread', 'personal', 'announcements', 'pending', 'count'])
    .default('all'),
  before: z.string().datetime().optional(),
  key: id.optional(),
  pinned: z.literal('1').optional(),
});
router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = query.safeParse(req.query);
    if (!parsed.success || !!parsed.data.before !== !!parsed.data.key) {
      res.status(400).json({ error: 'Invalid inbox filter' });
      return;
    }
    const { tab, before, key } = parsed.data;
    const { recipientId, notices } = await scope(req);
    const seen = await Receipt.find({ recipientId }).distinct('noticeId');
    const unreadNotices = { ...notices, _id: { $nin: seen } };
    const unreadPersonal = { recipientId, readAt: null };
    const [direct, shared] = await Promise.all([
      Notification.countDocuments(unreadPersonal),
      Notice.countDocuments(unreadNotices),
    ]);
    const unread = direct + shared;
    if (tab === 'count') {
      res.json({ unread });
      return;
    }
    const confirmed = await Receipt.find({
      recipientId,
      acknowledgedAt: { $type: 'date' },
    })
      .select('noticeId acknowledgedAt')
      .lean();
    const timestamps = new Map(
      confirmed.map((r) => [String(r.noticeId), r.acknowledgedAt]),
    );
    const pending = {
      ...notices,
      requireAcknowledgement: true,
      _id: { $nin: confirmed.map((r) => r.noticeId) },
    };
    const limit = 20;
    const cursor = (field: string) =>
      before
        ? {
            $or: [
              { [field]: { $lt: new Date(before) } },
              {
                [field]: new Date(before),
                _id: { $lt: new Types.ObjectId(key) },
              },
            ],
          }
        : {};
    // Once the cursor leaves pinned notices, only page through the chronological feed.
    const afterPin = !!before && parsed.data.pinned === '1';
    const postsFor = (pinned: boolean) => {
      if (tab === 'personal' || (pinned && before && !afterPin)) return [];
      return Notice.find({
        $and: [
          tab === 'pending'
            ? pending
            : tab === 'unread'
              ? unreadNotices
              : notices,
          { pinned: pinned ? true : { $ne: true } },
          pinned === afterPin ? cursor('publishAt') : {},
        ],
      })
        .select(
          'title body category audience publishAt files pinned urgent requireAcknowledgement',
        )
        .sort({ publishAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean();
    };
    const [messages, pins, regular] = await Promise.all([
      tab === 'announcements' || tab === 'pending'
        ? []
        : Notification.find({
            ...(tab === 'unread' ? unreadPersonal : { recipientId }),
            ...(afterPin ? {} : cursor('createdAt')),
          })
            .select('title message type createdAt readAt')
            .sort({ createdAt: -1, _id: -1 })
            .limit(limit + 1)
            .lean(),
      postsFor(true),
      postsFor(false),
    ]);
    const posts = [...pins, ...regular];
    const read = new Set(seen.map(String));
    const items = [
      ...messages.map((m) => ({
        id: String(m._id),
        source: 'personal',
        pinned: false,
        title: m.title,
        message: m.message,
        category: m.type,
        date: m.createdAt,
        read: !!m.readAt,
      })),
      ...posts.map((n) => ({
        id: String(n._id),
        source: 'announcements',
        title: n.title,
        message: n.body,
        category: n.category,
        audience: n.audience,
        files: n.files,
        pinned: !!n.pinned,
        urgent: !!n.urgent,
        requireAcknowledgement: !!n.requireAcknowledgement,
        acknowledgedAt: timestamps.get(String(n._id)),
        date: n.publishAt,
        read: read.has(String(n._id)),
      })),
    ].sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        b.date.getTime() - a.date.getTime() ||
        b.id.localeCompare(a.id),
    );
    res.json({
      unread,
      items: items.slice(0, limit),
      more: items.length > limit,
    });
  } catch (e) {
    next(e);
  }
});
const change = z.discriminatedUnion('source', [
  z.object({ source: z.literal('all') }),
  z.object({ source: z.literal('personal'), id }),
  z.object({ source: z.literal('announcements'), id }),
]);
router.patch('/read', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = change.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: 'Choose an inbox item.' });
      return;
    }
    const item = input.data;
    const { recipientId, notices, now } = await scope(req);
    const found = await schoolConnection().transaction(async (session) => {
      if (item.source === 'personal') {
        const result = await Notification.updateOne(
          { _id: item.id, recipientId },
          { $set: { readAt: now } },
          { session },
        );
        return !!result.matchedCount;
      }
      const ids = await Notice.find({
        ...notices,
        ...(item.source === 'announcements' ? { _id: item.id } : {}),
      })
        .session(session)
        .distinct('_id');
      if (item.source === 'announcements' && !ids.length) return false;
      if (ids.length)
        await Receipt.bulkWrite(
          ids.map((noticeId) => ({
            updateOne: {
              filter: { recipientId, noticeId },
              update: { $setOnInsert: { recipientId, noticeId, readAt: now } },
              upsert: true,
            },
          })),
          { session },
        );
      if (item.source === 'all')
        await Notification.updateMany(
          { recipientId, readAt: null, createdAt: { $lte: now } },
          { $set: { readAt: now } },
          { session },
        );
      return true;
    });
    if (!found) {
      res.status(404).json({ error: 'This message is no longer available.' });
      return;
    }
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});
export default router;
