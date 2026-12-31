import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'creates fee plans once without invoicing students',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/fees_' +
        id() +
        '?directConnection=true',
    );
    try {
      const col = (name: string) => mongoose.model(name).collection;
      const user = id(),
        role = id(),
        year = id(),
        a = id(),
        b = id(),
        term = id();
      await col('Role').insertOne({
        _id: role,
        name: 'bursar',
        permissions: ['finance:read'],
      });
      await col('User').insertOne({
        _id: user,
        roleIds: [role],
        email: 'b@test.org',
        status: 'active',
      });
      await col('SchoolYear').insertOne({ _id: year, status: 'planned' });
      await col('Class').insertMany(
        [a, b].map((_id) => ({ _id, schoolYearId: year, name: String(_id) })),
      );
      await col('Term').insertOne({ _id: term, schoolYearId: year });
      const submit = (groups = [a, b], name = 'Tuition') =>
        request(app)
          .post('/api/finance/fee-structures/plan')
          .set(
            'Authorization',
            'Bearer ' +
              createAccessToken({
                id: String(user),
                email: 'b@test.org',
                roleIds: [],
              }),
          )
          .send({
            name: 'School fees',
            schoolYearId: year,
            schedules: groups.map((classId) => ({
              classId,
              termId: term,
              dueDate: new Date().toISOString(),
              items: [
                { name, amount: 50000 },
                { name: 'Books', amount: 8000 },
              ],
            })),
          });
      await submit().expect(403);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['finance:manage'] } },
      );
      await submit([a, id()]).expect(409);
      await submit([a, a]).expect(409);
      await submit([a], 'Technology fee').expect(400);
      expect(await col('FeeStructure').countDocuments()).toBe(0);
      await submit().expect(201);
      await submit().expect(409);
      expect(
        await col('FeeStructure').countDocuments({ totalAmount: 58000 }),
      ).toBe(2);
      expect(await col('Invoice').countDocuments()).toBe(0);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
