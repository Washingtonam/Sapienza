import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'scopes class attendance and keeps unmarked separate from absence',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/classattendance_' +
        id() +
        '?directConnection=true',
    );
    try {
      const col = (name: string) => mongoose.model(name).collection;
      const actor = id(),
        role = id();
      await col('User').insertOne({
        _id: actor,
        status: 'active',
        roleIds: [role],
      });
      await col('Role').insertOne({
        _id: role,
        name: 'admin',
        permissions: [],
      });
      const token =
        'Bearer ' +
        createAccessToken({
          id: String(actor),
          email: 'test@example.org',
          roleIds: [],
        });
      const year = id(),
        a = id(),
        b = id(),
        staff = id();
      const get = (classId?: string, date = '2026-09-08') =>
        request(app)
          .get('/api/records/attendance/command')
          .set('Authorization', token)
          .query({ date, classId });
      await get().expect(403);
      await col('Role').updateOne(
        { _id: role },
        { $set: { name: 'teacher', permissions: ['records:read'] } },
      );
      await col('SchoolYear').insertOne({
        _id: year,
        name: '2026/2027',
        status: 'active',
      });
      await col('Staff').insertOne({
        _id: staff,
        userId: actor,
        employmentStatus: 'active',
      });
      await col('Class').insertMany([
        {
          _id: a,
          schoolYearId: year,
          section: 'Nursery',
          level: 'Nursery 1',
          arm: 'A',
          name: 'Nursery 1A',
          classTeacherId: staff,
        },
        { _id: b, schoolYearId: year, name: 'Nursery 1B' },
      ]);
      const pupils = Array.from({ length: 6 }, (_, i) => ({
        _id: id(),
        userId: id(),
        classId: a,
        admissionNumber: 'P' + i,
        enrollmentStatus: 'active',
      }));
      await col('Student').insertMany(pupils);
      await col('AttendanceRecord').insertMany(
        ['present', 'late', 'absent', 'excused', 'absent'].map((status, i) => ({
          studentId: pupils[i]._id,
          classId: i === 4 ? b : a,
          status,
          date: new Date('2026-09-08'),
        })),
      );
      await get(String(b)).expect(404);
      await get(undefined, '2026-02-30').expect(400);
      const summary = (await get().expect(200)).body;
      expect(summary.roster).toBeUndefined();
      expect(summary.classes).toHaveLength(1);
      expect(summary.classes[0]).toMatchObject({
        section: 'Nursery',
        level: 'Nursery 1',
        arm: 'A',
        enrolled: 6,
        counts: { present: 1, late: 1, absent: 1, excused: 1, unmarked: 2 },
      });
      const result = (await get(String(a)).expect(200)).body;
      expect(result.roster.map((r: any) => r.status)).toEqual([
        'present',
        'late',
        'absent',
        'excused',
        'unmarked',
        'unmarked',
      ]);
      expect(result.insights).toBeUndefined();
      await col('Term').insertOne({
        schoolYearId: year,
        name: 'First Term',
        startsAt: new Date('2026-08-01'),
        endsAt: new Date('2026-12-01'),
      });
      await col('AttendanceRecord').insertMany(
        [1, 2, 4].flatMap((i) =>
          ['2026-09-01', '2026-08-10', '2026-08-09'].map((d) => ({
            studentId: pupils[i]._id,
            classId: i === 4 ? b : a,
            status: i === 1 ? 'late' : 'absent',
            date: new Date(d),
          })),
        ),
      );
      const report = await request(app)
        .get('/api/records/attendance/command')
        .set('Authorization', token)
        .query({ date: '2026-09-08', insights: '1' })
        .expect(200);
      const { daily, terms, followUps } = report.body.insights;
      expect(daily).toHaveLength(3);
      expect(terms).toMatchObject([
        { present: 1, late: 4, absent: 4, name: 'First Term' },
      ]);
      expect(followUps).toHaveLength(2);
      expect(followUps[0].late).toEqual([
        '2026-09-08',
        '2026-09-01',
        '2026-08-10',
      ]);
      expect(followUps[1].absent).toHaveLength(3);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['records:read', 'records:schoolwide'] } },
      );
      expect((await get(String(b)).expect(200)).body.roster).toEqual([]);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
