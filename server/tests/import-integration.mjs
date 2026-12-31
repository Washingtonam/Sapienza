// Run after build against an isolated local replica set on port 27181.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import express from 'express';
import supertest from 'supertest';
import { randomUUID } from 'node:crypto';
process.env.MONGODB_URI =
  'mongodb://127.0.0.1:27181/import_' +
  randomUUID().replaceAll('-', '') +
  '?replicaSet=importTest';
process.env.JWT_SECRET = randomUUID();
process.env.PAYMENT_WEBHOOK_SECRET = randomUUID();
const { default: imports, processRow } =
  await import('../dist/routes/imports.js');
const { syncDefaultRoles, Role } = await import('../dist/models/Role.js');
const { User } = await import('../dist/models/User.js');
const { createAccessToken } = await import('../dist/services/tokens.js');
await mongoose.connect(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 3000,
});
try {
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await syncDefaultRoles();
  const role = await Role.findOne({ name: 'super_admin' });
  const user = await User.create({
    email: 'admin@example.org',
    passwordHash: 'test',
    firstName: 'Demo',
    lastName: 'Admin',
    roleIds: [role._id],
  });
  const token = createAccessToken({
    id: user.id,
    email: user.email,
    roleIds: user.roleIds,
  });
  const app = express().use(express.json()).use(imports);
  const api = supertest(app);
  const post = async (path, body = {}) =>
    (
      await api
        .post('/students/' + path)
        .set('Authorization', 'Bearer ' + token)
        .send(body)
        .expect(200)
    ).body;
  const meta = { fingerprint: 'a'.repeat(64), total: 2, label: 'test' };
  const { _id } = await post('', meta);
  const year = new mongoose.Types.ObjectId();
  await mongoose
    .model('SchoolYear')
    .collection.insertOne({ _id: year, name: 'Test' });
  const add = async (name) =>
    (
      await mongoose.model(name).collection.insertOne({ schoolYearId: year })
    ).insertedId.toString();
  const body = {
    firstName: 'Jane',
    lastName: 'Test',
    classId: await add('Class'),
    termId: await add('Term'),
    schoolYearId: String(year),
    admissionDate: '2026-09-01',
  };
  await mongoose.model('FeeStructure').create({
    name: 'Tuition',
    classId: body.classId,
    schoolYearId: year,
    termId: body.termId,
    totalAmount: 5000,
    dueDate: new Date(),
  });
  const part = {
    start: 0,
    rows: [
      { rowNumber: 7, body },
      { rowNumber: 8, body: {} },
    ],
  };
  await post(_id + '/part', part);
  await post(_id + '/part', part);
  assert.equal(await processRow(), false);
  await post(_id + '/start');
  await Promise.all([processRow(), processRow()]);
  await processRow();
  const job = () => mongoose.model('RosterJob').findById(_id).lean();
  console.log(await job());
  assert.equal((await job()).done, 2);
  assert.equal((await job()).failed, 1);
  assert.equal((await post('', meta))._id, _id);
  await post(_id + '/retry');
  await processRow();
  assert.equal(await mongoose.model('StudentEnrollment').countDocuments(), 1);
  const { rows } = await post(_id + '/results', { start: 0 });
  assert.equal(rows[0][1], 'Created');
  assert.ok(rows[0][7]);
  assert.equal(rows[1][1], 'Failed');
  assert.equal(await mongoose.model('Invoice').countDocuments(), 1);
  assert.equal(await mongoose.model('Notification').countDocuments(), 2);
  const corrected = await post('', {
    ...meta,
    fingerprint: 'b'.repeat(64),
    total: 1,
  });
  await post(corrected._id + '/part', { start: 0, rows: [part.rows[0]] });
  await post(corrected._id + '/start');
  await processRow();
  assert.equal(await mongoose.model('Invoice').countDocuments(), 1);
  assert.equal(await mongoose.model('StudentEnrollment').countDocuments(), 1);
  // Simulate a crash after invoice creation, before the last row commits.
  const interrupted = await post('', {
    ...meta,
    fingerprint: 'c'.repeat(64),
    total: 1,
  });
  await post(interrupted._id + '/part', {
    start: 0,
    rows: [{ rowNumber: 9, body: { ...body, firstName: 'Chidi' } }],
  });
  await post(interrupted._id + '/start');
  const items = mongoose.model('RosterItem');
  const save = items.updateOne;
  items.updateOne = async () => {
    throw Error('simulated failure');
  };
  try {
    await processRow();
  } finally {
    items.updateOne = save;
  }
  assert.equal(
    (await mongoose.model('RosterJob').findById(interrupted._id)).status,
    'paused',
  );
  assert.equal(await mongoose.model('Invoice').countDocuments(), 1);
  assert.equal(await mongoose.model('StudentEnrollment').countDocuments(), 1);
  assert.equal(await User.countDocuments({ firstName: 'Chidi' }), 0);
  await post(interrupted._id + '/retry');
  await processRow();
  assert.equal(await mongoose.model('Invoice').countDocuments(), 2);
  assert.equal(await User.countDocuments({ firstName: 'Chidi' }), 1);

  const siblings = await post('', {
    ...meta,
    fingerprint: 'd'.repeat(64),
    total: 7,
  });
  const guardian = {
    firstName: 'Parent',
    lastName: 'Demo',
    email: 'parent@example.org',
    relationship: 'Mother',
  };
  const family = Array.from({ length: 7 }, (_, i) => ({
    rowNumber: i + 7,
    body: { ...body, firstName: 'Child' + i, ...(i < 2 ? { guardian } : {}) },
  }));
  await post(siblings._id + '/part', { start: 0, rows: family });
  await post(siblings._id + '/start');
  await Promise.all([processRow(), processRow()]);
  const jobs = mongoose.model('RosterJob');
  const checkpoint = await jobs.findById(siblings._id);
  assert.equal(checkpoint.done, 6);
  assert.equal(checkpoint.failed, 0);
  assert.equal(await User.countDocuments({ email: guardian.email }), 1);
  // Simulate an expired worker lease with stale progress.
  await jobs.updateOne(
    { _id: siblings._id },
    { $set: { done: 0, status: 'running', lease: new Date(0) } },
  );
  await processRow();
  assert.equal((await jobs.findById(siblings._id)).done, 7);
  assert.equal(await mongoose.model('Invoice').countDocuments(), 9);
  assert.equal(await mongoose.model('StudentEnrollment').countDocuments(), 9);
  const report = await post(siblings._id + '/results', { start: 0 });
  assert.equal(report.rows.filter((r) => r[9]).length, 1);
  for (const kind of ['staff', 'parents']) {
    const submit = async (path, body = {}) =>
      (
        await api
          .post('/' + kind + '/' + path)
          .set('Authorization', 'Bearer ' + token)
          .send(body)
          .expect(200)
      ).body;
    const j = await submit('', { ...meta, total: 1 });
    await submit(j._id + '/part', {
      start: 0,
      rows: [
        {
          rowNumber: 7,
          body: {
            firstName: 'Jane',
            lastName: 'Test',
            email: kind + '@example.org',
            ...(kind === 'staff'
              ? { roleName: 'teacher', jobTitle: 'Teacher' }
              : {}),
          },
        },
      ],
    });
    await submit(j._id + '/start');
    await processRow();
    assert.equal(
      (await submit(j._id + '/results', { start: 0 })).rows[0][1],
      'Created',
    );
  }
  console.log('PASS');
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
