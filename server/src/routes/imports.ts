import { Router, type Response } from 'express';
import mongoose, { Schema } from 'mongoose';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHmac,
} from 'node:crypto';
import { z } from 'zod';
import {
  model,
  schoolConnection,
  currentSchool,
  schools,
  withSchool,
} from '../config/school.js';
import { env } from '../config/env.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { Role } from '../models/Role.js';
import { createRosterStudent, updateRosterStudent } from './academics.js';
import { createRosterStaff, createRosterParent } from './admin.js';

// Propagate the row transaction through account, guardian, audit and invoice models.
mongoose.set('transactionAsyncLocalStorage', true);
const jobSchema = new Schema({
  _id: { type: String, required: true },
  owner: { type: String, required: true },
  kind: { type: String, required: true },
  label: String,
  total: { type: Number, required: true },
  status: { type: String, default: 'uploading' },
  done: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  created: { type: Date, default: Date.now },
  expires: { type: Date, expires: 0 },
  lease: Date,
  message: String,
});
jobSchema.index({ status: 1, lease: 1 });
const Job = model('RosterJob', jobSchema);
const rowSchema = new Schema({
  _id: { type: String, required: true },
  job: String,
  pos: Number,
  studentKey: { type: String, unique: true, sparse: true },
  payload: String,
  output: String,
  state: String,
  expires: { type: Date, expires: 0 },
});
rowSchema.index({ job: 1, state: 1, pos: 1 });
rowSchema.index({ job: 1, pos: 1 });
const Row = model('RosterItem', rowSchema);
const key = () =>
  createHmac('sha256', env.JWT_SECRET)
    .update('roster-v1:' + currentSchool().id)
    .digest();
function seal(value: unknown, id: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}
function open(value: string, id: string) {
  const b = Buffer.from(value, 'base64'),
    cipher = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString(),
  );
}
const input = z.object({
  rowNumber: z.number().int().positive(),
  body: z.record(z.unknown()),
  loginCode: z.string().max(100).optional(),
  className: z.string().max(300).optional(),
});
const router = Router();
const concurrency = 6;
router.use((_request, response, next) => {
  response.set('X-Roster-Worker-Width', String(concurrency));
  response.set('Cache-Control', 'no-store');
  next();
});
router.use(authenticate);
const permission = (kind: string) =>
  kind === 'students' ? 'academics:enroll' : 'users:manage';
for (const kind of ['students', 'staff', 'parents']) {
  const routes = Router();
  router.use('/' + kind, requirePermission(permission(kind)), routes);
  routes.use((req: AuthenticatedRequest, res, next) => {
    if (req.user?.officeMode) {
      res.status(403).json({ error: 'Exit office preview to access imports.' });
      return;
    }
    next();
  });
  routes.get('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({
        jobs: await Job.find({
          owner: req.user!.id,
          kind,
          expires: { $gt: new Date() },
        })
          .sort({ created: -1 })
          .limit(50)
          .lean(),
      });
    } catch (e) {
      next(e);
    }
  });
  routes.post('/', async (req: AuthenticatedRequest, res, next) => {
    try {
      const { fingerprint, total, label } = z
        .object({
          fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
          total: z.number().int().min(1).max(25000),
          label: z.string().max(250),
        })
        .parse(req.body);
      const owner = req.user!.id;
      const _id = createHmac('sha256', key())
        .update([owner, kind, total, fingerprint].join(':'))
        .digest('hex');
      const job = await Job.findOneAndUpdate(
        { _id },
        {
          $setOnInsert: {
            owner,
            kind,
            label,
            total,
            expires: new Date(Date.now() + 7 * 86400000),
          },
        },
        { upsert: true, new: true },
      );
      res.json(job);
    } catch (e) {
      next(e);
    }
  });
  routes.post('/:id/:action', async (req: AuthenticatedRequest, res, next) => {
    try {
      const job = await Job.findOne({
        _id: req.params.id,
        kind,
        owner: req.user!.id,
        expires: { $gt: new Date() },
      });
      if (!job) {
        res.status(404).json({ error: 'Import unavailable or expired.' });
        return;
      }
      const id = job._id,
        action = req.params.action;
      if (action === 'results') {
        const start = z.number().int().nonnegative().parse(req.body.start);
        const rows = await Row.find({ job: id, pos: { $gte: start } })
          .sort({ pos: 1 })
          .limit(500)
          .lean();
        res.json({
          rows: rows.map((r) =>
            r.output ? open(r.output, r._id + 'out') : null,
          ),
        });
        return;
      }
      if (
        action === 'retry' &&
        (job.status === 'complete' || job.status === 'paused')
      ) {
        await schoolConnection().transaction(async () => {
          const changed = await Job.updateOne(
            { _id: id, status: job.status },
            {
              $set: { status: 'queued', failed: 0, message: '' },
              $inc: { done: -job.failed },
            },
          );
          if (changed.modifiedCount)
            await Row.updateMany(
              { job: id, state: 'failed' },
              { $set: { state: 'pending' }, $unset: { output: 1 } },
            );
        });
      } else if (job.status === 'uploading') {
        if (action === 'part') {
          const { start, rows } = z
            .object({
              start: z.number().int().nonnegative(),
              rows: z.array(input).min(1).max(500),
            })
            .parse(req.body);
          if (start + rows.length > job.total) {
            res.status(400).json({ error: 'Invalid batch size' });
            return;
          }
          await Row.bulkWrite(
            rows.map((r, i) => {
              const pos = start + i,
                _id = id + ':' + pos;
              return {
                updateOne: {
                  filter: { _id },
                  update: {
                    $setOnInsert: {
                      job: id,
                      pos,
                      state: 'pending',
                      expires: job.expires,
                      payload: seal(r, _id),
                    },
                  },
                  upsert: true,
                },
              };
            }),
          );
        } else if (action === 'start') {
          if ((await Row.countDocuments({ job: id })) !== job.total) {
            res.status(409).json({
              error: 'Incomplete upload. Select the same file to resume.',
            });
            return;
          }
          await Job.updateOne(
            { _id: id, status: 'uploading' },
            { $set: { status: 'queued' } },
          );
        }
      }
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });
}
export default router;
class InvalidRow extends Error {}
async function apply(kind: string, owner: string, item: z.infer<typeof input>) {
  const actor = await User.findOne({ _id: owner, status: 'active' }).lean();
  if (
    !actor ||
    actor.mustChangePassword ||
    !(await Role.exists({
      _id: { $in: actor.roleIds },
      permissions: permission(kind),
    }))
  )
    throw Error('access');
  const update = kind === 'students' && !!item.loginCode;
  const handler =
    kind === 'staff'
      ? createRosterStaff
      : kind === 'parents'
        ? createRosterParent
        : update
          ? updateRosterStudent
          : createRosterStudent;
  const password = randomBytes(18).toString('hex');
  const request = {
    user: { id: owner, email: actor.email, roleIds: actor.roleIds },
    params: { loginCode: item.loginCode },
    get: () => 'Roster worker',
    body: update
      ? item.body
      : {
          ...(kind === 'students'
            ? { admissionDate: new Date().toISOString().slice(0, 10) }
            : {}),
          ...item.body,
          password,
        },
  } as unknown as AuthenticatedRequest;
  let result: any;
  const response = {
    status() {
      return this;
    },
    json(v: unknown) {
      result = v;
    },
  } as unknown as Response;
  await handler(request, response, (err) => {
    throw err;
  });
  if (result.error) throw new InvalidRow(String(result.error));
  if (result.invoiceGeneration?.failed)
    throw new InvalidRow(
      'Invoice generation failed. Check fee setup and retry.',
    );
  const { firstName, lastName, email, roleName } = item.body;
  return [
    item.rowNumber,
    update ? 'Updated' : 'Created',
    item.className || roleName || '',
    firstName,
    lastName,
    email || '',
    result.student?.loginCode || result.user?.loginCode || '',
    update ? '' : password,
    result.guardian?.email || '',
    result.guardian?.temporaryPassword || '',
    result.invoiceGeneration?.needsFeeSetup ? 'No matching fees' : '',
  ];
}

// Keep writes to the shared job out of concurrent row transactions.
// The pending -> terminal transition commits with each student's records.
async function processItem(
  job: { kind: string; owner: string },
  row: { _id: string },
  item: z.infer<typeof input>,
) {
  // The unique key is committed with the enrolment. A repeated row in a
  // corrected workbook rolls back even if two workers reach it together.
  const studentKey =
    job.kind === 'students' && !item.loginCode
      ? createHmac('sha256', key())
          .update('student:' + JSON.stringify(item.body))
          .digest('hex')
      : undefined;
  async function finish(output: unknown, failed: boolean) {
    const saved = await Row.updateOne(
      { _id: row._id, state: 'pending' },
      {
        $set: {
          state: failed ? 'failed' : 'success',
          output: seal(output, row._id + 'out'),
          ...(!failed && studentKey ? { studentKey } : {}),
        },
        ...(!failed ? { $unset: { payload: 1 } } : {}),
      },
    );
    if (!saved.modifiedCount) throw Error('row changed');
  }
  try {
    await schoolConnection().transaction(async () => {
      if (studentKey && (await Row.exists({ studentKey })))
        throw new InvalidRow(
          'Identical student already imported. Check the register before making changes.',
        );
      await finish(await apply(job.kind, job.owner, item), false);
    });
  } catch (e) {
    const detail =
      e instanceof InvalidRow
        ? e.message
        : e instanceof mongoose.Error.CastError
          ? 'Invalid record identifier'
          : e instanceof z.ZodError
            ? e.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ')
            : (e as { code?: number })?.code === 11000
              ? 'Duplicate account or record'
              : '';
    if (!detail) throw e;
    await schoolConnection().transaction(() =>
      finish(
        [
          item.rowNumber,
          'Failed',
          item.className || '',
          item.body.firstName,
          item.body.lastName,
          '',
          '',
          '',
          '',
          '',
          detail,
        ],
        true,
      ),
    );
  }
}


export async function processRow() {
  const lease = new Date(Date.now() + 120000);
  const job = await Job.findOneAndUpdate(
    {
      expires: { $gt: new Date() },
      $or: [
        { status: 'queued' },
        { status: 'running', lease: { $lt: new Date() } },
      ],
    },
    { $set: { lease, status: 'running' } },
    { new: true, sort: { created: 1 } },
  ).lean();
  if (!job) return false;
  const guard = { _id: job._id, lease, status: 'running' };
  try {
    const rows = await Row.find({ job: job._id, state: 'pending' })
      .sort({ pos: 1 })
      .limit(concurrency)
      .lean();
    const items = rows.map((row) => input.parse(open(row.payload!, row._id)));
    // Do not race to create the same parent or modify the same profile.
    const chains = new Map<string, Promise<void>>();
    const work = items.map((item, index) => {
      const guardian = item.body.guardian as { email?: unknown } | undefined;
      const email = guardian?.email || item.body.email;
      const keys = [
        ...(email ? ['email:' + String(email).trim().toLowerCase()] : []),
        ...(item.loginCode
          ? ['code:' + item.loginCode.trim().toUpperCase()]
          : []),
      ];
      const task = Promise.all(keys.map((k) => chains.get(k))).then(() =>
        processItem(job, rows[index], item),
      );
      for (const k of keys) chains.set(k, task);
      return task;
    });
    const outcomes = await Promise.allSettled(work);
    const error = outcomes.find((o) => o.status === 'rejected');
    // These indexed counts also recover progress if the previous instance
    // stopped between committing a row and publishing its counters.
    const [success, failed] = await Promise.all(
      ['success', 'failed'].map((state) =>
        Row.countDocuments({ job: job._id, state }),
      ),
    );
    const done = success + failed;
    if (done === job.total) {
      await schoolConnection().transaction(async () => {
        const changed = await Job.updateOne(guard, {
          $set: { done, failed, status: 'complete' },
        });
        if (!changed.modifiedCount) return;
        await Notification.create({
          recipientId: job.owner,
          type: 'roster.complete',
          title: 'Import complete · ' + job.kind,
          message:
            success +
            ' successful, ' +
            failed +
            ' failed. Open ' +
            (job.kind === 'students' ? 'Student Enrollment' : 'Users & Roles') +
            ' to download your private report within seven days of upload.',
        });
      });
    } else if (error || !rows.length) {
      await Job.updateOne(guard, {
        $set: {
          done,
          failed,
          status: 'paused',
          message:
            'Check account access and database availability, then resume.',
        },
      });
      console.error('Roster paused', job._id, error?.reason?.name);
    } else {
      await Job.updateOne(guard, { $set: { done, failed, status: 'queued' } });
    }
  } catch (e) {
    // Leave the lease in place for automatic recovery after transient failures.
    console.error('Roster checkpoint unavailable', job._id, (e as Error).name);
  }
  return true;
}
export function startImports() {
  async function tick() {
    let active = false;
    for (const school of schools()) {
      try {
        if (await withSchool(school.id, processRow)) active = true;
      } catch {
        console.error('Roster queue unavailable', school.id);
      }
    }
    setTimeout(tick, active ? 40 : 10000).unref();
  }
  void tick();
}
