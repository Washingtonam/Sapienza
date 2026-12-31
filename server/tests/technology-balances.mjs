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
  assert.equal((await get('/my-invoices')).pendingTechnology, 0);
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
  await original('Second term', term2.id);
  assert.equal((await get('/my-invoices')).pendingTechnology, 5000);
  await activate(2, 'session');
  assert.equal((await get('/my-invoices')).pendingTechnology, 0);
  console.log(
    'PASS technology balances, agreement scope, invoice preservation and remittance',
  );
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
