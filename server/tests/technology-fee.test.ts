import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import { Invoice } from '../src/models/Invoice.js';
import {
  activeFee,
  submitInvoice,
  approvalConflict,
} from '../src/services/technology-fee.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'protects one technology fee per period across schedules, rejections and agreement changes',
  async () => {
    const id = () => new Types.ObjectId().toString();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/fees_' +
        id() +
        '?directConnection=true',
    );
    try {
      await Invoice.init();
      const events = mongoose.connection.db!.collection(
        'smsFinancialAgreements',
      );
      const terms = { feeKobo: 500025, frequency: 'term', commissionBps: 2000 };
      const subject = 'school-0001';
      await events.insertMany([
        { subject: 'school-0002', action: 'activate', revision: 1, terms },
        { subject, action: 'draft', revision: 1, terms },
      ]);
      expect(await activeFee()).toEqual({ amount:5000, frequency:'term', revision:0 });
      const studentId = id(),
        schoolYearId = id(),
        termId = id();
      const issue = (
        policy: Awaited<ReturnType<typeof activeFee>>,
        term = termId,
        student = studentId,
      ) =>
        submitInvoice(
          { schoolYearId, termId: term, totalAmount: 10000 },
          policy,
          {
            studentId: student,
            feeStructureId: id(),
            amount: 10000,
            amountPaid: 0,
            balance: 10000,
            dueDate: new Date(),
            approvalStatus: 'pending',
            createdBy: id(),
          },
        );
      const old = await issue(undefined);
      await events.insertMany([
        { subject, action: 'activate', revision: 2, terms },
        {
          subject,
          action: 'draft',
          revision: 3,
          terms: { ...terms, feeKobo: 1 },
        },
      ]);
      const policy = await activeFee();
      expect(policy).toEqual({
        amount: 5000.25,
        frequency: 'term',
        revision: 2,
      });
      const rows = await Promise.all([issue(policy), issue(policy)]);
      expect(rows.map((r) => r.amount).sort()).toEqual([10000, 15000.25]);
      const charged = rows.find((r) => r.technologyFee)!;
      const sibling = rows.find((r) => !r.technologyFee)!;
      expect(await approvalConflict(sibling.id)).toContain(
        'Approve the pending',
      );
      await Invoice.updateOne(
        { _id: charged.id },
        { $set: { approvalStatus: 'rejected' }, $unset: { technologyKey: 1 } },
      );
      expect(await approvalConflict(sibling.id)).toContain('Refresh');
      expect(await approvalConflict(sibling.id)).toBeUndefined();
      const visible = await Invoice.findById(sibling.id).lean();
      expect(visible).toMatchObject({
        amount: 15000.25,
        balance: 15000.25,
        technologyFee: 5000.25,
      });
      for (const key of [
        'agreedFee',
        'commissionBps',
        'technologyKey',
        'agreementRevision',
      ])
        expect(visible).not.toHaveProperty(key);
      expect((await issue(policy, id())).technologyFee).toBe(5000.25);
      const other = id();
      await events.insertOne({
        subject,
        action: 'activate',
        revision: 4,
        terms: { ...terms, frequency: 'session' },
      });
      const session = await activeFee();
      expect((await issue(session, id())).technologyFee).toBeUndefined();
      expect((await issue(session, id(), other)).technologyFee).toBe(5000.25);
      expect((await issue(session, id(), other)).technologyFee).toBeUndefined();
      await events.insertOne({ subject, action: 'pause', revision: 5 });
      expect(await activeFee()).toBeUndefined();
      expect((await Invoice.findById(old.id))?.amount).toBe(10000);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
