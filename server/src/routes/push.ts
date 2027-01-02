import { Router } from 'express';
import { Schema } from 'mongoose';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { z } from 'zod';
import { model } from '../config/school.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const Key = model(
  'BrowserPushKey',
  new Schema({
    _id: String,
    publicKey: { type: String, required: true },
    privateKey: { type: String, required: true, select: false },
  }),
);
const schema = new Schema({
  endpoint: { type: String, required: true, unique: true },
  recipientId: { type: Schema.Types.ObjectId, required: true, index: true },
  auth: { type: String, required: true },
  p256dh: { type: String, required: true },
  since: { type: Date, required: true },
  lastSent: Date,
  lease: Date,
  testAfter: Date,
  expires: { type: Date, expires: 0, required: true },
});
export const Device = model('BrowserPushDevice', schema);
export async function credentials() {
  let pair = await Key.findById('v1').select('+privateKey').lean();
  if (!pair)
    pair = await Key.findOneAndUpdate(
      { _id: 'v1' },
      { $setOnInsert: generateVAPIDKeys() },
      { upsert: true, new: true },
    )
      .select('+privateKey')
      .lean();
  if (!pair) throw Error('Push unavailable');
  return {
    publicKey: pair.publicKey,
    privateKey: pair.privateKey,
    subject: 'https://sms.marthington.com.ng',
  };
}
export const endpoint = z
  .string()
  .max(2048)
  .regex(
    /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[a-zA-Z0-9_:.~%/?=&+-]+$/,
  );
const sub = z.object({
  endpoint,
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^[\w-]{87}$/),
  }),
});
export function deliver(
  device: { endpoint: string; auth: string; p256dh: string },
  vapidDetails: Awaited<ReturnType<typeof credentials>>,
  test = false,
) {
  return sendNotification(
    {
      endpoint: device.endpoint,
      keys: { auth: device.auth, p256dh: device.p256dh },
    },
    JSON.stringify({ test }),
    { TTL: 3600, timeout: 8000, vapidDetails },
  );
}
const router = Router();
router.get('/', async (_req, res, next) => {
  try {
    res.json({ key: (await credentials()).publicKey });
  } catch (e) {
    next(e);
  }
});
router.post('/:action', async (req: AuthenticatedRequest, res, next) => {
  const recipientId = req.user!.id;
  const action = req.params.action;
  const parsed = endpoint.safeParse(req.body?.endpoint);
  if (!parsed.success) {
    res.status(400).json({ error: 'Unsupported browser push service.' });
    return;
  }
  const filter = { endpoint: parsed.data, recipientId };
  try {
    if (action === 'enable') {
      const input = sub.safeParse(req.body);
      if (!input.success) {
        res.status(400).json({ error: 'Invalid subscription.' });
        return;
      }
      const existing = await Device.findOne(filter);
      if (!existing && (await Device.countDocuments({ recipientId })) >= 10) {
        res.status(409).json({ error: 'Device limit reached.' });
        return;
      }
      const now = new Date();
      const values = {
        ...filter,
        ...input.data.keys,
        expires: new Date(Date.now() + 365 * 86400000),
      };
      await Device.updateOne(
        filter,
        { $set: existing ? values : { ...values, since: now, lastSent: now } },
        { upsert: true },
      );
    } else if (action === 'disable') await Device.deleteOne(filter);
    else if (action === 'status') {
      res.json({
        enabled: !!(await Device.exists({
          ...filter,
          expires: { $gt: new Date() },
        })),
      });
      return;
    } else if (action === 'test') {
      const device = await Device.findOneAndUpdate(
        {
          ...filter,
          $or: [{ testAfter: null }, { testAfter: { $lte: new Date() } }],
        },
        { $set: { testAfter: new Date(Date.now() + 30000) } },
        { new: true },
      );
      if (!device) {
        res
          .status(429)
          .json({ error: 'Check your subscription or wait 30 seconds.' });
        return;
      }
      try {
        await deliver(device, await credentials(), true);
      } catch {
        res
          .status(502)
          .json({
            error: 'Test delivery failed. Turn alerts off and on again.',
          });
        return;
      }
    } else {
      res.sendStatus(404);
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});
export default router;
