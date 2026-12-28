import { describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
describe.skipIf(!process.env.RECORD_TEST_PORT)(
  'Financial agreement controls',
  () => {
    it('protects bank details and versions drafts separately from activation', async () => {
      const name = 'billing_test_' + new Types.ObjectId();
      const previous = process.env.SMS_OWNER_KEY;
      process.env.SMS_OWNER_KEY = 'test-only-setup-value';
      try {
        await mongoose.connect(
          'mongodb://127.0.0.1:' +
            Number(process.env.RECORD_TEST_PORT) +
            '/' +
            name +
            '?directConnection=true',
        );
        const auth = await request(app)
          .post('/api/platform/access/setup')
          .send({
            email: 'owner@example.org',
            password: 'test-only-password',
            proof: process.env.SMS_OWNER_KEY,
          })
          .expect(200);
        const post = (body: object, token = auth.body.token) =>
          request(app)
            .post('/api/platform/agreements')
            .set('Authorization', 'Bearer ' + token)
            .send(body);
        const code = 'STP001';
        const read = () => post({ action: 'read', code }).expect(200);
        await post(
          { action: 'read' },
          createAccessToken({
            id: 'school',
            email: 'admin@example.org',
            roleIds: [],
          }),
        ).expect(401);
        await post({ action: 'read', code: 'UNKNOWN' }).expect(404);
        expect((await read()).body).toMatchObject({
          active: null,
          draft: null,
          revision: 0,
        });
        const terms = {
          feeKobo: 500000,
          commissionBps: 2000,
          basis: 'payment',
          minimumBps: 0,
          frequency: 'term',
          upfrontKobo: 0,
          firstWeek: 5,
          reviewWeek: 8,
          finalWeek: 10,
          graceDays: 14,
          offline: true,
          online: false,
        };
        const draft = { action: 'draft', code, revision: 0, terms };
        for (const change of [
          { feeKobo: 1.5 },
          { commissionBps: 10001 },
          { basis: 'minimum' },
          { finalWeek: 4 },
          { offline: false },
        ])
          await post({ ...draft, terms: { ...terms, ...change } }).expect(400);
        const concurrent = await Promise.all([post(draft), post(draft)]);
        expect(concurrent.map((r) => r.status).sort()).toEqual([200, 409]);
        expect((await read()).body.active).toBeNull();
        await post({ action: 'activate', code, revision: 1 }).expect(400);
        await post({
          action: 'activate',
          code,
          revision: 1,
          confirm: true,
        }).expect(200);
        await post({
          ...draft,
          revision: 2,
          terms: { ...terms, feeKobo: 345678 },
        }).expect(200);
        const result = (await read()).body;
        expect(result.active).toEqual(terms);
        expect(result.draft.feeKobo).toBe(345678);
        await post({
          action: 'discard',
          code,
          revision: 3,
          confirm: true,
        }).expect(200);
        await post({
          action: 'pause',
          code,
          revision: 4,
          confirm: true,
        }).expect(200);
        expect((await read()).body.active).toBeNull();
        const bank = {
          name: 'Example Limited',
          bank: 'Example Bank',
          number: '0123456789',
        };
        await post({ action: 'bank', bank, revision: 0, confirm: true }).expect(
          200,
        );
        const saved = (await post({ action: 'read' })).body;
        expect(saved.bank).toEqual(bank);
        expect(JSON.stringify(saved.history)).not.toContain(bank.number);
        expect((await read()).body.history).toHaveLength(5);
        expect(
          await mongoose.connection.db!.collection('invoices').countDocuments(),
        ).toBe(0);
      } finally {
        if (mongoose.connection.name === name)
          await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
        if (previous === undefined) delete process.env.SMS_OWNER_KEY;
        else process.env.SMS_OWNER_KEY = previous;
      }
    }, 40000);
  },
);
