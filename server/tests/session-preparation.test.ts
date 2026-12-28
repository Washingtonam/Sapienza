import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

it.skipIf(!process.env.RECORD_TEST_PORT)(
  'previews session preparation and preserves existing placements',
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
      const post = (body: object, path = 'classes/carry-forward') =>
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
      const subject = id();
      await col('Subject').insertOne({
        _id: subject,
        name: 'Art',
        code: 'ART',
      });
      const base = {
        schoolYearId: year,
        section: 'Primary',
        level: 'Primary 1',
        structureKey: 'Primary 1/',
        name: 'Primary 1',
        plannedSubjects: [subject],
        classTeacherId: id(),
      };
      const secondClass = {
        ...base,
        level: 'Primary 2',
        structureKey: 'Primary 2/',
        name: 'Primary 2',
      };
      await col('Class').insertMany([
        base,
        secondClass,
        {
          ...secondClass,
          _id: destination,
          schoolYearId: next,
          plannedSubjects: [],
        },
        { schoolYearId: year, name: 'Legacy', level: 'Other' },
      ]);
      const body = { source: String(year), target: String(next) };
      await post({ source: body.target, target: body.source }).expect(409);
      const preview = await post(body).expect(200);
      expect(preview.body.rows.map((r: any) => r.action)).toEqual([
        'Map source class',
        'Create',
        'Fill empty plan',
      ]);
      expect(await col('Class').countDocuments({ schoolYearId: next })).toBe(1);
      const apply = { ...body, confirm: preview.body.token };
      await post(apply).expect(200);
      await post(apply).expect(409);
      const copies = await col('Class').find({ schoolYearId: next }).toArray();
      expect(copies).toHaveLength(2);
      for (const c of copies) {
        expect(c.plannedSubjects).toEqual([subject]);
        if (c._id.equals(destination)) expect(c.classTeacherId).toEqual(base.classTeacherId);
        else expect(c.classTeacherId).toBeUndefined();
      }
      expect(await col('Invoice').countDocuments()).toBe(0);
      expect(
        await col('AuditLog').countDocuments({
          action: 'classes.carried_forward',
        }),
      ).toBe(1);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
  20000,
);
