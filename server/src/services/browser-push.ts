import { currentSchool, schools, withSchool } from '../config/school.js';
import { User } from '../models/User.js';
import { Notice } from '../models/Notice.js';
import { Notification } from '../models/Notification.js';
import { liveFilter, recipientFilter, Receipt } from '../routes/inbox.js';
import { Device, deliver, credentials } from '../routes/push.js';

const scans = new Map<string, number>();
// Re-scan a short overlap for transaction commits. Per-device timestamps
// prevent repeated sends and keep retries independent across devices.
export async function dispatchPush(now = new Date()) {
  const devices = await Device.find({
    expires: { $gt: now },
    $or: [{ lease: null }, { lease: { $lte: now } }],
  }).lean();
  if (!devices.length) return;
  const school = currentSchool().id;
  const checkpoint = scans.get(school) ?? 0;
  // A leased device may have missed an earlier cycle or be retrying.
  const earliest = devices.reduce(
    (min, d) => (d.lease ? Math.min(min, +(d.lastSent ?? d.since)) : min),
    checkpoint,
  );
  const after = new Date(Math.max(+now - 86400000, earliest - 120000));
  const events = new Map<string, number>();
  function record(id: unknown, date: Date) {
    const key = String(id);
    events.set(key, Math.max(events.get(key) ?? 0, +date));
  }
  const direct = await Notification.find({
    createdAt: { $gt: after, $lte: now },
    readAt: null,
  })
    .select('recipientId createdAt')
    .lean();
  for (const n of direct) record(n.recipientId, n.createdAt);
  const notices = await Notice.find({
    $and: [
      liveFilter(now),
      { $or: [{ publishAt: { $gt: after } }, { createdAt: { $gt: after } }] },
    ],
  })
    .select('classTarget classIds audience publishAt createdAt')
    .lean();
  const ids = devices.map((d) => d.recipientId);
  for (const notice of notices) {
    const audience = await recipientFilter(notice);
    const seen = await Receipt.find({ noticeId: notice._id }).distinct(
      'recipientId',
    );
    const matches = await User.find({
      $and: [audience, { _id: { $in: ids, $nin: seen } }],
    }).distinct('_id');
    for (const id of matches)
      record(id, new Date(Math.max(+notice.createdAt, +notice.publishAt)));
  }
  const pending = devices.filter(
    (d) => (events.get(String(d.recipientId)) ?? 0) > +(d.lastSent ?? d.since),
  );
  if (!pending.length) {
    scans.set(school, +now);
    return;
  }
  const active = new Set(
    (
      await User.find({
        _id: { $in: pending.map((d) => d.recipientId) },
        status: 'active',
      }).distinct('_id')
    ).map(String),
  );
  const keys = await credentials();
  async function send() {
    while (pending.length) {
      const d = pending.pop()!;
      const filter = { _id: d._id, recipientId: d.recipientId, since: d.since };
      if (!active.has(String(d.recipientId))) {
        await Device.deleteOne(filter);
        continue;
      }
      const time = new Date(events.get(String(d.recipientId))!);
      const claim = await Device.updateOne(
        {
          ...filter,
          lastSent: d.lastSent ?? null,
          $or: [{ lease: null }, { lease: { $lte: new Date() } }],
        },
        { $set: { lease: new Date(Date.now() + 90000) } },
      );
      if (!claim.modifiedCount) continue;
      try {
        await deliver(d, keys);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await Device.deleteOne(filter);
        else
          await Device.updateOne(filter, {
            $set: { lease: new Date(Date.now() + 300000) },
          });
        continue;
      }
      await Device.updateOne(filter, {
        $set: { lastSent: time },
        $unset: { lease: 1 },
      });
    }
  }
  await Promise.all(Array.from({ length: 6 }, send));
  scans.set(school, +now);
}
export function startPush() {
  async function run() {
    for (const school of schools()) {
      try {
        await withSchool(school.id, () => dispatchPush());
      } catch {
        console.error('Push processing unavailable', school.id);
      }
    }
    setTimeout(run, 60000).unref();
  }
  void run();
}
