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
  const Invoice = mongoose.model('Invoice'),
    Payment = mongoose.model('Payment');
  const make = () =>
    Invoice.create({
      studentId: new mongoose.Types.ObjectId(),
      feeStructureId: new mongoose.Types.ObjectId(),
      amount: 55000,
      technologyFee: 5000,
      balance: 55000,
      approvalStatus: 'pending',
      dueDate: new Date(),
    });
  const bill = await make();
  const data = {
    invoiceId: bill.id,
    key: randomUUID(),
    provider: 'cash',
    amount: 20000,
    expectedBalance: 55000,
    approveInvoice: true,
  };
  const post = (values = {}) =>
    api
      .post('/payments/confirm')
      .set('Authorization', 'Bearer ' + token)
      .send({ ...data, ...values });
  await post({ amount: 60000 }).expect(409);
  assert.equal((await Invoice.findById(bill.id)).approvalStatus, 'pending');
  const results = await Promise.all([post(), post()]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await Payment.countDocuments(), 1);
  assert.equal((await Invoice.findById(bill.id)).balance, 35000);
  const other = await make();
  await post({ invoiceId: other.id }).expect(409);
  assert.equal((await Invoice.findById(other.id)).approvalStatus, 'pending');
  await post({
    approveInvoice: false,
    key: randomUUID(),
    amount: 35000,
    expectedBalance: 35000,
  }).expect(201);
  assert.equal((await Invoice.findById(bill.id)).status, 'paid');
  assert.equal(
    await mongoose
      .model('AuditLog')
      .countDocuments({ action: 'invoice.approved' }),
    1,
  );
  const pending = await make();
  await Payment.create({
    invoiceId: pending.id,
    studentId: pending.studentId,
    amount: 5000,
    provider: 'cash',
    approvalStatus: 'pending',
    transactionReference: 'pending',
  });
  await post({ invoiceId: pending.id, key: randomUUID() }).expect(409);
  assert.equal((await Invoice.findById(pending.id)).approvalStatus, 'pending');
  await Payment.insertMany(
    Array.from({ length: 500 }, (_, i) => ({
      invoiceId: bill.id,
      studentId: bill.studentId,
      amount: 5,
      provider: 'cash',
      transactionReference: 'test-' + i,
    })),
  );
  const page = async (before = '') =>
    (
      await api
        .get('/payments?paged=1' + (before ? '&before=' + before : ''))
        .set('Authorization', 'Bearer ' + token)
        .expect(200)
    ).body;
  const first = await page(),
    second = await page(first.next);
  assert.equal(first.payments.length, 500);
  assert.equal(
    new Set([...first.payments, ...second.payments].map((p) => p._id)).size,
    503,
  );
  await User.updateOne(
    { _id: user.id },
    { roleIds: [(await Role.findOne({ name: 'bursar' }))._id] },
  );
  await post({ invoiceId: other.id, key: randomUUID() }).expect(403);
  console.log(
    'PASS receipt approval, partial, duplicate, rollback, balance and permissions',
  );
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
