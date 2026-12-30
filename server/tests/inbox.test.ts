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
        {
          _id: teacherRole,
          name: 'teacher',
          permissions: ['content:manage', 'users:read'],
        },
      ]);
      await col('User').insertMany(
        [
          [student, studentRole],
          [parent, parentRole],
          [staff, teacherRole],
        ].map(([user, role]) => ({
          _id: user,
          firstName: user === student ? 'Ada' : 'Tunde',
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
      const scheduledId = id(),
        alumniId = id();
      const all = id(),
        restricted = id();
      await col('Notice').insertMany([
        { ...notice, _id: all },
        { ...notice, title: 'Students', audience: 'students' },
        { ...notice, title: 'Parents', audience: 'parents', _id: restricted },
        { ...notice, title: 'Staff', audience: 'staff' },
        { ...notice, status: 'draft' },
        { ...notice, publishAt: future, _id: scheduledId },
        { ...notice, audience: 'alumni', _id: alumniId },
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
      const engagement = (key: Types.ObjectId, who = staff) =>
        request(app)
          .get(path + '/engagement/' + key)
          .set('Authorization', token(who));
      await engagement(all, parent).expect(403);
      await engagement(scheduledId).expect(404);
      await engagement(alumniId).expect(200, { total: 0, read: 0, unread: 0 });
      await engagement(all).expect(200, { total: 3, read: 1, unread: 2 });
      await engagement(restricted).expect(200, {
        total: 1,
        read: 0,
        unread: 1,
      });
      await col('User').updateOne(
        { _id: student },
        { $set: { status: 'suspended' } },
      );
      await engagement(all).expect(200, { total: 2, read: 0, unread: 2 });
      await col('User').updateOne(
        { _id: student },
        { $set: { status: 'active' } },
      );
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
      const highlight = (
        key: unknown,
        field: string,
        value: boolean,
        who = staff,
      ) =>
        request(app)
          .patch('/api/content/notices/' + key + '/highlights')
          .set('Authorization', token(who))
          .send({ field, value });
      await highlight(all, 'pinned', true, parent).expect(403);
      await highlight(scheduledId, 'pinned', true).expect(409);
      await highlight(restricted, 'pinned', true).expect(200);
      await highlight(all, 'pinned', true).expect(200);
      await highlight(all, 'urgent', true).expect(200);
      expect((await get(student)).body.items[0]).toMatchObject({
        id: String(all),
        pinned: true,
        urgent: true,
        read: true,
      });
      expect((await get(student, { tab: 'unread' })).body.items).toHaveLength(
        20,
      );
      expect(
        (await request(app).get('/api/content/notices').expect(200)).body
          .notices[0]._id,
      ).toBe(String(all));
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
      await col('Notice').updateMany(
        { title: 'News', audience: 'public' },
        { $set: { pinned: true } },
      );
      const first = (await get(student, { tab: 'announcements' })).body.items;
      const more = (
        await get(student, {
          tab: 'announcements',
          before: first.at(-1).date,
          key: first.at(-1).id,
          pinned: '1',
        })
      ).body.items;
      expect(more).toHaveLength(3);
      expect(new Set([...first, ...more].map((i) => i.id)).size).toBe(23);
      await highlight(all, 'pinned', false).expect(200);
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
      const remind = (key: unknown, who = staff, maximum = 1) =>
        request(app)
          .post(path + '/engagement/' + key + '/remind')
          .set('Authorization', token(who))
          .send({ maximum });
      await remind(live._id, parent).expect(403);
      await remind(scheduledId).expect(404);
      await remind(all).expect(409);
      await remind(alumniId).expect(200, { sent: 0 });
      await remind(live._id).expect(200, { sent: 1 });
      await remind(live._id).expect(409);
      expect((await engagement(live._id)).body.remindedAt).toBeTruthy();
      await remind(all, staff, 3).expect(200, { sent: 2 });
      const reminders = await col('Notification')
        .find({ type: 'notice.reminder' })
        .toArray();
      expect(reminders.map((n) => String(n.recipientId)).sort()).toEqual(
        [parent, parent, staff].map(String).sort(),
      );
      expect(
        await col('AuditLog').countDocuments({ action: 'notice.reminded' }),
      ).toBe(2);
      const year = id(),
        a = id(),
        b = id(),
        child = id(),
        sibling = id();
      await col('SchoolYear').insertOne({ _id: year, status: 'active' });
      await col('Class').insertMany(
        [a, b].map((_id, i) => ({
          _id,
          schoolYearId: year,
          name: 'Primary 1' + (i ? 'B' : 'A'),
        })),
      );
      await col('Student').insertMany([
        { _id: child, userId: student, classId: a, enrollmentStatus: 'active' },
        { _id: sibling, userId: id(), classId: b, enrollmentStatus: 'active' },
      ]);
      await col('StudentGuardian').insertMany(
        [child, sibling].map((studentId) => ({
          studentId,
          guardianId: parent,
        })),
      );
      const bytes = Buffer.from('%PDF-1.4 test');
      const uploads = [
        { name: 'circular.pdf', data: bytes.toString('base64') },
      ];
      const upload = (data: string) =>
        request(app)
          .post(url)
          .set('Authorization', token(staff))
          .set('Content-Type', 'application/vnd.notice+json')
          .send(
            JSON.stringify({
              ...scheduled,
              intent: 'now',
              audience: 'public',
              uploads: [{ name: 'circular.pdf', data }],
            }),
          );
      await upload('dGVzdA==').expect(400);
      const published = (await upload(uploads[0].data).expect(201)).body.notice;
      expect(published.fileBytes).toBeUndefined();
      expect(published.files[0].size).toBe(bytes.length);
      const publicPath = url + '/' + published._id + '/files/0';
      expect((await request(app).get(publicPath).expect(200)).body).toEqual(
        bytes,
      );
      await col('Notice').updateOne(
        { _id: new Types.ObjectId(published._id) },
        { $set: { expiresAt: past } },
      );
      await request(app).get(publicPath).expect(404);
      const publishClass = (classIds: Types.ObjectId[], classTarget = 'both') =>
        request(app)
          .post(url)
          .set('Authorization', token(staff))
          .send({
            ...scheduled,
            uploads,
            title: 'Class event',
            intent: 'now',
            audience: 'classes',
            classIds,
            classTarget,
          });
      await publishClass([]).expect(400);
      await publishClass([id()]).expect(400);
      const family = (await publishClass([a, b]).expect(201)).body.notice;
      const file = (key: string, who: Types.ObjectId) =>
        request(app)
          .get(path + '/announcements/' + key + '/files/0')
          .set('Authorization', token(who));
      await request(app)
        .get(url + '/' + family._id + '/files/0')
        .expect(404);
      await file(family._id, student).expect(200);
      await file(family._id, parent).expect(200);
      await file(family._id, staff).expect(404);
      expect(family.classNames).toHaveLength(2);
      await engagement(family._id).expect(200, {
        total: 2,
        read: 0,
        unread: 2,
      });
      await mark('announcements', family._id).expect(200);
      await remind(family._id).expect(200, { sent: 1 });
      expect(
        await col('Notification').countDocuments({
          'data.noticeId': new Types.ObjectId(family._id),
          recipientId: parent,
        }),
      ).toBe(1);
      const other = (await publishClass([b]).expect(201)).body.notice;
      await file(other._id, student).expect(404);
      await mark('announcements', other._id).expect(404);
      const guardians = (await publishClass([a], 'parents').expect(201)).body
        .notice;
      await mark('announcements', guardians._id).expect(404);
      const pupils = (await publishClass([a], 'students').expect(201)).body
        .notice;
      await engagement(pupils._id).expect(200, {
        total: 1,
        read: 0,
        unread: 1,
      });
      expect(
        (await get(parent)).body.items.some(
          (item: { id: string }) => item.id === pupils._id,
        ),
      ).toBe(false);
      await col('Student').updateOne({ _id: child }, { $set: { classId: b } });
      await engagement(pupils._id).expect(200, {
        total: 0,
        read: 0,
        unread: 0,
      });
      await mark('announcements', pupils._id).expect(404);
      const ack = (key: unknown, who = student) =>
        request(app)
          .post(path + '/announcements/' + key + '/acknowledge')
          .set('Authorization', token(who))
          .send({ confirm: true });
      const required = (
        await request(app)
          .post(url)
          .set('Authorization', token(staff))
          .send({
            ...scheduled,
            intent: 'now',
            requireAcknowledgement: true,
            audience: 'classes',
            classTarget: 'both',
            classIds: [b],
          })
          .expect(201)
      ).body.notice;
      await ack(all).expect(404);
      await ack(required._id, staff).expect(404);
      await mark('all').expect(200);
      expect((await get(student, { tab: 'pending' })).body.items).toHaveLength(
        1,
      );
      expect((await engagement(required._id)).body).toMatchObject({
        read: 1,
        acknowledged: 0,
        pending: 2,
      });
      const reportPath =
        path + '/engagement/' + required._id + '/confirmations';
      const report = () =>
        request(app).get(reportPath).set('Authorization', token(staff));
      const send = (who = staff) =>
        request(app)
          .post(reportPath + '/remind')
          .set('Authorization', token(who))
          .send({ recipients: [student, parent, staff, parent] });
      await send(parent).expect(403);
      await request(app)
        .get(reportPath)
        .set('Authorization', token(parent))
        .expect(403);
      const rows = (await report().expect(200)).body.rows;
      expect(rows).toHaveLength(2);
      expect(rows.find((r: { name: string }) => r.name === 'Ada')).toEqual({
        name: 'Ada',
        id: String(student),
      });
      const receipt = (await ack(required._id).expect(200)).body;
      expect(receipt.acknowledgedAt).toBeTruthy();
      await ack(required._id).expect(200, receipt);
      expect((await get(student, { tab: 'pending' })).body.items).toHaveLength(
        0,
      );
      await send().expect(200, { sent: 1 });
      await send().expect(200, { sent: 0 });
      expect(
        (await get(parent, { tab: 'personal' })).body.items.some(
          (item: { category: string; date: string }) =>
            item.category === 'notice.confirmation' && !!item.date,
        ),
      ).toBe(true);
      const followups = await col('Notification')
        .find({ type: 'notice.confirmation' })
        .toArray();
      expect(followups.map((x) => String(x.recipientId))).toEqual([
        String(parent),
      ]);
      const updated = (await report()).body.rows;
      expect(
        updated.find((r: { id: string }) => r.id === String(student))
          .acknowledgedAt,
      ).toBeTruthy();
      expect(
        updated.find((r: { id: string }) => r.id === String(parent)).remindedAt,
      ).toBeTruthy();
      const dashboard = (who = staff) =>
        request(app)
          .get(path + '/communications')
          .set('Authorization', token(who));
      await dashboard(parent).expect(403);
      const dashboardRows = (await dashboard().expect(200)).body.rows;
      const row = dashboardRows.find(
        (n: { _id: string }) => n._id === required._id,
      );
      expect(row).toMatchObject({
        total: 2,
        read: 1,
        unread: 1,
        acknowledged: 1,
        pending: 1,
      });
      expect(row.body).toBeUndefined();
      expect(
        dashboardRows.some(
          (n: { _id: string }) => n._id === String(scheduledId),
        ),
      ).toBe(false);
      await ack(required._id, parent).expect(200);
      expect((await engagement(required._id)).body).toMatchObject({
        read: 2,
        acknowledged: 2,
        pending: 0,
      });
      await col('Notice').updateOne(
        { _id: new Types.ObjectId(required._id) },
        { $set: { expiresAt: past } },
      );
      await ack(required._id).expect(404);
      expect(
        (await dashboard()).body.rows.some(
          (n: { _id: string }) => n._id === required._id,
        ),
      ).toBe(false);
      await report().expect(404);
      await send().expect(404);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
