import { describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

describe.skipIf(!process.env.RECORD_TEST_PORT)('Admin onboarding', () => {
  it('reflects saved profile, active year, classes, fees, teachers and enrolments', async () => {
    const db = 'setup_' + new Types.ObjectId();
    const id = () => new Types.ObjectId();
    const col = (name: string) => mongoose.model(name).collection;
    const admin = id(),
      teacher = id(),
      role = id(),
      teacherRole = id(),
      year = id(),
      term = id(),
      classId = id(),
      studentId = id();
    const auth = (uid: Types.ObjectId) =>
      'Bearer ' +
      createAccessToken({
        id: String(uid),
        email: 'admin@example.org',
        roleIds: [],
      });
    const get = () =>
      request(app)
        .get('/api/admin/setup')
        .set('Authorization', auth(admin))
        .expect(200);
    try {
      await mongoose.connect(
        'mongodb://127.0.0.1:' +
          Number(process.env.RECORD_TEST_PORT) +
          '/' +
          db +
          '?directConnection=true',
      );
      await col('Role').insertMany([
        {
          _id: role,
          name: 'admin',
          permissions: [
            'users:manage',
            'content:manage',
            'academics:manage',
            'academics:enroll',
            'reports:read',
            'finance:read',
            'users:read',
            'academics:read',
          ],
        },
        { _id: teacherRole, name: 'teacher', permissions: [] },
      ]);
      await col('User').insertMany([
        {
          _id: admin,
          email: 'admin@example.org',
          roleIds: [role],
          status: 'active',
        },
        {
          _id: teacher,
          email: 'teacher@example.org',
          roleIds: [teacherRole],
          status: 'active',
        },
      ]);
      await request(app).get('/api/admin/setup').expect(401);
      await request(app)
        .get('/api/admin/setup')
        .set('Authorization', auth(teacher))
        .expect(403);
      expect(
        Object.values((await get()).body.done).filter(Boolean),
      ).toHaveLength(1);
      const save = (data: object) =>
        request(app)
          .put('/api/admin/setup/profile')
          .set('Authorization', auth(admin))
          .send(data);
      await save({}).expect(400);
      await save({
        schoolName: 'Test school',
        tagline: 'Learn together',
        schoolType: 'Primary',
        contactEmail: 'school@example.org',
        contactPhone: '0123456789',
        address: 'One Street',
      }).expect(200);
      await col('SchoolYear').insertOne({
        _id: year,
        name: '2026',
        status: 'active',
      });
      await col('Term').insertOne({
        _id: term,
        schoolYearId: year,
        name: 'First',
        startsAt: new Date(Date.now() - 86400000),
        endsAt: new Date(Date.now() + 86400000),
        order: 1,
      });
      await col('Class').insertOne({
        _id: classId,
        schoolYearId: year,
        name: 'Year 1',
      });
      await request(app)
        .post('/api/academics/subjects')
        .set('Authorization', auth(admin))
        .send({ name: 'English', code: 'ENG' })
        .expect(201);
      await col('Staff').insertOne({
        userId: teacher,
        employmentStatus: 'active',
        hireDate: new Date(),
      });
      await col('FeeStructure').insertOne({ classId, schoolYearId: id() });
      await col('FeeStructure').insertOne({ classId, schoolYearId: year });
      expect((await get()).body.done.fees).toBe(false);
      const fee = id();
      await col('FeeStructure').insertOne({
        _id: fee,
        classId,
        schoolYearId: year,
        termId: term,
      });
      await col('Invoice').insertMany(
        ['approved', 'pending', 'rejected'].map((approvalStatus) => ({
          studentId: id(),
          feeStructureId: fee,
          amount: 100,
          amountPaid: 30,
          balance: 70,
          approvalStatus,
        })),
      );
      await col('Invoice').insertOne({
        studentId: id(),
        feeStructureId: id(),
        amount: 500,
        approvalStatus: 'approved',
      });
      const insights = await request(app)
        .get('/api/operations/school-insights')
        .set('Authorization', auth(admin))
        .expect(200);
      expect(insights.body).toMatchObject({
        code: 'STP001',
        year: '2026',
        term: { name: 'First' },
        unassigned: 1,
        hires: [{ value: 1 }],
        termFees: { billed: 100, collected: 30, outstanding: 70 },
      });
      const pupil = id(),
        studentRole = id();
      await col('Role').insertOne({
        _id: studentRole,
        name: 'student',
        permissions: [],
      });
      await col('User').insertOne({
        _id: pupil,
        email: 'pupil@example.org',
        loginCode: 'P100',
        roleIds: [studentRole],
        status: 'active',
      });
      await col('Student').insertOne({
        _id: studentId,
        userId: pupil,
        classId,
        enrollmentStatus: 'active',
      });
      const check = (who: typeof admin, codes: string[]) =>
        request(app)
          .post('/api/academics/students/check-codes')
          .set('Authorization', auth(who))
          .send({ codes });
      await check(teacher, ['P100']).expect(403);
      await col('Role').updateOne(
        { _id: teacherRole },
        { $set: { permissions: ['academics:enroll'] } },
      );
      expect((await check(teacher, ['P100']).expect(200)).body.codes).toEqual(
        [],
      );
      const assigned = await col('Staff').findOne({ userId: teacher });
      await col('Class').updateOne(
        { _id: classId },
        { $set: { classTeacherId: assigned!._id } },
      );
      expect((await check(teacher, ['P100']).expect(200)).body.codes).toEqual([
        'P100',
      ]);
      await check(admin, Array(251).fill('P100')).expect(400);
      expect((await check(admin, ['p100', 'OTHER']).expect(200)).body).toEqual({
        codes: ['P100'],
      });
      await col('StudentEnrollment').insertOne({
        studentId,
        schoolYearId: year,
        termId: term,
        classId,
      });
      expect(
        Object.values((await get()).body.done).filter(Boolean),
      ).toHaveLength(8);
      const launch = (actor: typeof admin) =>
        request(app)
          .get('/api/admin/setup/launch')
          .set('Authorization', auth(actor));
      await launch(teacher).expect(403);
      const second = id();
      await col('Term').insertOne({
        _id: second,
        schoolYearId: year,
        name: 'Second',
        order: 2,
      });
      await col('Class').insertOne({
        _id: id(),
        schoolYearId: year,
        name: 'Year 2',
      });
      const review = (await launch(admin).expect(200)).body;
      expect(review.terms[0]).toMatchObject({
        outside: 0,
        classes: [
          { teacher: true, fees: true, students: 1 },
          { teacher: false, fees: false, students: 0 },
        ],
      });
      expect(review.terms[1]).toMatchObject({
        outside: 1,
        classes: [{ students: 0, fees: false }, { students: 0 }],
      });
      await col('StudentEnrollment').updateOne(
        { studentId },
        { $set: { additionalTerms: [second] } },
      );
      await col('User').updateOne(
        { _id: teacher },
        { $set: { status: 'suspended' } },
      );
      expect((await launch(admin)).body.terms[1].classes[0]).toMatchObject({
        teacher: false,
        students: 1,
      });
      const structure = (data: object, actor = admin) =>
        request(app)
          .post('/api/academics/classes')
          .set('Authorization', auth(actor))
          .send({
            schoolYearId: year,
            level: 'Primary 1',
            arms: ['A', 'Blue'],
            ...data,
          });
      await col('User').updateOne({ _id: teacher }, { $set: { status: 'active' } });
      await structure({}, teacher).expect(403);
      await structure({ level: 'Primary 7' }).expect(400);
      await structure({ arms: ['a', 'A'] }).expect(400);
      await structure({
        existingId: classId,
        schoolYearId: id(),
        arms: [''],
      }).expect(409);
      await structure({ existingId: classId, arms: [''] }).expect(200);
      expect(await col('Class').findOne({ _id: classId })).toMatchObject({
        name: 'Year 1',
        section: 'Primary',
        level: 'Primary 1',
        classTeacherId: assigned!._id,
      });
      await structure({ level: 'Nursery 1' }).expect(201);
      await structure({ level: 'Nursery 1', arms: ['B', 'blue'] }).expect(409);
      expect(await col('Class').countDocuments({ name: 'Nursery 1B' })).toBe(0);
      expect(await col('Class').countDocuments({ section: 'Nursery' })).toBe(2);
      await col('SchoolYear').updateOne(
        { _id: year },
        { $set: { status: 'closed' } },
      );
      await structure({}).expect(409);
      expect((await launch(admin)).body.terms).toEqual([]);
      expect((await get()).body.done).toMatchObject({
        students: false,
        calendar: false,
        classes: false,
        fees: false,
        profile: true,
      });
    } finally {
      if (mongoose.connection.name === db)
        await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }, 30000);
});
