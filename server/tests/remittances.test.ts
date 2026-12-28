import { createAccessToken } from '../src/services/tokens.js';
import { Role } from '../src/models/Role.js';
import { User } from '../src/models/User.js';
import mongoose, { Types } from 'mongoose';
import { expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'keeps school remittances separate from platform confirmation',
  async () => {
    const previous = process.env.SMS_OWNER_KEY;
    process.env.SMS_OWNER_KEY = 'test-only-setup-value';
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/remit_' +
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
      const dashboard = (code = 'STP001', token = auth.body.token) =>
        request(app)
          .post('/api/platform/financial-summary')
          .set('Authorization', 'Bearer ' + token)
          .send({ code });
      await dashboard('BAD').expect(404);
      const terms = {
        feeKobo: 500000,
        commissionBps: 2000,
        frequency: 'term',
        finalWeek: 10,
        graceDays: 14,
      };
      const term = new Types.ObjectId();
      await mongoose.connection
        .db!.collection('terms')
        .insertOne({ _id: term, startsAt: new Date('2023-09-01') });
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
        billingTerm: String(term),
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
      const role = await Role.create({
        name: 'admin',
        permissions: ['finance:manage'],
      });
      const id = new Types.ObjectId();
      await User.collection.insertOne({
        _id: id,
        email: 'test@example.org',
        roleIds: [role._id],
        status: 'active',
        authVersion: 0,
      } as never);
      const token = createAccessToken({
        id: String(id),
        email: 'test@example.org',
        roleIds: [role._id],
      });
      const school = (body: object) =>
        request(app)
          .post('/api/finance/remittances')
          .set('Authorization', 'Bearer ' + token)
          .send(body);
      const owner = (body: object) =>
        request(app)
          .post('/api/platform/remittances')
          .set('Authorization', 'Bearer ' + auth.body.token)
          .send({ code: 'STP001', ...body });
      const read = () => school({ action: 'read' }).expect(200);
      await owner({ action: 'read', code: 'BAD' }).expect(404);
      await request(app)
        .post('/api/platform/remittances')
        .set('Authorization', 'Bearer ' + token)
        .send({ action: 'read', code: 'STP001' })
        .expect(401);
      await school({ action: 'read', code: 'OTHER' }).expect(400);
      const image = Buffer.concat([
        Buffer.from('ffd8ffe0', 'hex'),
        Buffer.alloc(112),
        Buffer.from('ffd9', 'hex'),
      ]).toString('base64');
      const submit = {
        action: 'submit',
        revision: 0,
        amount: 120000,
        bankRevision: 1,
        reference: 'T-123',
        date: '2024-01-01',
        image,
      };
      await school(submit).expect(409);
      await mongoose.connection
        .db!.collection('smsFinancialAgreements')
        .insertOne({
          subject: 'platform-bank',
          action: 'bank',
          revision: 1,
          bank: { bank: 'Bank', name: 'Test', number: '0123456789' },
        });
      await school({ ...submit, image: 'invalid' }).expect(400);
      await school({ ...submit, amount: 200001 }).expect(409);
      const concurrent = await Promise.all([school(submit), school(submit)]);
      expect(concurrent.map((r) => r.status).sort()).toEqual([200, 409]);
      await dashboard('STP001', token).expect(401);
      const snapshot = (await dashboard().expect(200)).body;
      expect(snapshot).toMatchObject({
        billed: 500000,
        fee: 250000,
        school: 50000,
        platform: 200000,
        pending: 120000,
        pendingCount: 1,
        outstanding: 200000,
        overdue: 80000,
        undated: 0,
      });
      for (const key of ['bank', 'records', 'recent', 'review'])
        expect(snapshot).not.toHaveProperty(key);
      const pending = (await read()).body;
      expect(pending).toMatchObject({
        earned: 200000,
        confirmed: 0,
        pending: 120000,
        outstanding: 200000,
        available: 80000,
      });
      expect(pending.records[0]).not.toHaveProperty('image');
      expect(pending).not.toHaveProperty('commissionBps');
      expect((await owner({ action: 'proof', receipt: 1 })).body.image).toBe(
        image,
      );
      await school({ ...submit, revision: 1, amount: 1000 }).expect(409);
      const confirm = {
        action: 'confirm',
        verified: true,
        receipt: 1,
        revision: 1,
        note: '',
      };
      await school(confirm).expect(400);
      await owner({ ...confirm, verified: false }).expect(400);
      await owner({ ...confirm, action: 'reject' }).expect(400);
      await owner({
        ...confirm,
        action: 'reject',
        note: 'Upload clearer proof',
      }).expect(200);
      await school({ ...submit, revision: 2 }).expect(200);
      const review = { ...confirm, revision: 3, receipt: 3 };
      await owner(review).expect(200);
      await owner(review).expect(409);
      expect((await read()).body).toMatchObject({
        confirmed: 120000,
        pending: 0,
        outstanding: 80000,
        available: 80000,
      });
      expect((await dashboard()).body).toMatchObject({
        confirmed: 120000,
        pending: 0,
        overdue: 80000,
        pendingCount: 0,
      });
      await mongoose.connection
        .db!.collection('terms')
        .updateOne({ _id: term }, { $unset: { startsAt: 1 } });
      expect((await dashboard()).body).toMatchObject({
        undated: 80000,
        overdue: 0,
      });
      await Payment.updateMany(
        { status: 'successful' },
        { status: 'refunded' },
      );
      await Invoice.updateMany({}, { amountPaid: 0 });
      expect((await read()).body).toMatchObject({
        outstanding: 0,
        credit: 120000,
      });
      expect((await dashboard()).body).toMatchObject({
        outstanding: 0,
        credit: 120000,
        overdue: 0,
      });
      await Role.updateOne({ _id: role._id }, { name: 'bursar' });
      await school({ action: 'read' }).expect(403);
    } finally {
      if (previous === undefined) delete process.env.SMS_OWNER_KEY;
      else process.env.SMS_OWNER_KEY = previous;
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
