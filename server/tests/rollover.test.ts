import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'rolls terms forward once, bills the correct pupils and preserves history for each year-end outcome',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/roll_' +
        id() +
        '?directConnection=true',
    );
    try {
      const col = (name: string) => mongoose.model(name).collection;
      const user = id(),
        role = id(),
        year = id(),
        next = id(),
        classId = id(),
        destination = id(),
        first = id(),
        second = id(),
        third = id(),
        newTerm = id();
      const auth =
        'Bearer ' +
        createAccessToken({
          id: String(user),
          email: 'admin@example.org',
          roleIds: [],
        });
      const post = (body: object, path = 'rollover') =>
        request(app)
          .post('/api/academics/' + path)
          .set('Authorization', auth)
          .send(body);
      await col('Role').insertOne({
        _id: role,
        name: 'admin',
        permissions: [],
      });
      await col('User').insertOne({
        _id: user,
        roleIds: [role],
        email: 'admin@example.org',
        status: 'active',
      });
      await post({}).expect(403);
      await col('Role').updateOne(
        { _id: role },
        {
          $set: {
            permissions: [
              'academics:manage',
              'academics:enroll',
              'finance:manage',
              'finance:invoice:submit',
              'finance:read',
            ],
          },
        },
      );
      await col('SchoolYear').insertMany([
        {
          _id: year,
          name: 'A',
          startsAt: new Date('2025-09-01'),
          endsAt: new Date('2026-07-31'),
          status: 'active',
        },
        {
          _id: next,
          name: 'B',
          startsAt: new Date('2026-09-01'),
          endsAt: new Date('2027-07-31'),
          status: 'planned',
        },
      ]);
      await col('Class').insertMany([
        { _id: classId, schoolYearId: year, name: 'Primary 1' },
        { _id: destination, schoolYearId: next, name: 'Primary 2' },
      ]);
      await col('Term').insertMany(
        [first, second, third, newTerm].map((_id, i) => ({
          _id,
          schoolYearId: i === 3 ? next : year,
          name: 'Term ' + i,
          order: (i % 3) + 1,
        })),
      );
      const students = [id(), id(), id(), id()];
      for (const [i, _id] of students.entries()) {
        const uid = id();
        await col('User').insertOne({
          _id: uid,
          firstName: 'Test',
          lastName: 'Pupil',
          email: i + '@example.org',
        });
        await col('Student').insertOne({
          _id,
          userId: uid,
          admissionDate: new Date(),
          admissionNumber: 'A' + i,
          classId,
          enrollmentStatus: 'active',
        });
        await col('StudentEnrollment').insertOne({
          studentId: _id,
          termId: first,
          classId,
          schoolYearId: year,
          registeredBy: user,
        });
      }
      const plan = {
        action: 'term',
        from: first,
        to: second,
        year,
        classId,
        students: students.slice(0, 2),
        confirm: true,
      };
      await post({ ...plan, confirm: false }).expect(400);
      await post({ ...plan, to: third }).expect(409);
      await post({ ...plan, to: newTerm }).expect(409);
      await post({ ...plan, students: [students[0], id()] }).expect(409);
      expect(
        await col('StudentEnrollment').countDocuments({
          additionalTerms: second,
        }),
      ).toBe(0);
      expect((await post(plan).expect(200)).body.added).toBe(2);
      expect((await post(plan).expect(200)).body.unchanged).toBe(2);
      expect(
        await col('AuditLog').countDocuments({ action: 'term.rolled_over' }),
      ).toBe(1);
      expect(
        await col('StudentEnrollment').countDocuments({ termId: first }),
      ).toBe(4);
      await request(app)
        .delete('/api/academics/terms/' + second)
        .set('Authorization', auth)
        .expect(409);
      const fee = id();
      await col('FeeStructure').insertOne({
        _id: fee,
        termId: second,
        classId,
        schoolYearId: year,
        totalAmount: 100,
        dueDate: new Date(),
      });
      const options = await request(app)
        .get('/api/finance/invoice-options')
        .set('Authorization', auth)
        .expect(200);
      expect(
        options.body.enrollments.filter(
          (e: any) => e.termId._id === String(second),
        ),
      ).toHaveLength(2);
      const bulk = () =>
        request(app)
          .post('/api/finance/invoices/bulk')
          .set('Authorization', auth)
          .send({ feeStructureId: fee });
      expect((await bulk().expect(201)).body.createdCount).toBe(2);
      expect((await bulk().expect(201)).body.createdCount).toBe(0);
      const change = { action: 'session', from: year, to: next, confirm: true };
      await post(change).expect(200);
      await post(change).expect(409);
      expect((await col('SchoolYear').findOne({ _id: year }))?.status).toBe(
        'closed',
      );
      const batch = {
        sourceSchoolYearId: year,
        sourceClassId: classId,
        nextSchoolYearId: next,
        termId: newTerm,
        decisions: ['promoted', 'retained', 'withdrawn', 'graduated'].map(
          (decision, i) => ({
            studentId: students[i],
            decision,
            ...(i < 2 ? { nextClassId: destination } : {}),
          }),
        ),
      };
      await post(batch, 'students/progression').expect(200);
      await post(
        {
          ...batch,
          decisions: [{ studentId: students[0], decision: 'withdrawn' }],
        },
        'students/progression',
      ).expect(409);
      expect(
        await col('StudentEnrollment').countDocuments({ schoolYearId: year }),
      ).toBe(4);
      expect(
        await col('StudentEnrollment').countDocuments({ schoolYearId: next }),
      ).toBe(2);
      expect(
        await col('Student').countDocuments({ enrollmentStatus: 'graduated' }),
      ).toBe(1);
      expect(
        await col('Student').countDocuments({ enrollmentStatus: 'withdrawn' }),
      ).toBe(1);
      expect(await col('Invoice').countDocuments()).toBe(2);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
