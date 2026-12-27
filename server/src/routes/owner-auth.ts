import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { schools, withSchool } from '../config/school.js';
import { User } from '../models/User.js';

type Owner = {
  _id: string;
  email: string;
  passwordHash: string;
  recoveryHash: string;
  sessionHash?: string;
  expiresAt?: Date;
};
const accounts = () =>
  mongoose.connection.db!.collection<Owner>('smsPlatformOwner');
const id = 'super-admin';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const secret = () => randomBytes(32).toString('hex');
const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(12)
    .refine((p) => p.trim().length >= 12 && Buffer.byteLength(p) <= 72),
  proof: z.string().max(512).optional(),
});
const configured = () => (process.env.SMS_OWNER_KEY?.trim().length ?? 0) >= 12;
const router = Router();
router.use((_, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get('/access', async (_, res, next) => {
  try {
    const exists = await accounts().findOne(
      { _id: id },
      { projection: { _id: 1 } },
    );
    res.json({
      mode: exists ? 'login' : configured() ? 'setup' : 'unavailable',
    });
  } catch (e) {
    next(e);
  }
});

router.post('/access/:action', async (req, res, next) => {
  try {
    const action = req.params.action;
    if (!['login', 'setup', 'recover'].includes(action)) {
      res.sendStatus(404);
      return;
    }
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error:
            'Enter a valid email and a password of at least 12 characters (up to 72 bytes).',
        });
      return;
    }
    const { email, password, proof = '' } = parsed.data;
    const throttle = mongoose.connection.db!.collection<{
      _id: string;
      until: Date;
      count: number;
    }>('smsOwnerAttempts');
    const now = Date.now();
    const attempt = await throttle.findOneAndUpdate(
      { _id: action },
      [
        {
          $set: {
            count: {
              $cond: [
                { $gt: ['$until', new Date(now)] },
                { $add: ['$count', 1] },
                1,
              ],
            },
            until: {
              $cond: [
                { $gt: ['$until', new Date(now)] },
                '$until',
                new Date(now + 60000),
              ],
            },
          },
        },
      ],
      { upsert: true, returnDocument: 'after' },
    );
    if (!attempt || attempt.count > 10) {
      res
        .status(429)
        .json({ error: 'Too many attempts. Try again in one minute.' });
      return;
    }
    const owner = await accounts().findOne({ _id: id });
    const denied = () =>
      res.status(401).json({ error: 'Check your email and credentials.' });
    if (action === 'setup') {
      if (
        owner ||
        !configured() ||
        !timingSafeEqual(
          Buffer.from(hash(proof)),
          Buffer.from(hash(process.env.SMS_OWNER_KEY!)),
        )
      ) {
        denied();
        return;
      }
      if (proof === password) {
        res
          .status(400)
          .json({
            error: 'Choose a password different from the Render setup value.',
          });
        return;
      }
    } else if (
      !owner ||
      owner.email !== email ||
      !(action === 'login'
        ? await bcrypt.compare(password, owner.passwordHash)
        : timingSafeEqual(
            Buffer.from(hash(proof)),
            Buffer.from(owner.recoveryHash),
          ))
    ) {
      denied();
      return;
    }
    const token = secret();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const session = { sessionHash: hash(token), expiresAt };
    const recoveryCode = action === 'login' ? undefined : secret();
    if (!owner && recoveryCode) {
      await accounts().insertOne({
        _id: id,
        email,
        passwordHash: await bcrypt.hash(password, 12),
        recoveryHash: hash(recoveryCode),
        ...session,
      });
    } else if (owner) {
      const fields = recoveryCode
        ? {
            ...session,
            passwordHash: await bcrypt.hash(password, 12),
            recoveryHash: hash(recoveryCode),
          }
        : session;
      const result = await accounts().updateOne(
        {
          _id: id,
          email,
          passwordHash: owner.passwordHash,
          recoveryHash: owner.recoveryHash,
        },
        { $set: fields },
      );
      if (!result.matchedCount) {
        denied();
        return;
      }
    } else {
      denied();
      return;
    }
    res.json({ token, email, expiresAt, recoveryCode });
  } catch (e) {
    if (e instanceof mongoose.mongo.MongoServerError && e.code === 11000) {
      res.status(409).json({ error: 'Super Admin already exists. Sign in.' });
      return;
    }
    next(e);
  }
});

router.use(async (req, res, next) => {
  const header = req.header('authorization') ?? '';
  try {
    const sessionHash = hash(header.slice(7));
    if (
      !/^Bearer [a-f0-9]{64}$/.test(header) ||
      !(await accounts().findOne(
        { _id: id, sessionHash, expiresAt: { $gt: new Date() } },
        { projection: { _id: 1 } },
      ))
    ) {
      res.status(401).json({ error: 'Sign in as the platform Super Admin.' });
      return;
    }
    res.locals.sessionHash = sessionHash;
    next();
  } catch (e) {
    next(e);
  }
});
router.post('/logout', async (_, res, next) => {
  try {
    await accounts().updateOne(
      { _id: id, sessionHash: res.locals.sessionHash },
      { $unset: { sessionHash: 1, expiresAt: 1 } },
    );
    res.sendStatus(204);
  } catch (e) {
    next(e);
  }
});
router.post('/accounts', async (req, res, next) => {
  try {
    const { code, page } = z
      .object({ code: z.string(), page: z.number().int().min(0).max(100000) })
      .parse(req.body);
    const school = schools().find((s) => s.code === code);
    if (!school) {
      res.status(404).json({ error: 'School unavailable.' });
      return;
    }
    const users = await withSchool(school.id, async () =>
      User.find()
        .select('firstName lastName email status roleIds')
        .sort({ _id: 1 })
        .skip(page * 25)
        .limit(26)
        .populate<{ roleIds: { name: string }[] }>('roleIds', 'name')
        .lean(),
    );
    res.json({
      more: users.length > 25,
      users: users
        .slice(0, 25)
        .map((u) => ({
          name: u.firstName + ' ' + u.lastName,
          email: u.email,
          status: u.status,
          roles: u.roleIds.map((r) =>
            r.name === 'super_admin'
              ? 'School Owner'
              : r.name.replace(/_/g, ' '),
          ),
        })),
    });
  } catch (e) {
    next(e);
  }
});
export default router;
