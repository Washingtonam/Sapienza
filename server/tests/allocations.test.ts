import mongoose, { Types } from 'mongoose';
import { expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { splitPaid } from '../src/services/allocations.js';

it('conserves every kobo through fractional instalments and extreme commission rates', () => {
  for (const rate of [0, 3333, 10000]) {
    let last = { school: 0, platform: 0, fee: 0 };
    for (let i = 1; i <= 101; i++) {
      const next = splitPaid(i, 101, 37, rate);
      expect(next.school + next.platform).toBe(next.fee);
      expect(next.school).toBeGreaterThanOrEqual(last.school);
      expect(next.platform).toBeGreaterThanOrEqual(last.platform);
      last = next;
    }
    expect(last).toEqual({
      fee: 37,
      school: Math.round((37 * rate) / 10000),
      platform: 37 - Math.round((37 * rate) / 10000),
    });
  }
});

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'reconciles receipts under the original school agreement and excludes reversals',
  async () => {
    const previous = process.env.SMS_OWNER_KEY;
    process.env.SMS_OWNER_KEY = 'test-only-setup-value';
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/alloc_' +
        new Types.ObjectId() +
        '?directConnection=true',
    );
    try {
      const auth = await request(app)
        .post('/api/platform/access/setup')
        .send({
          email: 'owner@example.org',
          password: 'test-only-password',
          proof: process.env.SMS_OWNER_KEY,
        })
        .expect(200);
      const read = (code = 'STP001', token = auth.body.token) =>
        request(app)
          .post('/api/platform/allocations')
          .set('Authorization', 'Bearer ' + token)
          .send({ code });
      await read('STP001', 'bad').expect(401);
      await read('BAD').expect(404);
      const terms = { feeKobo: 500000, commissionBps: 2000 };
      await mongoose.connection
        .db!.collection('smsFinancialAgreements')
        .insertMany([
          { subject: 'school-0001', action: 'activate', revision: 2, terms },
          {
            subject: 'school-0001',
            action: 'activate',
            revision: 4,
            terms: { ...terms, commissionBps: 5000 },
          },
          {
            subject: 'school-0002',
            action: 'activate',
            revision: 2,
            terms: { ...terms, commissionBps: 10000 },
          },
        ]);
      const studentId = new Types.ObjectId();
      const bill = {
        studentId,
        feeStructureId: new Types.ObjectId(),
        approvalStatus: 'approved',
        dueDate: new Date(),
        amount: 55000,
        amountPaid: 27500,
        balance: 27500,
        technologyFee: 5000,
        agreementRevision: 2,
      };
      const invoice = await Invoice.create(bill);
      await Invoice.create({
        ...bill,
        feeStructureId: new Types.ObjectId(),
        approvalStatus: 'pending',
      });
      const receipt = {
        invoiceId: invoice._id,
        studentId,
        amount: 27500,
        provider: 'cash',
        status: 'successful',
        approvalStatus: 'approved',
        paidAt: new Date(100000),
      };
      await Payment.create(
        [
          receipt,
          { ...receipt, status: 'pending', approvalStatus: 'pending' },
          { ...receipt, status: 'failed', approvalStatus: 'rejected' },
        ].map((p, i) => ({ ...p, transactionReference: 'cash' + i })),
      );
      const partial = {
        billed: 500000,
        fee: 250000,
        platform: 200000,
        school: 50000,
        count: 1,
        exceptions: 0,
      };
      expect((await read().expect(200)).body).toMatchObject(partial);
      const online = await Payment.create({
        ...receipt,
        provider: 'paystack',
        approvalStatus: 'not_required',
        transactionReference: 'online',
        paidAt: new Date(200000),
      });
      expect((await read()).body).toMatchObject({ exceptions: 1, fee: 0 });
      await Invoice.updateOne(
        { _id: invoice._id },
        { amountPaid: 55000, balance: 0 },
      );
      for (let i = 0; i < 2; i++)
        expect((await read()).body).toMatchObject({
          fee: 500000,
          platform: 400000,
          school: 100000,
          count: 2,
          recent: [
            { reference: 'online', fee: 250000 },
            { reference: 'cash0', fee: 250000 },
          ],
        });
      await Payment.updateOne({ _id: online._id }, { status: 'refunded' });
      await Invoice.updateOne(
        { _id: invoice._id },
        { amountPaid: 27500, balance: 27500 },
      );
      expect((await read()).body).toMatchObject(partial);
    } finally {
      if (previous === undefined) delete process.env.SMS_OWNER_KEY;
      else process.env.SMS_OWNER_KEY = previous;
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
