import { it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'isolates announcement audiences, private alerts and read receipts across pages',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/inbox_' +
        id() +
        '?directConnection=true',
    );
    try {
      const col = (name: string) => mongoose.model(name).collection;
      const student = id(),
        parent = id(),
        staff = id(),
        studentRole = id(),
        parentRole = id(),
        teacherRole = id();
      await col('Role').insertMany([
        { _id: studentRole, name: 'student' },
        { _id: parentRole, name: 'parent', permissions: [] },
        { _id: teacherRole, name: 'teacher', permissions: ['content:manage'] },
      ]);
      await col('User').insertMany(
        [
          [student, studentRole],
          [parent, parentRole],
          [staff, teacherRole],
        ].map(([user, role]) => ({
          _id: user,
          email: user + '@test.org',
          roleIds: [role],
          status: 'active',
        })),
      );
      const token = (user: Types.ObjectId) =>
        'Bearer ' +
        createAccessToken({
          id: String(user),
          email: user + '@test.org',
          roleIds: [],
        });
      const path = '/api/operations/inbox';
      const get = (user: Types.ObjectId, query = {}) =>
        request(app)
          .get(path)
          .query(query)
          .set('Authorization', token(user))
          .expect(200);
      const mark = (source: string, key?: string) =>
        request(app)
          .patch(path + '/read')
          .set('Authorization', token(student))
          .send({ source, id: key });
      const past = new Date(Date.now() - 10000),
        future = new Date(Date.now() + 60000);
      const notice = {
        title: 'News',
        category: 'General',
        body: 'Body',
        audience: 'public',
        status: 'published',
        publishAt: past,
      };
      const all = id(),
        restricted = id();
      await col('Notice').insertMany([
        { ...notice, _id: all },
        { ...notice, title: 'Students', audience: 'students' },
        { ...notice, title: 'Parents', audience: 'parents', _id: restricted },
        { ...notice, title: 'Staff', audience: 'staff' },
        { ...notice, status: 'draft' },
        { ...notice, publishAt: future },
        { ...notice, expiresAt: past },
        { ...notice, status: 'archived' },
      ]);
      const personal = id(),
        privateId = id();
      await col('Notification').insertMany([
        {
          _id: personal,
          recipientId: student,
          title: 'Personal',
          createdAt: new Date(),
        },
        {
          _id: privateId,
          recipientId: parent,
          title: 'Private',
          createdAt: past,
        },
      ]);
      expect((await get(student)).body.unread).toBe(3);
      expect(
        (await get(staff)).body.items
          .map((m: { title: string }) => m.title)
          .sort(),
      ).toEqual(['News', 'Staff']);
      await mark('personal', String(privateId)).expect(404);
      await mark('announcements', String(restricted)).expect(404);
      await mark('announcements', String(all)).expect(200);
      await mark('announcements', String(all)).expect(200);
      await mark('personal', String(personal)).expect(200);
      expect(
        (await get(student, { tab: 'unread' })).body.items.map(
          (m: { title: string }) => m.title,
        ),
      ).toEqual(['Students']);
      expect((await get(parent, { tab: 'count' })).body).toEqual({ unread: 3 });
      await col('Notice').insertMany(
        Array.from({ length: 21 }, () => ({ ...notice })),
      );
      const page = (await get(student, { tab: 'announcements' })).body;
      expect(page.more).toBe(true);
      const last = page.items.at(-1);
      expect(
        (
          await get(student, {
            tab: 'announcements',
            before: last.date,
            key: last.id,
          })
        ).body.items,
      ).toHaveLength(3);
      await mark('all').expect(200);
      expect((await get(student, { tab: 'count' })).body.unread).toBe(0);
      expect((await get(parent, { tab: 'count' })).body.unread).toBe(24);
      const url = '/api/content/notices';
      const scheduled = {
        ...notice,
        intent: 'schedule',
        publishAt: new Date(Date.now() + 3600000),
        audience: 'parents',
      };
      await request(app)
        .post(url)
        .set('Authorization', token(parent))
        .send(scheduled)
        .expect(403);
      await request(app)
        .post(url)
        .set('Authorization', token(staff))
        .send({ ...scheduled, publishAt: past })
        .expect(400);
      const saved = (
        await request(app)
          .post(url)
          .set('Authorization', token(staff))
          .send(scheduled)
          .expect(201)
      ).body.notice;
      expect((await get(parent, { tab: 'count' })).body.unread).toBe(24);
      const change = (updatedAt: string, intent: string) =>
        request(app)
          .put(url + '/' + saved._id)
          .set('Authorization', token(staff))
          .send({ ...scheduled, updatedAt, intent });
      const draft = (await change(saved.updatedAt, 'draft').expect(200)).body
        .notice;
      expect(draft.status).toBe('draft');
      await change(saved.updatedAt, 'now').expect(409);
      const live = (await change(draft.updatedAt, 'now').expect(200)).body
        .notice;
      expect((await get(parent, { tab: 'count' })).body.unread).toBe(25);
      expect((await get(student, { tab: 'count' })).body.unread).toBe(0);
      await change(live.updatedAt, 'draft').expect(409);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
