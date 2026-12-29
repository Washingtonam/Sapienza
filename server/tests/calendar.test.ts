import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'creates a planned calendar atomically and preserves term IDs when reviewed',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/calendar_' +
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
      const terms = [
        {
          start: '2026-09-07',
          end: '2026-12-18',
          events: [
            {
              kind: 'Holiday',
              label: 'Independence Day',
              start: '2026-10-01',
              end: '2026-10-01',
            },
          ],
        },
        { start: '2027-01-11', end: '2027-03-26', events: [] },
        { start: '2027-04-19', end: '2027-07-23', events: [] },
      ];
      const post = (overrides = {}) =>
        request(app)
          .post('/api/academics/calendar')
          .set('Authorization', token)
          .send({ year: 2026, weekdays: [1, 2, 3, 4, 5], terms, ...overrides });
      await post().expect(403);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['academics:manage'] } },
      );
      await post({ weekdays: [] }).expect(400);
      await post({
        terms: [terms[0], { ...terms[1], start: terms[0].end }, terms[2]],
      }).expect(400);
      await post({
        terms: [{ ...terms[0], start: '2026-11-01' }, ...terms.slice(1)],
      }).expect(400);
      const wizard = (plans: object[]) =>
        request(app)
          .post('/api/academics/calendar/wizard')
          .set('Authorization', token)
          .send({ year: 2026, weekdays: [1, 2, 3, 4, 5], terms, plans });
      const primary = {
        level: 'Primary 1',
        arms: ['A', 'Blue'],
        codes: ['MTH'],
        subjectIds: [],
      };
      await wizard([]).expect(400);
      await wizard([
        primary,
        { ...primary, level: 'Primary 2', codes: ['PHY'] },
      ]).expect(409);
      await wizard([{ ...primary, arms: ['A', 'a'] }]).expect(409);
      expect(await col('SchoolYear').countDocuments()).toBe(0);
      expect(await col('Subject').countDocuments()).toBe(0);
      expect(await col('Term').countDocuments()).toBe(0);
      const sessionId = (
        await wizard([
          primary,
          { ...primary, level: 'Primary 2', arms: [''] },
        ]).expect(201)
      ).body.schoolYearId;
      await wizard([primary]).expect(409);
      const groups = await col('Class').find().sort({ name: 1 }).toArray();
      expect(groups.map((c) => c.name)).toEqual([
        'Primary 1 Blue',
        'Primary 1A',
        'Primary 2',
      ]);
      expect(
        groups.every(
          (c) =>
            c.plannedSubjects.length === 1 &&
            String(c.schoolYearId) === sessionId,
        ),
      ).toBe(true);
      expect(await col('Subject').countDocuments()).toBe(1);
      await post().expect(409);
      expect(await col('SchoolYear').findOne({})).toMatchObject({
        name: '2026/2027',
        status: 'planned',
        weekdays: [1, 2, 3, 4, 5],
      });
      const saved = await col('Term').find().sort({ order: 1 }).toArray();
      expect(saved.map((t) => t.name)).toEqual([
        'First Term',
        'Second Term',
        'Third Term',
      ]);
      const revised = terms.map((t, i) => ({
        ...t,
        id: String(saved[i]._id),
        updatedAt: saved[i].updatedAt,
      }));
      revised[1].start = '2027-01-18';
      revised[0].events.push({kind:'School event',label:'Founders day',start:'2026-10-01',end:'2026-10-01'});
      await post({ sessionId, terms: revised }).expect(200);
      expect(
        (await col('Term').findOne({ _id: saved[1]._id }))?.startsAt,
      ).toEqual(new Date('2027-01-18'));
      await post({ sessionId, terms: revised }).expect(409);
      expect(await col('Term').countDocuments()).toBe(3);
      const feed = () =>
        request(app)
          .get('/api/academics/calendar/published')
          .set('Authorization', token);
      const preview = () =>
        request(app)
          .get('/api/academics/calendar/preview/' + sessionId)
          .set('Authorization', token);
      const publish = (version: string, publish = true) =>
        request(app)
          .post('/api/academics/calendar/publish/' + sessionId)
          .set('Authorization', token)
          .send({ publish, token: version });
      expect((await feed()).body.calendars).toEqual([]);
      const draft = (await preview().expect(200)).body;
      expect(draft.items).toHaveLength(8);
      await publish(draft.token).expect(200);
      await publish(draft.token, false).expect(409);
      const before = (await preview()).body;
      await col('Term').updateOne(
        { _id: saved[0]._id },
        { $set: { events: [] } },
      );
      await publish(before.token).expect(409);
      expect((await feed()).body.calendars[0].items[1].label).toEqual(
        'Independence Day',
      );
      const version = (await preview()).body.token;
      await col('Role').updateOne({ _id: role }, { $set: { permissions: [] } });
      await preview().expect(403);
      await publish(version).expect(403);
      expect((await feed()).body.calendars).toHaveLength(1);
      await col('Role').updateOne(
        { _id: role },
        { $set: { permissions: ['academics:manage'] } },
      );
      await publish(version, false).expect(200);
      expect((await feed()).body.calendars).toEqual([]);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
