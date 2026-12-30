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
      const student = id(),
        parent = id(),
        learner = id(),
        guardian = id(),
        child = id();
      await col('Role').insertMany([
        { _id: student, name: 'student', permissions: [] },
        { _id: parent, name: 'parent', permissions: [] },
      ]);
      await col('User').insertMany([
        {
          _id: learner,
          email: 'l@test.org',
          status: 'active',
          roleIds: [student],
        },
        {
          _id: guardian,
          email: 'g@test.org',
          status: 'active',
          roleIds: [parent],
        },
      ]);
      await col('Student').insertOne({
        _id: child,
        userId: learner,
        admissionNumber: 'A',
        classId: destination,
        enrollmentStatus: 'active',
      });
      const token = (u: Types.ObjectId) =>
        'Bearer ' +
        createAccessToken({
          id: String(u),
          email: 'test@test.org',
          roleIds: [],
        });
      const mine = async (u: Types.ObjectId) =>
        (
          await request(app)
            .get('/api/academics/timetable/mine')
            .set('Authorization', token(u))
            .expect(200)
        ).body.schedules;
      const publish = (revision: number, publish = true, access = auth) =>
        request(app)
          .post('/api/academics/timetable/' + first + '/publication')
          .set('Authorization', access)
          .send({ revision, publish });
      await post({ revision: 4, slot }).expect(200);
      expect(await mine(learner)).toEqual([]);
      await publish(5, true, token(learner)).expect(403);
      await publish(4).expect(409);
      expect(await col('Notification').countDocuments()).toBe(0);
      await publish(5).expect(200);
      expect(
        await col('Notification').countDocuments({
          type: 'timetable.published',
        }),
      ).toBe(2);
      expect(await mine(guardian)).toEqual([]);
      await col('StudentGuardian').insertOne({
        studentId: child,
        guardianId: guardian,
      });
      for (const u of [third, learner, guardian]) {
        const schedules = await mine(u);
        expect(schedules).toHaveLength(1);
        expect(schedules[0].lessons).toHaveLength(1);
        expect(schedules[0].lessons[0]).toMatchObject({
          subject: 'Art',
          className: 'Gold',
          day: 1,
        });
        expect(schedules[0].lessons[0]).not.toHaveProperty('staffId');
      }
      await post({
        revision: 6,
        slot: { ...slot, day: 3, assignmentId: moved },
      }).expect(200);
      expect((await mine(third))[0].lessons).toHaveLength(1);
      await publish(7).expect(200);
      expect(
        await col('Notification').distinct('recipientId', {
          type: 'timetable.updated',
        }),
      ).toEqual([third]);
      expect((await mine(third))[0].lessons).toHaveLength(2);
      expect((await mine(guardian))[0].lessons).toHaveLength(1);
      await publish(8, false).expect(200);
      expect(
        await col('Notification').countDocuments({
          type: 'timetable.withdrawn',
        }),
      ).toBe(3);
      expect(await mine(learner)).toEqual([]);
      expect((await get()).body.slots).toHaveLength(3);
      const head = id(),
        headRole = id(),
        registrar = id(),
        regRole = id();
      await col('Role').insertMany([
        {
          _id: headRole,
          name: 'head_teacher',
          permissions: ['records:publish'],
        },
        {
          _id: regRole,
          name: 'registrar',
          permissions: ['academics:manage', 'records:publish'],
        },
      ]);
      await col('Role').updateOne(
        { _id: role },
        { $addToSet: { permissions: 'records:publish' } },
      );
      await col('User').insertMany([
        {
          _id: head,
          email: 'head@example.org',
          roleIds: [headRole],
          status: 'active',
        },
        {
          _id: registrar,
          email: 'reg@example.org',
          roleIds: [regRole],
          status: 'active',
        },
      ]);
      await col('Staff').insertOne({
        userId: head,
        employmentStatus: 'active',
        employeeNumber: 'HT1',
      });
      const decide = (revision: number, decision: string, access: string) =>
        request(app)
          .post('/api/academics/timetable/' + first + '/publication')
          .set('Authorization', access)
          .send({
            revision,
            publish: true,
            decision,
            feedback: 'Check lessons',
          });
      await request(app)
        .patch('/api/academics/teaching-assignments/' + moved)
        .set('Authorization', auth)
        .send({ previous: staff, staffId: staff })
        .expect(409);
      await request(app)
        .delete('/api/academics/teaching-assignments/' + moved)
        .set('Authorization', auth)
        .expect(409);
      await publish(9).expect(200);
      expect(await mine(learner)).toEqual([]);
      await post({ revision: 10, slot }).expect(409);
      const queue = await request(app)
        .get('/api/academics/timetable/reviews')
        .set('Authorization', token(head))
        .expect(200);
      expect(queue.body.items[0].lessons).toHaveLength(2);
      await decide(10, 'approve', auth).expect(409);
      await decide(10, 'return', token(head)).expect(200);
      await publish(11, true, token(registrar)).expect(200);
      await decide(10, 'approve', token(head)).expect(409);
      await decide(12, 'approve', token(head)).expect(200);
      await col('Staff').updateOne(
        { userId: head },
        { $set: { employmentStatus: 'on_leave' } },
      );
      await post({
        revision: 13,
        slot: { ...slot, day: 4, assignmentId: moved },
      })
        .set('Authorization', token(registrar))
        .expect(200);
      await publish(14, true, token(registrar)).expect(200);
      await decide(15, 'approve', token(registrar)).expect(409);
      await decide(15, 'approve', auth).expect(200);
      const reset = (confirm?: string, access = auth) =>
        request(app)
          .post('/api/academics/teaching-assignments/reset')
          .set('Authorization', access)
          .send({ year: next, confirm });
      await reset(undefined, token(learner)).expect(403);
      const extra = id(),
        outside = id();
      await col('TeachingAssignment').insertMany([
        { _id: extra, staffId: staff, classId: destination, subjectId: id() },
        { _id: outside, staffId: staff, classId: classId, subjectId: id() },
      ]);
      const preview = (await reset().expect(200)).body;
      expect(preview).toMatchObject({ count: 1, protectedCount: 2 });
      await reset('a'.repeat(64)).expect(409);
      expect((await reset(preview.token).expect(200)).body.deletedCount).toBe(
        1,
      );
      expect(
        await col('TeachingAssignment').countDocuments({
          _id: { $in: [outside, pupil, moved] },
        }),
      ).toBe(3);
      await reset(preview.token).expect(409);
      await col('SchoolYear').updateOne(
        { _id: next },
        { $set: { status: 'closed' } },
      );
      await post({ revision: 16, slot }).expect(409);
      expect(
        await col('AuditLog').countDocuments({ entityType: 'Timetable' }),
      ).toBe(17);
      await col('SchoolYear').updateOne(
        { _id: next },
        { $set: { status: 'planned' } },
      );
      const lessons = [1, 2, 3, 4, 5].flatMap((day) =>
        [9, 10, 11, 12, 13, 14].map((hour) => ({
          ...slot,
          day,
          start: String(hour).padStart(2, '0') + ':00',
          end: String(hour).padStart(2, '0') + ':40',
        })),
      );
      await post(
        {
          revision: 1,
          lessons: [...lessons, { ...lessons[29], assignmentId: moved }],
        },
        second,
      ).expect(409);
      const batch = (await post({ revision: 1, lessons }, second).expect(200))
        .body;
      expect(batch.slots).toHaveLength(31);
      expect(batch.revision).toBe(2);
      await post({ revision: 1, lessons }, second).expect(409);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
