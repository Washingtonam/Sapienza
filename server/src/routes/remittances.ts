import {technologyBalances} from '../services/technology-balances.js';
import type { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { schools, withSchool, currentSchool } from '../config/school.js';
import { Role } from '../models/Role.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { allocations } from '../services/allocations.js';

const revision = z.number().int().nonnegative();
const receipt = z.number().int().positive();
const read = z.object({ action: z.literal('read') }).strict();
const proof = z.object({ action: z.literal('proof'), receipt }).strict();
const submit = z
  .object({
    action: z.literal('submit'),
    revision,
    bankRevision: receipt,
    amount: z.number().int().positive().safe(),
    reference: z
      .string()
      .trim()
      .min(3)
      .max(100)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9 ._\/-]*$/)
      .transform((v) => v.toUpperCase().replace(/\s/g, '')),
    date: z
      .string()
      .date()
      .refine(
        (v) => v <= new Date(Date.now() + 3600000).toISOString().slice(0, 10),
      ),
    image: z
      .string()
      .max(850000)
      .regex(/^\/9j\/[A-Za-z0-9+/]+=*$/)
      .refine((v) => {
        const bytes = Buffer.from(v, 'base64');
        return (
          bytes.length > 100 &&
          bytes.subarray(-2).toString('hex') === 'ffd9' &&
          bytes.toString('base64') === v
        );
      }),
  })
  .strict();
const review = z
  .object({
    action: z.enum(['confirm', 'reject']),
    revision,
    receipt,
    note: z.string().trim().max(300),
    verified: z.boolean(),
  })
  .strict()
  .refine((v) => (v.action === 'confirm' ? v.verified : v.note.length > 0));

type Entry = {
  _id: string;
  subject: string;
  revision: number;
  at: Date;
  actor: string;
  confirmedReference?: string;
} & (
  | (Omit<z.infer<typeof submit>, 'image'> & { image?: string })
  | z.infer<typeof review>
);
const entries = () =>
  mongoose.connection.db!.collection<Entry>('smsRemittances');
const conflict = (res: Response, error: string) =>
  res.status(409).json({ error });

export async function transferHistory() {
  const store = entries(),
    subject = currentSchool().id;
  const history = await store
    .find({ subject }, { projection: { image: 0 } })
    .sort({ revision: 1 })
    .toArray();
  const version = history.at(-1)?.revision ?? 0;
  const rows = new Map<
    number,
    {
      receipt: number;
      amount: number;
      reference: string;
      date: string;
      submitted: Date;
      status: string;
      note?: string;
      reviewed?: Date;
    }
  >();
  for (const item of history) {
    if (item.action === 'submit') {
      rows.set(item.revision, {
        receipt: item.revision,
        amount: item.amount,
        reference: item.reference,
        date: item.date,
        submitted: item.at,
        status: 'pending',
      });
    } else {
      const row = rows.get(item.receipt)!;
      row.status = item.action === 'confirm' ? 'confirmed' : 'rejected';
      row.note = item.note;
      row.reviewed = item.at;
    }
  }
  const records = Array.from(rows.values()).reverse();
  return { records, version };
}
export function balances(
  records: Awaited<ReturnType<typeof transferHistory>>['records'],
  earned: number,
) {
  const sum = (status: string) =>
    records.reduce((v, r) => v + (r.status === status ? r.amount : 0), 0);
  const confirmed = sum('confirmed'),
    pending = sum('pending');
  const net = earned - confirmed;
  const available = Math.max(0, net - pending);
  return {
    confirmed,
    pending,
    outstanding: Math.max(0, net),
    credit: Math.max(0, -net),
    available,
  };
}

async function handle(
  body: unknown,
  actor: string,
  owner: boolean,
  res: Response,
) {
  const subject = currentSchool().id;
  const input = (
    owner ? z.union([read, proof, review]) : z.union([read, proof, submit])
  ).parse(body);
  const store = entries();
  if (input.action === 'proof') {
    const found = await store.findOne(
      { subject, revision: input.receipt, action: 'submit' },
      { projection: { image: 1, action: 1 } },
    );
    if (!found || found.action !== 'submit') {
      res.status(404).json({ error: 'Receipt unavailable.' });
      return;
    }
    res.json({ image: found.image });
    return;
  }
  const { records, version } = await transferHistory();
  if (input.action !== 'read' && input.revision !== version) {
    conflict(res, 'Records changed. Refresh and check the balance.');
    return;
  }
  const revision = version + 1;
  const event = {
    _id: subject + ':' + revision,
    subject,
    revision,
    at: new Date(),
    actor,
  };
  if (input.action === 'read' || input.action === 'submit') {
    const [report, bank] = await Promise.all([
      allocations(),
      mongoose.connection
        .db!.collection('smsFinancialAgreements')
        .findOne(
          { subject: 'platform-bank', action: 'bank' },
          { sort: { revision: -1 }, projection: { bank: 1, revision: 1 } },
        ),
    ]);
    const amounts = balances(records, report.platform);
    const { available } = amounts;
    if (input.action === 'read') {
      const gaps=await technologyBalances();
      const unbilled=gaps?gaps.rows.length*Math.round(gaps.policy.amount*100):0;
      res.json({
        collected:report.fee, schoolShare:report.school, unbilled, missingCount:gaps?.rows.length??0, studentPending:report.billed-report.fee+unbilled,
        revision: version,
        bank: bank?.bank,
        bankRevision: bank?.revision,
        earned: report.platform,
        exceptions: report.exceptions,
        ...amounts,
        records,
      });
      return;
    }
    if (!bank || input.bankRevision !== bank.revision) {
      conflict(
        res,
        'Receiving account changed. Refresh and verify the bank details.',
      );
      return;
    }
    if (input.amount > available) {
      conflict(
        res,
        'Amount exceeds the balance available after pending transfers.',
      );
      return;
    }
    if (
      records.some(
        (r) => r.reference === input.reference && r.status !== 'rejected',
      )
    ) {
      conflict(res, 'This reference is already on file.');
      return;
    }
    await store.insertOne({ ...input, ...event });
  } else {
    const row = records.find((r) => r.receipt === input.receipt);
    if (!row || row.status !== 'pending') {
      conflict(res, 'Only pending remittances can be reviewed.');
      return;
    }
    // A bank transaction can only be confirmed once across the platform.
    if (input.action === 'confirm')
      await store.createIndex(
        { confirmedReference: 1 },
        { unique: true, sparse: true },
      );
    await store.insertOne({
      ...input,
      ...event,
      ...(input.action === 'confirm'
        ? { confirmedReference: row.reference }
        : {}),
    });
  }
  res.json({ revision });
}

export function remittances(owner: boolean) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    res.set('Cache-Control', 'no-store');
    try {
      if (owner) {
        const { code, ...body } = z
          .object({ code: z.string().max(16) })
          .passthrough()
          .parse(req.body);
        const school = schools().find((s) => s.code === code);
        if (!school) {
          res.status(404).json({ error: 'School unavailable.' });
          return;
        }
        await withSchool(school.id, () =>
          handle(body, 'platform-owner', true, res),
        );
      } else {
        if (
          req.user?.officeMode ||
          !(await Role.exists({
            _id: { $in: req.user!.roleIds },
            name: { $in: ['admin', 'super_admin'] },
          }))
        ) {
          res
            .status(403)
            .json({ error: 'School administrator access required.' });
          return;
        }
        await handle(req.body, req.user!.id, false, res);
      }
    } catch (e) {
      if (e instanceof mongoose.mongo.MongoServerError && e.code === 11000) {
        conflict(
          res,
          e.keyPattern?.confirmedReference
            ? 'This bank reference has already been confirmed.'
            : 'Records changed. Refresh and try again.',
        );
        return;
      }
      next(e);
    }
  };
}
