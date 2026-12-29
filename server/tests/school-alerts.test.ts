import { it, expect, vi } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';
it.skipIf(!process.env.RECORD_TEST_PORT)(
  'delivers confirmed school events to eligible students and guardians once',
  async () => {
    const id = () => new Types.ObjectId();
    await mongoose.connect(
      'mongodb://127.0.0.1:' +
        Number(process.env.RECORD_TEST_PORT) +
        '/alerts_' +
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
        { _id: studentRole, name: 'student', permissions: [] },
        { _id: parentRole, name: 'parent', permissions: [] },
        { _id: teacherRole, name: 'teacher', permissions: [] },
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
      const kid = id(),
        group = id(),
        year = id(),
        invoice = id(),
        payment = id(),
        subject = id();
      await col('Role').updateOne(
        { _id: teacherRole },
        {
          $set: {
            permissions: [
              'finance:payment:approve',
              'records:manage',
              'records:schoolwide',
              'records:publish',
            ],
          },
        },
      );
      await col('Student').insertOne({
        _id: kid,
        userId: student,
        enrollmentStatus: 'active',
        admissionNumber: 'A1',
        classId: group,
      });
      await col('StudentGuardian').insertOne({
        studentId: kid,
        guardianId: parent,
      });
      await col('Class').insertOne({
        _id: group,
        name: 'Gold',
        schoolYearId: year,
      });
      await col('StudentEnrollment').insertOne({
        classId: group,
        schoolYearId: year,
        studentId: kid,
      });
      await col('Term').insertOne({
        name: 'First',
        schoolYearId: year,
        order: 1,
      });
      const post = (path: string, data: object) =>
        request(app)
          .post('/api/records/' + path)
          .set('Authorization', token(staff))
          .send(data);
      const alerts = (type: string) =>
        col('Notification').find({ type }).toArray();
      const assignment = {
        title: 'Essay',
        description: 'Task',
        dueAt: new Date(),
        classId: group,
        subjectId: subject,
      };
      await post('assignments', { ...assignment, status: 'draft' }).expect(201);
      expect(await alerts('assignment.published')).toHaveLength(0);
      await post('assignments', { ...assignment, status: 'published' }).expect(
        201,
      );
      expect(await alerts('assignment.published')).toHaveLength(2);
      for (let i = 0; i < 2; i++)
        await post('report-cards/' + kid + '/publish', {
          schoolYearId: year,
          term: 'First',
        }).expect(201);
      expect(await alerts('results.published')).toHaveLength(2);
      await col('Invoice').insertOne({
        _id: invoice,
        studentId: kid,
        approvalStatus: 'approved',
        balance: 5000,
        amount: 5000,
        amountPaid: 0,
      });
      await col('Payment').insertOne({
        _id: payment,
        studentId: kid,
        invoiceId: invoice,
        amount: 2000,
        approvalStatus: 'pending',
        provider: 'cash',
        status: 'pending',
      });
      const approve = () =>
        request(app)
          .patch('/api/finance/payments/' + payment + '/approval')
          .set('Authorization', token(staff))
          .send({ status: 'approved' });
      expect(await alerts('payment.confirmed')).toHaveLength(0);
      await approve().expect(200);
      await approve().expect(409);
      expect(await alerts('payment.confirmed')).toHaveLength(2);
      expect(
        await col('Notification').countDocuments({ recipientId: staff }),
      ).toBe(0);
      await col('AbsenceNotificationPolicy').insertOne({
        _id: 'absence-notifications',
        enabled: true,
        channels: { inApp: true },
      });
      const absent = (date: string) =>
        post('attendance', {
          classId: group,
          studentId: kid,
          date,
          status: 'absent',
        });
      await absent('2026-10-05').expect(201);
      expect(await alerts('attendance.absence_alert')).toHaveLength(0);
      await absent('2026-10-06').expect(201);
      await absent('2026-10-06').expect(200);
      expect(await alerts('attendance.absence_alert')).toHaveLength(2);
      const path = '/api/operations/inbox/preferences';
      const prefs = (who: Types.ObjectId) =>
        request(app).get(path).set('Authorization', token(who));
      const update = (
        who: Types.ObjectId,
        scope: string,
        muted: string[],
        revision = 0,
      ) =>
        request(app)
          .put(path + '/' + scope)
          .set('Authorization', token(who))
          .send({ revision, muted });
      expect((await prefs(parent).expect(200)).body).toMatchObject({
        personal: { revision: 0, muted: [] },
        school: { revision: 0, muted: [] },
        attendanceEnabled: true,
      });
      await update(parent, 'school', ['assignment']).expect(403);
      await update(parent, 'personal', ['bogus']).expect(400);
      await update(parent, 'personal', ['assignment', 'attendance']).expect(
        200,
      );
      await update(parent, 'personal', []).expect(409);
      expect((await prefs(student)).body.personal.muted).toEqual([]);
      const publish = () =>
        post('assignments', { ...assignment, status: 'published' }).expect(201);
      await publish();
      expect(await alerts('assignment.published')).toHaveLength(3);
      expect(
        await col('Notification').countDocuments({
          type: 'assignment.published',
          recipientId: parent,
        }),
      ).toBe(1);
      await post('attendance', {
        classId: group,
        studentId: kid,
        date: '2026-10-07',
        status: 'present',
      }).expect(201);
      await absent('2026-10-08').expect(201);
      await absent('2026-10-09').expect(201);
      expect(await alerts('attendance.absence_alert')).toHaveLength(3);
      expect(
        await col('Notification').countDocuments({
          type: 'attendance.absence_alert',
          recipientId: parent,
        }),
      ).toBe(1);
      await col('Role').updateOne(
        { _id: teacherRole },
        { $addToSet: { permissions: 'users:manage' } },
      );
      await update(staff, 'school', ['attendance']).expect(400);
      await update(staff, 'school', ['assignment']).expect(200);
      await update(parent, 'personal', [], 1).expect(200);
      await publish();
      expect(await alerts('assignment.published')).toHaveLength(3);
      await update(staff, 'school', [], 1).expect(200);
      await publish();
      expect(await alerts('assignment.published')).toHaveLength(5);
      expect(
        await col('AuditLog').countDocuments({
          action: 'notification_preferences.updated',
        }),
      ).toBe(2);
      const history = path + '/deliveries';
      await request(app)
        .get(history)
        .set('Authorization', token(parent))
        .expect(403);
      const write = vi
        .spyOn(mongoose.model('Notification'), 'bulkWrite')
        .mockRejectedValueOnce(new Error('offline'));
      try {
        await publish();
      } finally {
        write.mockRestore();
      }
      const failed = await request(app)
        .get(history + '?failed=1')
        .set('Authorization', token(staff))
        .expect(200);
      expect(failed.body).toHaveLength(1);
      const [row] = failed.body;
      expect(row).toMatchObject({
        status: 'failed',
        canRetry: true,
        attempts: 1,
      });
      expect(row.payload).toBeUndefined();
      const retry = (who: Types.ObjectId) =>
        request(app)
          .post(history + '/' + row._id + '/retry')
          .set('Authorization', token(who))
          .send({ attempts: 1 });
      await retry(parent).expect(403);
      await update(parent, 'personal', ['assignment'], 2).expect(200);
      await retry(staff).expect(200, { status: 'delivered' });
      await retry(staff).expect(409);
      expect(await alerts('assignment.published')).toHaveLength(6);
    } finally {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  },
);
