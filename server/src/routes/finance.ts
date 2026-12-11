import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Student } from '../models/Student.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { ResultGateException } from '../models/ResultGateException.js';
import { ResultGatePolicy } from '../models/ResultGatePolicy.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { SchoolClass } from '../models/Class.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
const feeInput = z.object({ name: z.string().min(1), category: z.string().trim().min(1).default('General'), schoolYearId: z.string(), classId: z.string(), items: z.array(z.object({ name: z.string().min(1), amount: z.number().nonnegative() })).min(1), dueDate: z.coerce.date() });
const invoiceInput = z.object({ studentId: z.string(), feeStructureId: z.string() });
const paymentInput = z.object({ invoiceId: z.string(), amount: z.number().positive(), provider: z.string().min(1) });
const initializePaymentInput = z.object({ invoiceId: z.string(), amount: z.number().positive().optional() });
const verifyPaymentInput = z.object({ reference: z.string().min(1) });
const webhookInput = z.object({ transactionReference: z.string().min(1), status: z.enum(['successful', 'failed', 'refunded']), paidAt: z.coerce.date().optional(), metadata: z.unknown().optional() });
const resultGateRulesInput = z.array(z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('global'), minimumPaidPercent: z.number().min(0).max(100) }),
  z.object({ scope: z.literal('class'), classId: z.string().regex(/^[\da-f]{24}$/i), minimumPaidPercent: z.number().min(0).max(100) }),
  z.object({ scope: z.literal('category'), category: z.string().trim().min(1), minimumPaidPercent: z.number().min(0).max(100) }),
  z.object({ scope: z.literal('class_category'), classId: z.string().regex(/^[\da-f]{24}$/i), category: z.string().trim().min(1), minimumPaidPercent: z.number().min(0).max(100) })
])).superRefine((rules, context) => {
  const keys = rules.map((rule) => `${rule.scope}:${'classId' in rule ? rule.classId : ''}:${'category' in rule ? rule.category.toLowerCase() : ''}`);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Each result-gating scope can be configured only once' });
});
const gateExceptionInput = z.object({ studentId: z.string().regex(/^[\da-f]{24}$/i), schoolYearId: z.string().regex(/^[\da-f]{24}$/i), term: z.string().trim().min(1), reason: z.string().trim().min(5).max(1000) });

export function buildPaystackInitializationPayload({ reference, email, amount, callbackUrl }: { reference: string; email: string; amount: number; callbackUrl: string }) {
  return {
    email,
    amount,
    reference,
    callback_url: callbackUrl,
    currency: 'NGN'
  };
}

function verifyWebhookSignature(payload: string, signature: string | undefined) {
  if (!signature) return false;
  const expected = createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET).update(payload).digest('hex');
  const actualBuffer = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

async function accessibleStudentIds(userId: string) {
  const [owned, guardianships] = await Promise.all([Student.find({ userId }).select('_id').lean(), StudentGuardian.find({ guardianId: userId }).select('studentId').lean()]);
  return [...owned.map((student) => student._id), ...guardianships.map((link) => link.studentId)];
}

router.get('/result-gating', authenticate, requirePermission('finance:gating:manage'), async (_request, response, next) => {
  try {
    const policy = await ResultGatePolicy.findById('school-result-gating').lean();
    response.json({ rules: policy?.rules ?? [] });
  } catch (error) { next(error); }
});

router.put('/result-gating', authenticate, requirePermission('finance:gating:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const rules = resultGateRulesInput.parse(request.body.rules);
    for (const rule of rules) {
      if ('classId' in rule && !await SchoolClass.exists({ _id: rule.classId })) {
        response.status(400).json({ error: `Unknown class in ${rule.scope} rule` });
        return;
      }
    }
    const policy = await ResultGatePolicy.findOneAndUpdate(
      { _id: 'school-result-gating' },
      { $set: { rules, updatedBy: request.user!.id } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await writeAuditLog({ request, actorId: request.user!.id, action: 'result_gating.policy_updated', entityType: 'ResultGatePolicy', entityId: policy.id, after: { rules } });
    response.json({ rules: policy.rules });
  } catch (error) { next(error); }
});

router.get('/result-gating/exceptions', authenticate, requirePermission('finance:gating:manage'), async (_request, response, next) => {
  try {
    const exceptions = await ResultGateException.find().populate('studentId', 'admissionNumber userId').populate('schoolYearId', 'name').populate('grantedBy', 'firstName lastName').populate('revokedBy', 'firstName lastName').sort({ createdAt: -1 }).limit(200).lean();
    response.json({ exceptions });
  } catch (error) { next(error); }
});

router.post('/result-gating/exceptions', authenticate, requirePermission('finance:gating:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = gateExceptionInput.parse(request.body);
    const [student, schoolYear, term] = await Promise.all([
      Student.findById(input.studentId).select('_id'),
      SchoolYear.findById(input.schoolYearId).select('_id'),
      Term.findOne({ schoolYearId: input.schoolYearId, name: input.term }).select('_id')
    ]);
    if (!student || !schoolYear || !term) { response.status(404).json({ error: 'Student, school year, or configured term not found' }); return; }
    const previous = await ResultGateException.findOne({ studentId: input.studentId, schoolYearId: input.schoolYearId, term: input.term });
    if (previous && !previous.revokedAt) { response.status(409).json({ error: 'An active result-gating exception already exists for this student and term' }); return; }
    const exception = previous
      ? await ResultGateException.findByIdAndUpdate(previous._id, { $set: { reason: input.reason, grantedBy: request.user!.id }, $unset: { revokedAt: 1, revokedBy: 1 } }, { new: true, runValidators: true })
      : await ResultGateException.create({ ...input, grantedBy: request.user!.id });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'result_gating.exception_granted', entityType: 'ResultGateException', entityId: exception!.id, after: { studentId: input.studentId, schoolYearId: input.schoolYearId, term: input.term, reason: input.reason } });
    response.status(201).json({ exception });
  } catch (error) { next(error); }
});

router.delete('/result-gating/exceptions/:id', authenticate, requirePermission('finance:gating:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const exception = await ResultGateException.findById(request.params.id);
    if (!exception || exception.revokedAt) { response.status(404).json({ error: 'Active exception not found' }); return; }
    exception.revokedAt = new Date();
    exception.set('revokedBy', request.user!.id);
    await exception.save();
    await writeAuditLog({ request, actorId: request.user!.id, action: 'result_gating.exception_revoked', entityType: 'ResultGateException', entityId: exception.id, after: { studentId: String(exception.studentId), schoolYearId: String(exception.schoolYearId), term: exception.term, reason: exception.reason } });
    response.json({ exception });
  } catch (error) { next(error); }
});

router.get('/fee-structures', authenticate, requirePermission('finance:read'), async (_request, response, next) => {
  try { response.json({ feeStructures: await FeeStructure.find().populate('schoolYearId', 'name status').populate('classId', 'name level').sort({ createdAt: -1 }).lean() }); } catch (error) { next(error); }
});

router.get('/classes', authenticate, requirePermission('finance:read'), async (_request, response, next) => {
  try { response.json({ classes: await SchoolClass.find().populate('schoolYearId', 'name status').sort({ schoolYearId: -1, level: 1, name: 1 }).lean() }); } catch (error) { next(error); }
});

router.get('/students', authenticate, requirePermission('finance:read'), async (_request, response, next) => {
  try {
    const students = await Student.find({ enrollmentStatus: 'active' }).select('admissionNumber userId classId').populate('userId', 'firstName lastName').populate('classId', 'name level').sort({ admissionNumber: 1 }).lean();
    response.json({ students });
  } catch (error) { next(error); }
});

router.post('/fee-structures', authenticate, requirePermission('finance:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = feeInput.parse(request.body);
    const schoolClass = await SchoolClass.findById(input.classId).select('schoolYearId');
    if (!schoolClass) { response.status(404).json({ error: 'Class not found' }); return; }
    if (String(schoolClass.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'The selected class does not belong to this school year' }); return; }
    const totalAmount = input.items.reduce((total, item) => total + item.amount, 0);
    const feeStructure = await FeeStructure.create({ ...input, totalAmount });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'fee_structure.created', entityType: 'FeeStructure', entityId: feeStructure.id, after: feeStructure.toObject() });
    response.status(201).json({ feeStructure });
  } catch (error) { next(error); }
});

router.get('/invoices', authenticate, requirePermission('finance:read'), async (_request, response, next) => {
  try {
    const invoices = await Invoice.find().populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level' }] }).populate('feeStructureId', 'name totalAmount').sort({ dueDate: 1 }).lean();
    response.json({ invoices });
  } catch (error) { next(error); }
});

router.get('/payments', authenticate, requirePermission('finance:read'), async (_request, response, next) => {
  try {
    const payments = await Payment.find()
      .populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level' }] })
      .populate({ path: 'invoiceId', select: 'amount amountPaid balance status dueDate feeStructureId', populate: { path: 'feeStructureId', select: 'name' } })
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();
    response.json({ payments });
  } catch (error) { next(error); }
});

router.get('/my-invoices', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try { response.json({ invoices: await Invoice.find({ studentId: { $in: await accessibleStudentIds(request.user!.id) } }).populate('feeStructureId').sort({ dueDate: 1 }).lean() }); } catch (error) { next(error); }
});

router.post('/payments/initialize', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = initializePaymentInput.parse(request.body);
    const invoice = await Invoice.findById(input.invoiceId).populate({ path: 'studentId', select: 'userId' }).lean();
    if (!invoice) { response.status(404).json({ error: 'Invoice not found' }); return; }
    const permittedStudents = (await accessibleStudentIds(request.user!.id)).map(String);
    if (!permittedStudents.includes(String(invoice.studentId))) { response.status(403).json({ error: 'You cannot pay this invoice' }); return; }
    const amount = Math.round((input.amount ?? invoice.balance) * 100);
    if (amount <= 0 || amount > Math.round((invoice.balance ?? 0) * 100)) {
      response.status(400).json({ error: 'Payment amount exceeds the invoice balance' });
      return;
    }
    const reference = `SAPZ-${String(invoice._id)}-${Date.now()}`;
    const callbackUrl = new URL('/student/fees', env.CLIENT_ORIGIN).toString();
    const payment = await Payment.create({
      invoiceId: invoice._id,
      studentId: invoice.studentId,
      amount: Number((amount / 100).toFixed(2)),
      provider: 'paystack',
      transactionReference: reference,
      metadata: { callbackUrl, initiatedBy: request.user!.id }
    });

    if (!env.PAYSTACK_SECRET_KEY) {
      response.status(202).json({
        payment,
        authorizationUrl: null,
        publicKey: env.PAYSTACK_PUBLIC_KEY ?? null,
        email: request.user!.email,
        reference,
        message: 'Paystack is not configured yet. Add PAYSTACK_SECRET_KEY and PAYSTACK_PUBLIC_KEY to enable live payment checkout.'
      });
      return;
    }

    const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(buildPaystackInitializationPayload({
        reference,
        email: request.user!.email,
        amount,
        callbackUrl
      }))
    });

    const paystackData = await paystackResponse.json();
    if (!paystackResponse.ok || !paystackData?.data?.authorization_url) {
      throw new Error(paystackData?.message ?? 'Unable to initialize Paystack payment');
    }

    payment.metadata = {
      ...(payment.metadata ?? {}),
      authorizationUrl: paystackData.data.authorization_url,
      paystackData: paystackData.data
    };
    payment.status = 'pending';
    await payment.save();

    response.status(201).json({
      payment,
      authorizationUrl: paystackData.data.authorization_url,
      publicKey: env.PAYSTACK_PUBLIC_KEY ?? null,
      email: request.user!.email,
      reference
    });
  } catch (error) { next(error); }
});

router.post('/payments/verify', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = verifyPaymentInput.parse(request.body);
    const payment = await Payment.findOne({ transactionReference: input.reference });
    if (!payment) { response.status(404).json({ error: 'Payment not found' }); return; }
    if (!env.PAYSTACK_SECRET_KEY) {
      response.json({ payment, verified: false, status: payment.status, message: 'Paystack is not configured yet.' });
      return;
    }

    const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(input.reference)}`, {
      headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` }
    });
    const verifyData = await verifyResponse.json();
    if (!verifyResponse.ok || !verifyData?.data) {
      throw new Error(verifyData?.message ?? 'Unable to verify Paystack transaction');
    }

    const status = verifyData.data.status === 'success' ? 'successful' : verifyData.data.status === 'failed' ? 'failed' : 'pending';
    payment.status = status;
    payment.paidAt = status === 'successful' ? verifyData.data.paid_at ? new Date(verifyData.data.paid_at) : new Date() : undefined;
    payment.metadata = { ...(payment.metadata ?? {}), verifiedAt: new Date().toISOString(), gateway: verifyData.data.gateway, response: verifyData.data.gateway_response };
    await payment.save();

    if (status === 'successful') {
      const invoice = await Invoice.findById(payment.invoiceId);
      if (invoice) {
        invoice.amountPaid = Math.min(invoice.amount, invoice.amountPaid + payment.amount);
        invoice.balance = invoice.amount - invoice.amountPaid;
        invoice.status = invoice.balance === 0 ? 'paid' : invoice.amountPaid === 0 ? 'unpaid' : 'partial';
        await invoice.save();
      }
    }

    response.json({ payment, verified: true, status });
  } catch (error) { next(error); }
});

router.post('/invoices', authenticate, requirePermission('finance:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = invoiceInput.parse(request.body);
    const [feeStructure, student] = await Promise.all([
      FeeStructure.findById(input.feeStructureId).select('totalAmount dueDate classId'),
      Student.findById(input.studentId).select('classId enrollmentStatus')
    ]);
    if (!feeStructure || !student) { response.status(404).json({ error: 'Fee structure or student not found' }); return; }
    if (student.enrollmentStatus !== 'active' || String(student.classId) !== String(feeStructure.classId)) { response.status(400).json({ error: 'The selected student is not active in the fee structure class' }); return; }
    if (await Invoice.exists({ studentId: student._id, feeStructureId: feeStructure._id })) { response.status(409).json({ error: 'An invoice already exists for this student and fee structure' }); return; }
    const invoice = await Invoice.create({ ...input, amount: feeStructure.totalAmount, amountPaid: 0, balance: feeStructure.totalAmount, dueDate: feeStructure.dueDate });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'invoice.created', entityType: 'Invoice', entityId: invoice.id, after: invoice.toObject() });
    response.status(201).json({ invoice });
  } catch (error) { next(error); }
});

router.post('/payments', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = paymentInput.parse(request.body);
    const invoice = await Invoice.findById(input.invoiceId).select('studentId balance status');
    if (!invoice) { response.status(404).json({ error: 'Invoice not found' }); return; }
    const permittedStudents = (await accessibleStudentIds(request.user!.id)).map(String);
    if (!permittedStudents.includes(String(invoice.studentId))) { response.status(403).json({ error: 'You cannot pay this invoice' }); return; }
    if (invoice.status === 'paid' || input.amount > invoice.balance) { response.status(400).json({ error: 'Payment amount exceeds the invoice balance' }); return; }
    const transactionReference = `SAPIENZA-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const payment = await Payment.create({ invoiceId: invoice._id, studentId: invoice.studentId, amount: input.amount, provider: input.provider, transactionReference });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'payment.initiated', entityType: 'Payment', entityId: payment.id, after: { invoiceId: invoice.id, amount: input.amount, provider: input.provider, transactionReference } });
    response.status(201).json({ payment, message: 'Payment initiated. Await provider confirmation.' });
  } catch (error) { next(error); }
});

router.post('/webhooks/payment', async (request, response, next) => {
  try {
    const rawPayload = JSON.stringify(request.body);
    if (!verifyWebhookSignature(rawPayload, request.header('x-webhook-signature'))) { response.status(401).json({ error: 'Invalid webhook signature' }); return; }
    const input = webhookInput.parse(request.body);
    const payment = await Payment.findOne({ transactionReference: input.transactionReference });
    if (!payment) { response.status(404).json({ error: 'Payment not found' }); return; }
    if (payment.status === input.status) { response.json({ received: true, duplicate: true }); return; }
    const previousStatus = payment.status;
    payment.status = input.status;
    payment.paidAt = input.status === 'successful' ? input.paidAt ?? new Date() : undefined;
    payment.metadata = input.metadata;
    await payment.save();
    if (input.status === 'successful' || previousStatus === 'successful') {
      const invoice = await Invoice.findById(payment.invoiceId);
      if (invoice) {
        if (input.status === 'successful' && previousStatus !== 'successful') invoice.amountPaid = Math.min(invoice.amount, invoice.amountPaid + payment.amount);
        if (input.status === 'refunded' && previousStatus === 'successful') invoice.amountPaid = Math.max(0, invoice.amountPaid - payment.amount);
        invoice.balance = invoice.amount - invoice.amountPaid;
        invoice.status = invoice.balance === 0 ? 'paid' : invoice.amountPaid === 0 ? 'unpaid' : 'partial';
        await invoice.save();
      }
    }
    response.json({ received: true });
  } catch (error) { next(error); }
});

export default router;
