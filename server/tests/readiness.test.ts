import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'checks readiness by session, term, teacher eligibility, placement and permission',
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
          .get('/api/academics/readiness/' + next)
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
      await col('FeeStructure').insertMany([
        { classId: destination, schoolYearId: next, termId: first },
        { classId: destination, schoolYearId: year, termId: second },
      ]);
      await col('Student').insertMany([
        {
          userId: id(),
          admissionNumber: String(id()),
          _id: pupil,
          classId,
          enrollmentStatus: 'active',
        },
        {
          userId: id(),
          admissionNumber: String(id()),
          _id: moved,
          classId: destination,
          enrollmentStatus: 'active',
        },
      ]);
      await col('StudentEnrollment').insertMany(
        [pupil, moved].map((studentId) => ({
          studentId,
          schoolYearId: year,
          classId,
        })),
      );
      const result = (await get().expect(200)).body;
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toMatchObject({
        teacher: true,
        planned: true,
        unassigned: ['Art'],
        missing: [String(second)],
      });
      expect(result.review.groups).toEqual([
        { id: String(classId), name: 'Old', count: 1 },
      ]);
      await col('TeachingAssignment').insertOne({
        classId: destination,
        staffId: staff,
        subjectId: newTerm,
      });
      expect((await get()).body.rows[0].unassigned).toEqual([]);
      await col('Staff').updateOne(
        { _id: staff },
        { $set: { employmentStatus: 'inactive' } },
      );
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['academics:manage'] } },
      );
      const limited = (await get().expect(200)).body;
      expect(limited.review).toBeNull();
      expect(limited.rows[0]).toMatchObject({
        teacher: false,
        unassigned: ['Art'],
        missing: null,
      });
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
