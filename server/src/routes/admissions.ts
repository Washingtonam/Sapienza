import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { AdmissionsInquiry } from '../models/AdmissionsInquiry.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();

export const admissionsInquiryInput = z.object({
  parentName: z.string().trim().min(2).max(120),
  email: z.union([z.string().trim().email().max(254), z.literal('')]).optional(),
  phone: z.string().trim().max(40).optional(),
  yearOfEntry: z.string().trim().max(80).optional(),
  message: z.string().trim().min(10).max(2000)
}).strict().refine((value) => Boolean(value.email?.trim() || value.phone?.trim()), {
  message: 'Provide an email address or phone number so the school can reply',
  path: ['email']
});

const inquiryUpdateInput = z.object({
  status: z.enum(['new', 'contacted', 'closed']).optional(),
  note: z.string().trim().min(1).max(2000).optional()
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one inquiry update is required');

router.post('/inquiries', async (request, response, next) => {
  try {
    const input = admissionsInquiryInput.parse(request.body);
    const inquiry = await AdmissionsInquiry.create({
      parentName: input.parentName,
      email: input.email || undefined,
      phone: input.phone || undefined,
      yearOfEntry: input.yearOfEntry || undefined,
      message: input.message,
      events: [{ type: 'submitted' }]
    });
    await writeAuditLog({
      request,
      action: 'admissions.inquiry_submitted',
      entityType: 'AdmissionsInquiry',
      entityId: inquiry.id,
      after: { status: inquiry.status }
    });
    response.status(201).json({ inquiry: { _id: inquiry.id, status: inquiry.status } });
  } catch (error) { next(error); }
});

router.use(authenticate);

router.get('/inquiries', requirePermission('admissions:manage'), async (_request, response, next) => {
  try {
    const inquiries = await AdmissionsInquiry.find()
      .populate('events.actorId', 'firstName lastName')
      .sort({ updatedAt: -1 })
      .limit(200)
      .lean();
    response.json({ inquiries });
  } catch (error) { next(error); }
});

router.patch('/inquiries/:id', requirePermission('admissions:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const inquiryId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = inquiryUpdateInput.parse(request.body);
    const inquiry = await AdmissionsInquiry.findById(inquiryId);
    if (!inquiry) { response.status(404).json({ error: 'Admissions inquiry not found' }); return; }
    if (input.status === 'closed' && inquiry.status !== 'closed' && !input.note) {
      response.status(400).json({ error: 'A note is required when closing an inquiry' });
      return;
    }

    const beforeStatus = inquiry.status;
    const statusChanged = input.status !== undefined && input.status !== inquiry.status;
    if (statusChanged && input.status) inquiry.status = input.status;
    if (statusChanged) {
      inquiry.events.push({ type: 'status_changed', actorId: request.user!.id, status: inquiry.status, ...(input.note ? { note: input.note } : {}) });
    } else if (input.note) {
      inquiry.events.push({ type: 'note', actorId: request.user!.id, note: input.note });
    } else {
      response.status(400).json({ error: 'No inquiry changes were made' });
      return;
    }

    await inquiry.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'admissions.inquiry_updated',
      entityType: 'AdmissionsInquiry',
      entityId: inquiry.id,
      before: { status: beforeStatus },
      after: { status: inquiry.status }
    });
    await inquiry.populate('events.actorId', 'firstName lastName');
    response.json({ inquiry });
  } catch (error) { next(error); }
});

export default router;
