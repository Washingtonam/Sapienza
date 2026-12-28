import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'imports curriculum subjects and manages school-scoped class plans',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/library_' +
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
      const schoolYearId = id(),
        group = id(),
        other = id();
      await col('SchoolYear').insertOne({
        _id: schoolYearId,
        status: 'active',
      });
      await col('Class').insertMany([
        {
          _id: group,
          name: 'Primary 1A',
          section: 'Primary',
          level: 'Primary 1',
          schoolYearId,
        },
        {
          _id: other,
          name: 'Primary 5A',
          section: 'Primary',
          level: 'Primary 5',
          schoolYearId,
        },
      ]);
      const post = (patch = {}) =>
        request(app)
          .post('/api/academics/subject-library')
          .set('Authorization', token)
          .send({
            schoolYearId,
            band: 'Primary 1–3',
            codes: ['ENS', 'MTH'],
            classIds: [group],
            subjectIds: [],
            ...patch,
          });
      await post().expect(403);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['academics:manage'] } },
      );
      await post({ classIds: [other] }).expect(409);
      await post({ schoolYearId: id() }).expect(409);
      await post({ codes: ['PHY'] }).expect(400);
      await col('Subject').insertOne({ code: 'MTH', name: 'Other' });
      await post().expect(409);
      expect(await col('Subject').countDocuments()).toBe(1);
      await col('Subject').updateOne(
        { code: 'MTH' },
        { $set: { code: 'MAT', name: 'mathematics' } },
      );
      expect((await post().expect(200)).body).toEqual({
        created: 1,
        changed: 1,
      });
      expect((await post().expect(200)).body).toEqual({
        created: 0,
        changed: 0,
      });
      const subjectIds = (await col('Class').findOne({ _id: group }))!
        .plannedSubjects;
      expect(subjectIds).toHaveLength(2);
      await post({ subjectIds, codes: [], remove: true }).expect(200);
      expect(
        (await col('Class').findOne({ _id: group }))!.plannedSubjects,
      ).toHaveLength(0);
      expect(await col('Subject').countDocuments()).toBe(2);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
