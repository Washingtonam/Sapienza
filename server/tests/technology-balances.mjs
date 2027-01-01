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
const { default: imports } = await import('../dist/routes/finance.js');
const { syncDefaultRoles, Role } = await import('../dist/models/Role.js');
const { User } = await import('../dist/models/User.js');
const { createAccessToken } = await import('../dist/services/tokens.js');
await mongoose.connect(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 3000,
});
mongoose.set('transactionAsyncLocalStorage', true);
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
  const m = (name) => mongoose.model(name);
  const auth = 'Bearer ' + token;
  const get = async (path) =>
    (await api.get(path).set('Authorization', auth).expect(200)).body;
  const post = (path, data) =>
    api.post(path).set('Authorization', auth).send(data);
  const now = new Date();
  const year = await m('SchoolYear').create({
    name: 'A',
    startsAt: now,
    endsAt: now,
    status: 'active',
  });
  const term = await m('Term').create({
    name: 'First',
    order: 1,
    schoolYearId: year.id,
  });
  const group = await m('Class').create({
    name: 'Basic 1',
    level: 'Basic 1',
    schoolYearId: year.id,
  });
  const student = await m('Student').create({
    userId: user.id,
    admissionNumber: 'TEST1',
    admissionDate: now,
    classId: group.id,
  });
  async function original(name, t = term.id) {
    const fee = await m('FeeStructure').create({
      name,
      schoolYearId: year.id,
      termId: t,
      classId: group.id,
      totalAmount: 50000,
      dueDate: now,
    });
    return m('Invoice').create({
      studentId: student.id,
      feeStructureId: fee.id,
      amount: 50000,
      balance: 0,
      amountPaid: 50000,
      status: 'paid',
      approvalStatus: 'approved',
      dueDate: now,
    });
  }
  const old = await original('Tuition');
  await original('Extra');
  assert.equal((await get('/my-invoices')).pendingTechnology, 5000);
  const policy = mongoose.connection.db.collection('smsFinancialAgreements');
  const activate = (revision, frequency) =>
    policy.insertOne({
      subject: 'school-0001',
      revision,
      action: 'activate',
      terms: { frequency, feeKobo: 500000, commissionBps: 2000 },
    });
  await activate(1, 'term');
  const report = async () =>
    (await post('/remittances', { action: 'read' }).expect(200)).body;
  assert.equal((await report()).studentPending, 500000);
  assert.equal((await report()).earned, 0);
  assert.equal((await get('/my-invoices')).pendingTechnology, 5000);
  const gaps = (await get('/invoices?balances=1')).technologyBalances;
  assert.equal(gaps.invoiceIds.length, 1);
  const data = {
    invoiceIds: gaps.invoiceIds,
    termId: term.id,
    classId: group.id,
    revision: 1,
    amount: 5000,
    dueDate: '2099-01-01',
  };
  await post('/technology-balances', { ...data, amount: 10 }).expect(409);
  await post('/technology-balances', data).expect(201);
  await post('/technology-balances', data).expect(409);
  assert.equal((await get('/my-invoices')).pendingTechnology, 0);
  assert.equal((await report()).studentPending, 500000);
  assert.equal((await report()).missingCount, 0);
  assert.equal((await report()).earned, 0);
  const bill = await m('Invoice').findOne({ technologyFee: 5000 });
  assert.equal(bill.balance, 5000);
  assert.equal((await m('Invoice').findById(old.id)).balance, 0);
  const pay = (amount, expectedBalance) =>
    post('/payments/confirm', {
      invoiceId: bill.id,
      amount,
      expectedBalance,
      key: randomUUID(),
      provider: 'cash',
      approveInvoice: false,
    }).expect(201);
  await pay(2000, 5000);
  assert.equal((await report()).studentPending, 300000);
  assert.equal((await report()).earned, 160000);
  await pay(3000, 3000);
  assert.equal((await report()).studentPending, 0);
  assert.equal((await report()).earned, 400000);
  const term2 = await m('Term').create({
    name: 'Second',
    order: 2,
    schoolYearId: year.id,
  });
  const second = await original('Second term', term2.id);
  assert.equal((await get('/my-invoices')).pendingTechnology, 5000);
  await activate(2, 'session');
  assert.equal((await get('/my-invoices')).pendingTechnology, 0);
  await m('Payment').create({
    invoiceId: second.id,
    studentId: student.id,
    amount: 50000,
    provider: 'cash',
    approvalStatus: 'approved',
    status: 'successful',
    paidAt: now,
    transactionReference: randomUUID(),
  });
  const owner = supertest(
    express()
      .use(express.json())
      .use((await import('../dist/routes/agreements.js')).default),
  );
  const request = (action, revision, terms) =>
    owner
      .post('/')
      .send({
        action,
        code: 'STP001',
        revision,
        terms,
        confirm: terms ? undefined : true,
      })
      .expect(200);
  const { preset } = await import('../dist/services/technology-fee.js');
  await request('draft', 2, preset);
  assert.equal((await request('activate', 3)).body.updated, 1);
  const amended = () => m('Invoice').findById(second.id);
  assert.equal((await amended()).balance, 5000);
  assert.equal((await amended()).status, 'partial');
  assert.equal((await report()).earned, 400000);
  assert.equal((await report()).studentPending, 500000);
  assert.equal((await request('sync', 4)).body.updated, 0);
  await request('draft', 5, { ...preset, feeKobo: 600000 });
  assert.equal((await request('activate', 6)).body.updated, 2);
  assert.equal((await amended()).balance, 6000);
  assert.equal((await report()).earned, 400000);
  assert.equal((await report()).studentPending, 700000);
  await pay(1000, 1000);
  assert.equal((await report()).earned, 480000);
  assert.equal((await report()).studentPending, 600000);
  const path = '/fee-structures/change';
  const target = async (id) => ({
    id: String(id),
    updatedAt: (await m('FeeStructure').findById(id)).updatedAt.toISOString(),
  });
  const edit = {
    name: 'Tuition',
    category: 'General',
    items: [
      { name: 'Tuition', amount: 50000 },
      { name: 'PTA levy', amount: 2500 },
    ],
    dueDate: '2030-01-01',
  };
  const change = { targets: [await target(second.feeStructureId)], edit };
  const preview = (await post(path, change).expect(200)).body;
  assert.equal(preview.count, 1);
  assert.equal((await amended()).amount, 56000);
  await post(path, { ...change, confirm: preview.token }).expect(200);
  assert.equal((await amended()).balance, 8500);
  assert.equal((await amended()).amountPaid, 50000);
  assert.equal((await report()).earned, 480000);
  await post(path, { ...change, confirm: preview.token }).expect(409);
  const disposable = await original('Wrong fees');
  await m('Invoice').updateOne(
    { _id: disposable._id },
    { $set: { amountPaid: 0, balance: 50000, status: 'unpaid' } },
  );
  const clean = {
    targets: [await target(disposable.feeStructureId)],
    edit: null,
  };
  await post(path, {
    targets: [...clean.targets, await target(second.feeStructureId)],
    edit: null,
  }).expect(409);
  const deletion = (await post(path, clean).expect(200)).body;
  await post(path, { ...clean, confirm: deletion.token }).expect(200);
  assert.equal(await m('Invoice').findById(disposable.id), null);
  assert.equal(
    await m('FeeStructure').findById(disposable.feeStructureId),
    null,
  );
  await m('SchoolYear').updateOne({ _id: year.id }, { status: 'planned' });
  const invoiceIds = [];
  for (const admissionNumber of ['PAID1', 'PAID2']) {
    const pupil = await m('Student').create({
      userId: new mongoose.Types.ObjectId(),
      admissionNumber,
      admissionDate: now,
      classId: group.id,
    });
    const row = await m('Invoice').create({
      studentId: pupil.id,
      feeStructureId: old.feeStructureId,
      amount: 50000,
      amountPaid: 50000,
      balance: 0,
      status: 'paid',
      approvalStatus: 'approved',
      dueDate: now,
    });
    invoiceIds.push(row.id);
    await m('Payment').create({
      invoiceId: row.id,
      studentId: pupil.id,
      amount: 50000,
      provider: 'cash',
      approvalStatus: 'approved',
      status: 'successful',
      paidAt: now,
      transactionReference: randomUUID(),
    });
  }
  const apply = '/technology-balances/apply';
  const batch = { invoiceIds, revision: 7, amount: 6000 };
  assert.equal((await report()).unbilled, 1200000);
  await post(apply, { ...batch, amount: 100 }).expect(409);
  await post(apply, batch).expect(200);
  await post(apply, batch).expect(409);
  for (const id of invoiceIds) {
    const row = await m('Invoice').findById(id);
    assert.deepEqual(
      [row.amount, row.amountPaid, row.balance, row.status],
      [56000, 50000, 6000, 'partial'],
    );
  }
  assert.equal((await report()).unbilled, 0);
  assert.equal((await report()).earned, 480000);
  assert.equal((await report()).studentPending, 1800000);
  await post('/payments/confirm', {
    invoiceId: invoiceIds[0],
    amount: 6000,
    expectedBalance: 6000,
    key: randomUUID(),
    provider: 'cash',
    approveInvoice: false,
  }).expect(201);
  assert.equal((await report()).studentPending, 1200000);
  assert.equal((await report()).earned, 960000);
  console.log(
    'PASS two paid invoices, pending fee, idempotency and remittance after collection',
  );
  console.log('PASS fee edits, stale preview, protected payments and deletion');
  console.log(
    'PASS technology balances, agreement scope, invoice preservation and remittance',
  );
  const controls = supertest(
    express()
      .use(express.json())
      .use((await import('../dist/routes/data-management.js')).default),
  );
  const reset = (body) =>
    controls.post('/finance-reset').set('Authorization', auth).send(body);
  await reset({ scope: 'all' }).expect(403);
  process.env.SCHOOL_DATA_MODE = 'test';
  process.env.SMS_FINANCE_TEST_DATABASE = mongoose.connection.name;
  const before = await m('Invoice').countDocuments();
  const transfers = mongoose.connection.db.collection('smsRemittances');
  await transfers.insertMany([
    { subject: 'school-0001' },
    { subject: 'school-other' },
  ]);
  const resetPreview = (await reset({ scope: 'all' }).expect(200)).body;
  assert.equal(resetPreview.counts.invoices, before);
  await reset({
    scope: 'all',
    review: resetPreview.token,
    confirmation: 'wrong',
  }).expect(409);
  assert.equal(await m('Invoice').countDocuments(), before);
  await reset({
    scope: 'all',
    review: resetPreview.token,
    confirmation: resetPreview.phrase,
  }).expect(200);
  assert.equal(await m('Invoice').countDocuments(), 0);
  assert.equal(await transfers.countDocuments({ subject: 'school-other' }), 1);
  assert.equal(
    await mongoose.connection.db
      .collection('financeTestBackups')
      .countDocuments({ kind: 'invoices' }),
    before,
  );
  assert.ok(await policy.countDocuments());
  assert.ok(await m('Student').countDocuments());
  console.log(
    'PASS test database restriction, confirmation, backup and school isolation',
  );
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
