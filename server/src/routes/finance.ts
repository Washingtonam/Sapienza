import { changeFees } from './fee-changes.js';
import {technologyBalances} from '../services/technology-balances.js';
import {applyTechnologyBalances,issueTechnologyBalances} from './technology-balances.js';
import {quickReceipt} from './quick-receipt.js';
import {createFeePlan} from './fee-planner.js';
import { paymentAlert } from '../services/school-alerts.js';
import { remittances } from './remittances.js';
import { activeFee, submitInvoice, approvalConflict } from '../services/technology-fee.js';
import { currentSchool, originalSchool } from '../config/school.js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { Student } from '../models/Student.js';
import { StudentEnrollment } from '../models/StudentEnrollment.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { Role } from '../models/Role.js';
import { ResultGateException } from '../models/ResultGateException.js';
import { ResultGatePolicy } from '../models/ResultGatePolicy.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { SchoolClass } from '../models/Class.js';
import { writeAuditLog } from '../services/audit.js';
import { getTeacherScope } from '../services/teacher-access.js';
import { canAccessInvoiceOptions, financePaymentStudentFilter, invoiceOptionsScope } from '../services/finance-access.js';
import { intersectStudentIds } from '../services/student-directory.js';
import type { AuthenticatedRequest, Permission } from '../types/auth.js';

const router = Router();
router.post('/remittances', authenticate, requirePermission('finance:manage'), remittances(false));
const feeInput = z.object({ name: z.string().min(1), category: z.string().trim().min(1).default('General'), schoolYearId: z.string(), termId: z.string(), classId: z.string(), items: z.array(z.object({ name: z.string().min(1), amount: z.number().nonnegative() })).min(1), dueDate: z.coerce.date() });
const invoiceInput = z.object({ studentId: z.string(), feeStructureId: z.string() });
const bulkInvoiceInput = z.object({ feeStructureId: z.string() });
const paymentInput = z.object({ invoiceId: z.string(), amount: z.number().positive(), provider: z.string().min(1) });
const offlinePaymentInput = z.object({ invoiceId: z.string(), amount: z.number().positive(), provider: z.enum(['cash', 'bank_transfer', 'other']) });
const profilePaymentInput = z.object({
  invoiceId: z.string().regex(/^[\da-f]{24}$/i),
  amount: z.number().positive(),
  provider: z.enum(['cash', 'bank_transfer', 'other']),
  paidAt: z.coerce.date(),
  transactionReference: z.string().trim().min(1).max(120).optional(),
  notes: z.string().trim().max(1000).optional()
});
const approvalInput = z.object({ status: z.enum(['approved', 'rejected']), reviewNote: z.string().trim().max(1000).optional() });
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

export function hasSuperAdminPaymentAccess(roleNames: string[]) {
  return roleNames.includes('super_admin');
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

async function invoiceClassScope(userId: string, roleIds: unknown[], permissionCeiling?: Permission[]) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('permissions').lean();
  const optionScope = invoiceOptionsScope(roles, permissionCeiling);
  if (optionScope === 'all') return null;
  if (optionScope === 'none') return [];
  const teacherScope = await getTeacherScope(userId);
  return [...new Set([...teacherScope.classTeacherClassIds, ...teacherScope.assignments.map((assignment) => assignment.classId)])];
}

async function requireInvoiceOptionsAccess(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  if (!request.user) { response.status(401).json({ error: 'Authentication required' }); return; }
  try {
    const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('permissions').lean();
    if (!canAccessInvoiceOptions(roles, request.user.permissionCeiling)) {
      response.status(403).json({ error: 'Insufficient permissions to view invoice options' });
      return;
    }
    next();
  } catch (error) { next(error); }
}

async function requireInvoiceCreator(request: AuthenticatedRequest, response: Response, next: NextFunction) {
  if (!request.user) { response.status(401).json({ error: 'Authentication required' }); return; }
  const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('permissions').lean();
  if (!roles.some((role) => role.permissions.includes('finance:manage') || role.permissions.includes('finance:invoice:submit'))) {
    response.status(403).json({ error: 'Insufficient permissions to create invoices' });
    return;
  }
  next();
}

async function canCreateInvoiceForClass(userId: string, roleIds: unknown[], classId: string) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('permissions').lean();
  if (roles.some((role) => role.permissions.includes('finance:manage'))) return true;
  const scope = await getTeacherScope(userId);
  return scope.classTeacherClassIds.includes(classId) || scope.assignments.some((assignment) => assignment.classId === classId);
}

router.get('/result-gating', authenticate, requirePermission('finance:gating:manage'), async (_request, response, next) => {
  try {
    const policy = await ResultGatePolicy.findById('school-result-gating').lean();
    response.json({ rules: policy?.rules ?? [] });
  } catch (error) { next(error); }
});

router.get('/invoice-options', authenticate, requireInvoiceOptionsAccess, async (request: AuthenticatedRequest, response, next) => {
  try {
    const classScope = await invoiceClassScope(request.user!.id, request.user!.roleIds, request.user!.permissionCeiling);
    const classFilter = classScope ? { _id: { $in: classScope } } : {};
    const classes = await SchoolClass.find(classFilter).populate('schoolYearId', 'name status').sort({ schoolYearId: -1, level: 1, name: 1 }).lean();
    const classIds = classes.map((schoolClass) => schoolClass._id);
    const schoolYearIds = [...new Set(classes.flatMap((schoolClass) => {
      const schoolYearId = schoolClass.schoolYearId;
      if (!schoolYearId) return [];
      return [String(typeof schoolYearId === 'object' ? schoolYearId._id : schoolYearId)];
    }))];
    const [feeStructuresForClasses, enrollments, terms] = await Promise.all([
      FeeStructure.find({ classId: { $in: classIds } }).populate('schoolYearId', 'name status').populate('termId', 'name order').populate('classId', 'name level section arm').sort({ createdAt: -1 }).lean(),
      StudentEnrollment.find({ classId: { $in: classIds } })
        .populate({ path: 'studentId', match: { enrollmentStatus: 'active' }, select: 'admissionNumber userId', populate: { path: 'userId', select: 'firstName lastName' } })
        .populate('classId', 'name level section arm')
        .populate('schoolYearId', 'name status')
        .populate('termId', 'name order')
        .sort({ createdAt: 1 })
        .lean(),
      Term.find({ schoolYearId: { $in: schoolYearIds } }).select('name schoolYearId order startsAt endsAt').sort({ schoolYearId: -1, order: 1 }).lean()
    ]);
    const byId = new Map(terms.map(t=>[String(t._id), t]));
    const roster = enrollments.filter(e=>e.studentId).flatMap(e=>[
      e, ...(e.additionalTerms??[]).flatMap(id=>{const term=byId.get(String(id));return term?[{...e,termId:term}]:[];})
    ]);
    const fee = await activeFee();
    response.json({ technologyFee: fee && { amount: fee.amount, frequency: fee.frequency }, classes, terms, feeStructures: feeStructuresForClasses.filter(f=>!f.technologyOnly), supplements:feeStructuresForClasses.filter(f=>f.technologyOnly), enrollments: roster });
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

router.get('/fee-structures', authenticate, requirePermission(['finance:read', 'finance:manage']), async (_request, response, next) => {
  try { response.json({ feeStructures: await FeeStructure.find({technologyOnly:{$ne:true}}).populate('schoolYearId', 'name status').populate('termId', 'name order').populate('classId', 'name level section arm').sort({ createdAt: -1 }).lean() }); } catch (error) { next(error); }
});

router.get('/classes', authenticate, requirePermission(['finance:read', 'finance:manage']), async (_request, response, next) => {
  try { response.json({ classes: await SchoolClass.find().populate('schoolYearId', 'name status').sort({ schoolYearId: -1, level: 1, name: 1 }).lean() }); } catch (error) { next(error); }
});

router.get('/students', authenticate, requirePermission(['finance:read', 'finance:manage']), async (_request, response, next) => {
  try {
    const students = await Student.find({ enrollmentStatus: 'active' }).select('admissionNumber userId classId').populate('userId', 'firstName lastName').populate('classId', 'name level section arm').sort({ admissionNumber: 1 }).lean();
    response.json({ students });
  } catch (error) { next(error); }
});

router.post('/fee-structures/change', authenticate, requirePermission('finance:manage'), requirePermission('finance:invoice:approve'), changeFees);
router.post('/fee-structures/plan', authenticate, requirePermission('finance:manage'), createFeePlan);
router.post('/fee-structures', authenticate, requirePermission('finance:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = feeInput.parse(request.body);
    if ([input.name, ...input.items.map(item => item.name)].some(name => /^technology\s*fees?$/i.test(name.trim())) && await activeFee()) {
      response.status(400).json({ error: 'The technology fee is added automatically. Remove it from the school charges.' });
      return;
    }
    const [schoolClass, term] = await Promise.all([
      SchoolClass.findById(input.classId).select('schoolYearId'),
      Term.findById(input.termId).select('schoolYearId')
    ]);
    if (!schoolClass || !term) { response.status(404).json({ error: 'Class or term not found' }); return; }
    if (String(schoolClass.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'The selected class does not belong to this school year' }); return; }
    if (String(term.schoolYearId) !== input.schoolYearId) { response.status(400).json({ error: 'The selected term does not belong to this school year' }); return; }
    const totalAmount = input.items.reduce((total, item) => total + item.amount, 0);
    const feeStructure = await FeeStructure.create({ ...input, totalAmount });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'fee_structure.created', entityType: 'FeeStructure', entityId: feeStructure.id, after: feeStructure.toObject() });
    response.status(201).json({ feeStructure });
  } catch (error) { next(error); }
});

router.post('/technology-balances/apply',authenticate,requirePermission('finance:manage'),requirePermission('finance:invoice:approve'),applyTechnologyBalances);
router.post('/technology-balances',authenticate,requirePermission('finance:manage'),requirePermission('finance:invoice:approve'),issueTechnologyBalances);

router.get('/invoices', authenticate, requirePermission(['finance:read', 'finance:manage']), async (request, response, next) => {
  try {
    const filter: Record<string, unknown> = {};
    const scopes: Array<string[] | undefined> = [];
    for (const key of ['studentId', 'classId'] as const) {
      const value = request.query[key];
      if (value === undefined) continue;
      if (typeof value !== 'string') { response.status(400).json({ error: `Invalid ${key}` }); return; }
      if (!/^[\da-f]{24}$/i.test(value)) { response.status(400).json({ error: `Invalid ${key}` }); return; }
      if (key === 'studentId') scopes.push([value]);
      else {
        const students = await Student.find({ classId: value }).select('_id').lean();
        scopes.push(students.map((student) => String(student._id)));
      }
    }
    const studentIds = intersectStudentIds(scopes);
    if (studentIds) filter.studentId = { $in: studentIds };
    const invoices = await Invoice.find(filter).populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level section arm' }] }).populate('feeStructureId', 'name totalAmount termId').populate('createdBy', 'firstName lastName').populate('reviewedBy', 'firstName lastName').sort({ dueDate: 1 }).lean();
    const missing=request.query.balances==='1'&&!studentIds?await technologyBalances():undefined;
    response.json({ invoices, technologyBalances:missing&&{...missing.policy,invoiceIds:missing.rows.map(r=>r.invoiceId)} });
  } catch (error) { next(error); }
});

router.get('/payments', authenticate, requirePermission(['finance:read', 'finance:manage']), async (request, response, next) => {
  try {
    const paged = request.query.paged === '1';
    const before = paged && request.query.before ? z.string().regex(/^[a-f0-9]{24}$/i).parse(request.query.before) : undefined;
    const payments = await Payment.find({...financePaymentStudentFilter(request.query.studentId), ...(before ? {_id:{$lt:before}} : {})})
      .populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level section arm' }] })
      .populate({ path: 'invoiceId', select: 'amount amountPaid balance status dueDate feeStructureId', populate: { path: 'feeStructureId', select: 'name' } })
      .sort(paged ? { _id: -1 } : { createdAt: -1 })
      .limit(500)
      .lean();
    response.json({ payments, next: paged && payments.length === 500 ? payments.at(-1)?._id : undefined });
  } catch (error) { next(error); }
});

router.get('/my-invoices', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const accessible=await accessibleStudentIds(request.user!.id);
    const pending=accessible.length?await technologyBalances(accessible.map(String)):undefined;
    response.json({
      pendingByInvoice:pending?Object.fromEntries(pending.rows.map(r=>[r.invoiceId,pending.policy.amount])):{},
      pendingTechnology:pending?pending.rows.length*pending.policy.amount:0,
      invoices: await Invoice.find({
        studentId: { $in: accessible },
        $or: [{ approvalStatus: 'approved' }, { approvalStatus: { $exists: false } }]
      }).populate('feeStructureId').sort({ dueDate: 1 }).lean()
    });
  } catch (error) { next(error); }
});

router.get('/my-invoice-submissions', authenticate, requirePermission('finance:invoice:submit'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const invoices = await Invoice.find({ createdBy: request.user!.id })
      .populate({ path: 'studentId', select: 'admissionNumber userId classId', populate: [{ path: 'userId', select: 'firstName lastName' }, { path: 'classId', select: 'name level section arm' }] })
      .populate({ path: 'feeStructureId', select: 'name totalAmount termId', populate: { path: 'termId', select: 'name' } })
      .sort({ createdAt: -1 })
      .lean();
    response.json({ invoices });
  } catch (error) { next(error); }
});

router.post('/payments/initialize', authenticate, async (request: AuthenticatedRequest, response, next) => {
  if (currentSchool() !== originalSchool) {
    response.status(503).json({error:'Payment provider not configured for this school'});
    return;
  }
  try {
    const input = initializePaymentInput.parse(request.body);
    const invoice = await Invoice.findById(input.invoiceId).populate({ path: 'studentId', select: 'userId' }).lean();
    if (!invoice) { response.status(404).json({ error: 'Invoice not found' }); return; }
    if (invoice.approvalStatus && invoice.approvalStatus !== 'approved') { response.status(409).json({ error: 'This invoice is waiting for approval' }); return; }
    const permittedStudents = (await accessibleStudentIds(request.user!.id)).map(String);
    if (!permittedStudents.includes(String(invoice.studentId))) { response.status(403).json({ error: 'You cannot pay this invoice' }); return; }
    const amount = Math.round((input.amount ?? invoice.balance) * 100);
    if (amount <= 0 || amount > Math.round((invoice.balance ?? 0) * 100)) {
      response.status(400).json({ error: 'Payment amount exceeds the invoice balance' });
      return;
    }
    const reference = `SAPZ-${String(invoice._id)}-${Date.now()}`;
    const callbackUrl = new URL('/student/fees', env.CLIENT_ORIGIN[0]).toString();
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
  if (currentSchool() !== originalSchool) {
    response.status(503).json({error:'Payment provider not configured for this school'});
    return;
  }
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
        await paymentAlert(payment);
      }
    }

    response.json({ payment, verified: true, status });
  } catch (error) { next(error); }
});

router.post('/invoices', authenticate, requireInvoiceCreator, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = invoiceInput.parse(request.body);
    const [feeStructure, student] = await Promise.all([
      FeeStructure.findOne({_id:input.feeStructureId,technologyOnly:{$ne:true}}).select('totalAmount dueDate classId schoolYearId termId'),
      Student.findById(input.studentId).select('classId enrollmentStatus')
    ]);
    if (!feeStructure || !student) { response.status(404).json({ error: 'Fee structure or student not found' }); return; }
    if (!await canCreateInvoiceForClass(request.user!.id, request.user!.roleIds, String(feeStructure.classId))) {
      response.status(403).json({ error: 'You can only create invoices for classes assigned to you' });
      return;
    }
    if (!feeStructure.termId) { response.status(400).json({ error: 'This fee structure is not linked to a term' }); return; }
    if (student.enrollmentStatus !== 'active' || !await StudentEnrollment.exists({
      studentId: student._id,
      classId: feeStructure.classId,
      schoolYearId: feeStructure.schoolYearId,
      $or:[{termId:feeStructure.termId},{additionalTerms:feeStructure.termId}]
    })) { response.status(400).json({ error: 'The selected student is not active in this class and school year' }); return; }
    if (await Invoice.exists({ studentId: student._id, feeStructureId: feeStructure._id })) { response.status(409).json({ error: 'An invoice already exists for this student and fee structure' }); return; }
    const invoice = await submitInvoice(feeStructure, await activeFee(), {
      ...input,
      amount: feeStructure.totalAmount,
      amountPaid: 0,
      balance: feeStructure.totalAmount,
      dueDate: feeStructure.dueDate,
      approvalStatus: 'pending',
      createdBy: request.user!.id
    });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'invoice.submitted', entityType: 'Invoice', entityId: invoice.id, after: { studentId: input.studentId, feeStructureId: input.feeStructureId, approvalStatus: invoice.approvalStatus } });
    response.status(201).json({ invoice: await Invoice.findById(invoice._id) });
  } catch (error) { next(error); }
});

router.post('/invoices/bulk', authenticate, requireInvoiceCreator, async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = bulkInvoiceInput.parse(request.body);
    const feeStructure = await FeeStructure.findOne({_id:input.feeStructureId,technologyOnly:{$ne:true}}).select('totalAmount dueDate classId schoolYearId termId');
    if (!feeStructure) { response.status(404).json({ error: 'Fee structure not found' }); return; }
    if (!feeStructure.termId) { response.status(400).json({ error: 'This fee structure is not linked to a term' }); return; }
    if (!await canCreateInvoiceForClass(request.user!.id, request.user!.roleIds, String(feeStructure.classId))) {
      response.status(403).json({ error: 'You can only create invoices for classes assigned to you' });
      return;
    }
    const enrollments = await StudentEnrollment.find({
      classId: feeStructure.classId,
      schoolYearId: feeStructure.schoolYearId,
      $or:[{termId:feeStructure.termId},{additionalTerms:feeStructure.termId}]
    }).populate({ path: 'studentId', match: { enrollmentStatus: 'active' }, select: '_id' }).lean();
    const studentIds = enrollments.flatMap((enrollment) => enrollment.studentId ? [enrollment.studentId._id] : []);
    if (studentIds.length > 1000) { response.status(413).json({ error: 'Bulk invoice generation is limited to 1,000 students at a time' }); return; }
    const existing = await Invoice.find({ feeStructureId: feeStructure._id, studentId: { $in: studentIds } }).select('studentId').lean();
    const existingStudentIds = new Set(existing.map((invoice) => String(invoice.studentId)));
    const policy = await activeFee();
    let createdCount = 0;
    let skippedCount = 0;
    for (const studentId of studentIds) {
      if (existingStudentIds.has(String(studentId))) { skippedCount += 1; continue; }
      await submitInvoice(feeStructure, policy, {
        studentId,
        feeStructureId: feeStructure._id,
        amount: feeStructure.totalAmount,
        amountPaid: 0,
        balance: feeStructure.totalAmount,
        dueDate: feeStructure.dueDate,
        approvalStatus: 'pending',
        createdBy: request.user!.id
      });
      createdCount += 1;
    }
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'invoice.bulk_submitted',
      entityType: 'FeeStructure',
      entityId: feeStructure.id,
      after: { createdCount, skippedCount, classId: String(feeStructure.classId), schoolYearId: String(feeStructure.schoolYearId), termId: String(feeStructure.termId) }
    });
    response.status(201).json({ createdCount, skippedCount, totalStudents: studentIds.length });
  } catch (error) { next(error); }
});

router.patch('/invoices/:id/approval', authenticate, requirePermission('finance:invoice:approve'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = approvalInput.parse(request.body);
    if (input.status === 'approved') {
      const conflict = await approvalConflict(String(request.params.id));
      if (conflict) { response.status(409).json({ error: conflict }); return; }
    }
    const invoice = await Invoice.findOneAndUpdate(
      { _id: request.params.id, approvalStatus: 'pending' },
      { ...(input.status === 'rejected' ? { $unset: { technologyKey: 1 } } : {}), $set: { approvalStatus: input.status, reviewedBy: request.user!.id, reviewedAt: new Date(), reviewNote: input.reviewNote } },
      { new: true, runValidators: true }
    );
    if (!invoice) {
      if (!await Invoice.exists({ _id: request.params.id })) { response.status(404).json({ error: 'Invoice not found' }); return; }
      response.status(409).json({ error: 'Only pending invoices can be approved or rejected' });
      return;
    }
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: `invoice.${input.status}`,
      entityType: 'Invoice',
      entityId: invoice.id,
      after: { approvalStatus: invoice.approvalStatus, hasReviewNote: Boolean(input.reviewNote) }
    });
    response.json({ invoice });
  } catch (error) { next(error); }
});

router.post('/payments', authenticate, async (request: AuthenticatedRequest, response, next) => {
  if (currentSchool() !== originalSchool) {
    response.status(503).json({error:'Payment provider not configured for this school'});
    return;
  }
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

router.post('/payments/confirm', authenticate, requirePermission('finance:manage'),
  requirePermission('finance:invoice:approve'), requirePermission('finance:payment:approve'), quickReceipt);

router.post('/payments/profile', authenticate, async (request: AuthenticatedRequest, response, next) => {
  try {
    const actorRoles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('name').lean();
    if (!hasSuperAdminPaymentAccess(actorRoles.map((role) => role.name))) { response.status(403).json({ error: 'Only Super Admins can record profile payments' }); return; }
    const input = profilePaymentInput.parse(request.body);
    const invoice = await Invoice.findById(input.invoiceId).select('studentId approvalStatus amount amountPaid balance status');
    if (!invoice) { response.status(404).json({ error: 'Invoice not found' }); return; }
    if (invoice.approvalStatus !== 'approved') { response.status(409).json({ error: 'Only approved invoices can receive a payment' }); return; }
    if (input.amount > invoice.balance) { response.status(400).json({ error: 'Payment amount exceeds the invoice balance' }); return; }

    const transactionReference = input.transactionReference || `PROFILE-${Date.now()}-${randomBytes(6).toString('hex').toUpperCase()}`;
    if (await Payment.exists({ transactionReference })) { response.status(409).json({ error: 'That payment reference has already been used' }); return; }
    const payment = await Payment.create({
      invoiceId: invoice._id,
      studentId: invoice.studentId,
      amount: input.amount,
      provider: input.provider,
      transactionReference,
      paidAt: input.paidAt,
      status: 'successful',
      approvalStatus: 'approved',
      recordedBy: request.user!.id,
      reviewedBy: request.user!.id,
      reviewedAt: new Date(),
      ...(input.notes ? { reviewNote: input.notes } : {})
    });
    const updatedInvoice = await Invoice.findOneAndUpdate({
      _id: invoice._id,
      approvalStatus: 'approved',
      balance: { $gte: input.amount }
    }, [
      { $set: { amountPaid: { $add: [{ $ifNull: ['$amountPaid', 0] }, input.amount] }, balance: { $subtract: ['$balance', input.amount] } } },
      { $set: { status: { $cond: [{ $eq: ['$balance', 0] }, 'paid', { $cond: [{ $eq: ['$amountPaid', 0] }, 'unpaid', 'partial'] }] } } }
    ], { new: true });
    if (!updatedInvoice) {
      await Payment.deleteOne({ _id: payment._id });
      response.status(409).json({ error: 'The invoice balance changed before this payment could be recorded. Refresh and try again.' });
      return;
    }

    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'payment.profile_recorded',
      entityType: 'Payment',
      entityId: payment.id,
      before: { invoiceAmountPaid: invoice.amountPaid, invoiceBalance: invoice.balance, invoiceStatus: invoice.status },
      after: {
        invoiceId: String(invoice._id),
        studentId: String(invoice.studentId),
        amount: input.amount,
        provider: input.provider,
        paidAt: input.paidAt,
        transactionReference,
        invoiceAmountPaid: updatedInvoice.amountPaid,
        invoiceBalance: updatedInvoice.balance,
        invoiceStatus: updatedInvoice.status,
        hasNotes: Boolean(input.notes)
      }
    });
    await paymentAlert(payment);
    response.status(201).json({
      payment: { _id: payment.id, amount: payment.amount, provider: payment.provider, transactionReference: payment.transactionReference, paidAt: payment.paidAt },
      invoice: { _id: String(updatedInvoice._id), amountPaid: updatedInvoice.amountPaid, balance: updatedInvoice.balance, status: updatedInvoice.status }
    });
  } catch (error) { next(error); }
});

router.post('/payments/offline', authenticate, requirePermission('finance:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = offlinePaymentInput.parse(request.body);
    const invoice = await Invoice.findById(input.invoiceId).select('studentId balance approvalStatus');
    if (!invoice) { response.status(404).json({ error: 'Invoice not found' }); return; }
    if (invoice.approvalStatus !== 'approved') { response.status(409).json({ error: 'Only approved invoices can receive an offline payment' }); return; }
    if (input.amount > invoice.balance) { response.status(400).json({ error: 'Payment amount exceeds the invoice balance' }); return; }
    const payment = await Payment.create({
      invoiceId: invoice._id,
      studentId: invoice.studentId,
      amount: input.amount,
      provider: input.provider,
      transactionReference: `OFFLINE-${Date.now()}-${randomBytes(6).toString('hex').toUpperCase()}`,
      status: 'pending',
      approvalStatus: 'pending',
      recordedBy: request.user!.id
    });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'payment.offline_submitted', entityType: 'Payment', entityId: payment.id, after: { invoiceId: String(invoice._id), amount: input.amount, provider: input.provider } });
    response.status(201).json({ payment });
  } catch (error) { next(error); }
});

router.patch('/payments/:id/approval', authenticate, requirePermission('finance:payment:approve'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = approvalInput.parse(request.body);
    const payment = await Payment.findOneAndUpdate(
      { _id: request.params.id, approvalStatus: 'pending', provider: { $in: ['cash', 'bank_transfer', 'other'] } },
      { $set: {
        approvalStatus: input.status,
        status: input.status === 'approved' ? 'successful' : 'failed',
        reviewedBy: request.user!.id,
        reviewedAt: new Date(),
        reviewNote: input.reviewNote,
        ...(input.status === 'approved' ? { paidAt: new Date() } : {})
      } },
      { new: true, runValidators: true }
    );
    if (!payment) {
      if (!await Payment.exists({ _id: request.params.id })) { response.status(404).json({ error: 'Payment not found' }); return; }
      response.status(409).json({ error: 'Only pending offline payments can be approved or rejected here' });
      return;
    }
    if (input.status === 'approved') {
      const invoice = await Invoice.findOneAndUpdate({
        _id: payment.invoiceId,
        approvalStatus: 'approved',
        balance: { $gte: payment.amount }
      }, [
        { $set: { amountPaid: { $add: [{ $ifNull: ['$amountPaid', 0] }, payment.amount] }, balance: { $subtract: ['$balance', payment.amount] } } },
        { $set: { status: { $cond: [{ $eq: ['$balance', 0] }, 'paid', { $cond: [{ $eq: ['$amountPaid', 0] }, 'unpaid', 'partial'] }] } } }
      ], { new: true });
      if (!invoice) {
        await Payment.updateOne(
          { _id: payment._id, approvalStatus: 'approved' },
          { $set: { approvalStatus: 'pending', status: 'pending' }, $unset: { reviewedBy: 1, reviewedAt: 1, reviewNote: 1, paidAt: 1 } }
        );
        response.status(409).json({ error: 'The invoice is no longer available for this payment amount' });
        return;
      }
    }
    await paymentAlert(payment);
    await writeAuditLog({ request, actorId: request.user!.id, action: `payment.offline_${input.status}`, entityType: 'Payment', entityId: payment.id, after: { approvalStatus: payment.approvalStatus, hasReviewNote: Boolean(input.reviewNote) } });
    response.json({ payment });
  } catch (error) { next(error); }
});

router.post('/webhooks/payment', async (request, response, next) => {
  if (currentSchool() !== originalSchool) {
    response.status(503).json({error:'Payment provider not configured for this school'});
    return;
  }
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
        await paymentAlert(payment);
      }
    }
    response.json({ received: true });
  } catch (error) { next(error); }
});

export default router;
