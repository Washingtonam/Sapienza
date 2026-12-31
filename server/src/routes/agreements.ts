import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { preset } from '../services/technology-fee.js';
import { reprice } from '../services/reprice.js';
import { schools, withSchool } from '../config/school.js';

// Whole kobo and hundredths of a percentage point. Keep products safe integers.
const amount = z.number().int().min(0).max(100_000_000_000);
const week = z.number().int().min(1).max(52);
const terms = z
  .object({
    feeKobo: amount,
    commissionBps: z.number().int().min(0).max(10000),
    basis: z.enum(['payment', 'enrolment', 'minimum']),
    minimumBps: z.number().int().min(0).max(10000),
    frequency: z.enum(['term', 'session']),
    upfrontKobo: amount,
    firstWeek: week,
    reviewWeek: week,
    finalWeek: week,
    graceDays: z.number().int().min(0).max(365),
    offline: z.boolean(),
    online: z.boolean(),
  })
  .strict()
  .refine(
    (t) =>
      (t.basis === 'minimum') === t.minimumBps > 0 &&
      (t.offline || t.online) &&
      t.firstWeek <= t.reviewWeek &&
      t.reviewWeek <= t.finalWeek,
  );
const bank = z
  .object({
    bank: z.string().trim().min(2).max(100),
    name: z.string().trim().min(2).max(120),
    number: z.string().regex(/^\d{10}$/),
  })
  .strict();
const revision = z.number().int().min(0).max(1_000_000_000);
const code = z.string().regex(/^[A-Z0-9]{3,16}$/);
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read'), code: code.optional() }).strict(),
  z
    .object({
      action: z.literal('bank'),
      bank,
      revision,
      confirm: z.literal(true),
    })
    .strict(),
  z.object({ action: z.literal('draft'), code, revision, terms }).strict(),
  z
    .object({
      action: z.enum(['activate', 'pause', 'discard', 'sync']),
      code,
      revision,
      confirm: z.literal(true),
    })
    .strict(),
]);
type Terms = z.infer<typeof terms>;
type Event = {
  _id: string;
  subject: string;
  revision: number;
  at: Date;
  actor: string;
  action: 'bank' | 'draft' | 'activate' | 'pause' | 'discard';
  code?: string;
  terms?: Terms;
  bank?: z.infer<typeof bank>;
};
const events = () =>
  mongoose.connection.db!.collection<Event>('smsFinancialAgreements');
const router = Router();
router.post('/', async (req, res, next) => {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          'Check the amounts, percentages, payment methods and settlement weeks.',
      });
      return;
    }
    const input = parsed.data;
    const school =
      input.action !== 'bank' && input.code
        ? schools().find((s) => s.code === input.code)
        : undefined;
    if (input.action !== 'bank' && input.code && !school) {
      res.status(404).json({ error: 'School unavailable.' });
      return;
    }
    const subject = school?.id ?? 'platform-bank';
    const latest = (filter: object = {}) =>
      events().findOne({ subject, ...filter }, { sort: { revision: -1 } });
    const [last, saved] = await Promise.all([
      latest(),
      latest({ action: { $in: ['activate', 'pause'] } }),
    ]);
    const decision =
      saved ?? (school ? { action: 'activate', terms: preset } : undefined);
    const version = last?.revision ?? 0;
    if (input.action === 'read') {
      const history = await events()
        .find({ subject })
        .sort({ revision: -1 })
        .limit(25)
        .toArray();
      res.json({
        revision: version,
        bank: last?.bank,
        active: decision?.action === 'activate' ? decision.terms : null,
        draft: last?.action === 'draft' ? last.terms : null,
        previous: last?.terms,
        history: history.map(
          ({ revision, at, actor, action, terms, bank }) => ({
            revision,
            at,
            actor,
            action,
            terms,
            account: bank
              ? bank.bank + ' •••• ' + bank.number.slice(-4)
              : undefined,
          }),
        ),
      });
      return;
    }
    if (input.revision !== version) {
      res
        .status(409)
        .json({ error: 'This record has changed. Reload before saving.' });
      return;
    }
    if (
      (input.action === 'activate' || input.action === 'discard') &&
      last?.action !== 'draft'
    ) {
      res.status(409).json({ error: 'Save a draft before activation.' });
      return;
    }
    if (
      (input.action === 'pause' || input.action === 'sync') &&
      (decision?.action !== 'activate' || last?.action === 'draft')
    ) {
      res.status(409).json({
        error:
          'This action requires an active agreement without pending edits.',
      });
      return;
    }
    const newVersion = version + 1;
    // The unique document ID is also the optimistic concurrency guard.
    const event: Event = {
      _id: subject + ':' + newVersion,
      subject,
      revision: newVersion,
      at: new Date(),
      actor: 'super-admin',
      code: school?.code,
      action: input.action === 'sync' ? 'activate' : input.action,
      ...(input.action === 'bank'
        ? { bank: input.bank }
        : {
            terms:
              input.action === 'draft'
                ? input.terms
                : input.action === 'discard' ||
                    input.action === 'sync' ||
                    input.action === 'pause'
                  ? decision?.terms
                  : last!.terms,
          }),
    };
    const changes = await mongoose.connection.transaction(async (session) => {
      await events().insertOne(event, { session });
      if (event.action === 'activate' && school)
        return withSchool(subject, () =>
          reprice(session, newVersion, event.terms!),
        );
    });
    res.json({ revision: newVersion, ...changes });
  } catch (e) {
    if (e instanceof mongoose.mongo.MongoServerError && e.code === 11000) {
      res
        .status(409)
        .json({ error: 'Another change was saved. Reload before continuing.' });
      return;
    }
    next(e);
  }
});
export default router;
