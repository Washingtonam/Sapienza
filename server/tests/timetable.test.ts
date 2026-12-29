import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'enforces weekly schedules, teacher availability and term isolation',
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
      const get = () =>
        request(app)
          .get('/api/academics/timetable/' + first)
          .set('Authorization', auth);
      await get().expect(403);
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
      const teacher = id(),
        staff = id(),
        pupil = id(),
        moved = id();
      await col('Role').insertOne({
        _id: teacher,
        name: 'teacher',
        permissions: [],
      });
      await col('User').insertOne({
        _id: third,
        roleIds: [teacher],
        status: 'active',
      });
      await col('Staff').insertOne({
        _id: staff,
        userId: third,
        employmentStatus: 'active',
      });
      await col('Subject').insertOne({ _id: newTerm, name: 'Art' });
      await col('Class').insertMany([
        { _id: classId, name: 'Old', schoolYearId: year },
        {
          _id: destination,
          name: 'Gold',
          schoolYearId: next,
          classTeacherId: staff,
          plannedSubjects: [newTerm],
        },
      ]);
      await col('Term').insertMany([
        { _id: first, name: 'First', order: 1, schoolYearId: next },
        { _id: second, name: 'Second', order: 2, schoolYearId: next },
      ]);
      const another = id();
      await col('Class').insertOne({
        _id: another,
        name: 'Silver',
        schoolYearId: next,
      });
      await col('TeachingAssignment').insertMany([
        {
          _id: pupil,
          classId: destination,
          staffId: staff,
          subjectId: newTerm,
        },
        { _id: moved, classId: another, staffId: staff, subjectId: newTerm },
      ]);
      const post = (body: object, term = first) =>
        request(app)
          .post('/api/academics/timetable/' + term)
          .set('Authorization', auth)
          .send(body);
      const slot = {
        day: 1,
        start: '08:00',
        end: '09:00',
        staffId: staff,
        assignmentId: pupil,
      };
      await post({ revision: 0, slot: { ...slot, end: '07:00' } }).expect(400);
      await post({ revision: 0, slot: { ...slot, day: 0 } }).expect(409);
      await post({ revision: 0, slot: { ...slot, assignmentId: id() } }).expect(
        409,
      );
      const saved = (await post({ revision: 0, slot }).expect(200)).body;
      const replace = saved.slots[0].key;
      await post({ revision: 0, replace }).expect(409);
      expect(
        (await post({ revision: 1, slot }).expect(409)).body.error,
      ).toMatch(/Class/);
      expect(
        (
          await post({
            revision: 1,
            slot: { ...slot, assignmentId: moved },
          }).expect(409)
        ).body.error,
      ).toMatch(/Teacher/);
      const unavailable = {
        day: 1,
        start: '09:00',
        end: '10:00',
        staffId: staff,
      };
      await post({ revision: 1, slot: unavailable }).expect(200);
      await post({
        revision: 2,
        replace,
        slot: { ...slot, end: '09:01' },
      }).expect(409);
      await post({ revision: 2, replace, slot: { ...slot, day: 2 } }).expect(
        200,
      );
      await post({ revision: 0, slot }, second).expect(200);
      await post({ revision: 3, replace }).expect(200);
      expect((await get()).body.slots).toHaveLength(1);
      await col('SchoolYear').updateOne(
        { _id: next },
        { $set: { status: 'closed' } },
      );
      await post({ revision: 4, slot }).expect(409);
      expect(
        await col('AuditLog').countDocuments({ entityType: 'Timetable' }),
      ).toBe(5);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
