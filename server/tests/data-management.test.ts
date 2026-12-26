import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { app } from '../src/app.js';
import { createAccessToken } from '../src/services/tokens.js';

describe.skipIf(!process.env.RECORD_TEST_PORT)('record management on disposable local replica set', () => {
  const oid = () => new Types.ObjectId();
  const name = 'recovery_test_' + oid();
  const root = oid(),
    admin = oid(),
    user = oid(),
    student = oid(),
    teacher = oid(),
    staff = oid();
  const col = (n: string) => mongoose.model(n).collection;
  const url = '/api/admin/data-management';
  const post = (payload: object, as = root) =>
    request(app)
      .post(url)
      .set(
        'Authorization',
        'Bearer ' + createAccessToken({ id: String(as), email: 'user@example.org', roleIds: [] }),
      )
      .send(payload);
  const read = () =>
    request(app)
      .get(url)
      .set(
        'Authorization',
        'Bearer ' + createAccessToken({ id: String(root), email: 'user@example.org', roleIds: [] }),
      );
  const run = async (payload: object, as = root) => {
    const r = await post(payload, as).expect(200);
    expect(r.body.issues).toEqual([]);
    await post({ ...payload, review: r.body.review, confirmation: r.body.phrase }, as).expect(200);
  };
  beforeAll(async () => {
    await mongoose.connect(
      'mongodb://127.0.0.1:' + Number(process.env.RECORD_TEST_PORT) + '/' + name + '?directConnection=true',
    );
    for (const [uid, role] of [
      [root, 'super_admin'],
      [admin, 'admin'],
      [teacher, 'teacher'],
      [user, 'student'],
    ] as const) {
      const roleId = oid();
      await col('Role').insertOne({ _id: roleId, name: role, permissions: ['users:manage'] });
      await col('User').insertOne({
        _id: uid,
        email: role + '@example.org',
        firstName: role,
        lastName: 'Sample',
        roleIds: [roleId],
        passwordHash: 'never-return',
        status: 'active',
      });
    }
    await col('Student').insertOne({ _id: student, userId: user, admissionNumber: 'DEMO01' });
    await col('Staff').insertOne({ _id: staff, userId: teacher, employeeNumber: 'EMP01' });
    await col('Class').insertOne({ classTeacherId: staff, name: 'Test' });
    await col('AttendanceRecord').insertOne({ studentId: student });
  }, 30000);
  afterAll(async () => {
    if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  const selection = { users: [String(user), String(teacher)], action: 'archive' };
  it('protects administrators and restricts destructive actions', async () => {
    await post({ ...selection, users: [String(root)] }).expect(409);
    await post({ ...selection, action: 'delete' }, admin).expect(409);
    await post(selection, teacher).expect(403);
    await post(selection).set('x-office-mode', 'admin').expect(403);
  });
  it('rejects changed plans and mismatched confirmation', async () => {
    const r = await post(selection).expect(200);
    await post({ ...selection, review: r.body.review, confirmation: 'wrong' }).expect(409);
    await col('Student').updateOne({ _id: student }, { $set: { admissionNumber: 'DEMO02' } });
    await post({ ...selection, review: r.body.review, confirmation: r.body.phrase }).expect(409);
    expect(await col('Student').countDocuments()).toBe(1);
  });
  it('archives and restores linked profiles, sessions and class assignments together', async () => {
    await run(selection, admin);
    const list = await read();
    expect(list.text).not.toContain('never-return');
    const batch = list.body.batches[0]._id;
    expect(await col('Student').countDocuments()).toBe(0);
    expect(await col('AttendanceRecord').countDocuments()).toBe(0);
    expect((await col('Class').findOne({}))?.classTeacherId).toBeUndefined();
    await post({ action: 'purge', batch }).expect(409);
    await run({ action: 'restore', batch }, admin);
    expect((await col('Class').findOne({}))?.classTeacherId).toEqual(staff);
    expect(await col('AttendanceRecord').countDocuments()).toBe(1);
    expect((await col('User').findOne({ _id: user }))?.authVersion).toBe(1);
  });
  it('enforces test mode, recovery period, audit and payment safeguards', async () => {
    process.env.SCHOOL_DATA_MODE = 'live';
    const reset = { action: 'reset', groups: ['attendance'] };
    await post(reset).expect(409);
    process.env.SCHOOL_DATA_MODE = 'test';
    await run(reset);
    const batch = (await read()).body.batches[0]._id;
    await post({ action: 'purge', batch }).expect(409);
    await run({ action: 'restore', batch });
    await run({ action: 'delete', users: [String(user)] });
    const b = (await read()).body.batches[0]._id;
    await run({ action: 'restore', batch: b });
    await col('Invoice').insertOne({
      studentId: student,
      amount: 100,
      amountPaid: 100,
      status: 'paid',
      balance: 0,
    });
    expect((await post({ action: 'reset', users: [String(user)] })).body.issues.length).toBeGreaterThan(0);
    expect(await col('AuditLog').countDocuments()).toBe(6);
  });

  it('rolls the entire restore back when a class has been reassigned', async () => {
    await run({ action: 'delete', users: [String(teacher)] });
    const batch = (await read()).body.batches[0]._id;
    await col('Class').updateOne({}, { $set: { classTeacherId: oid() } });
    const req = { action: 'restore', batch };
    const r = await post(req).expect(200);
    await post({ ...req, review: r.body.review, confirmation: r.body.phrase }).expect(409);
    expect(await col('Staff').countDocuments()).toBe(0);
    expect(await col('User').countDocuments({ _id: teacher })).toBe(0);
    expect((await read()).body.batches).toHaveLength(1);
  });
  it('only allows a super admin to purge an eligible batch and keeps the audit event', async () => {
    const batch = (await read()).body.batches[0]._id;
    await mongoose.connection
      .db!.collection('schoolRecoveryBatches')
      .updateOne({ _id: new Types.ObjectId(batch) }, { $set: { purgeAfter: new Date(0) } });
    await post({ action: 'purge', batch }, admin).expect(409);
    await run({ action: 'purge', batch });
    expect((await read()).body.batches).toHaveLength(0);
    expect(await col('AuditLog').countDocuments({ action: 'records.purge' })).toBe(1);
  });
});
