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
          permissions: ['users:manage', 'content:manage', 'academics:manage'],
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
      });
      await col('FeeStructure').insertOne({ classId, schoolYearId: id() });
      expect((await get()).body.done.fees).toBe(false);
      await col('FeeStructure').insertOne({
        classId,
        schoolYearId: year,
        termId: term,
      });
      await col('Student').insertOne({
        _id: studentId,
        userId: id(),
        enrollmentStatus: 'active',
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
      await col('SchoolYear').updateOne(
        { _id: year },
        { $set: { status: 'closed' } },
      );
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
