import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { Role } from '../models/Role.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { User } from '../models/User.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest, Permission } from '../types/auth.js';

const router = Router();
router.use(authenticate);

const ticketInput = z.object({
  category: z.enum(['suggestion', 'complaint', 'incident']),
  subject: z.string().trim().min(4).max(120),
  description: z.string().trim().min(10).max(5000),
  anonymous: z.boolean().default(false)
});

const ticketUpdateInput = z.object({
  status: z.enum(['new', 'under_review', 'resolved']).optional(),
  assignedTo: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  note: z.string().trim().min(1).max(2000).optional()
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one ticket update is required');

function requireAnyPermission(permissions: Permission[]) {
  return async (request: AuthenticatedRequest, response: import('express').Response, next: import('express').NextFunction) => {
    if (!request.user) { response.status(401).json({ error: 'Authentication required' }); return; }
    try {
      const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('permissions').lean();
      if (!roles.some((role) => permissions.some((permission) => role.permissions.includes(permission)))) {
        response.status(403).json({ error: 'Insufficient permissions' });
        return;
      }
      next();
    } catch (error) { next(error); }
  };
}

async function ticketPopulation(ticket: import('mongoose').Document) {
  await ticket.populate([
    { path: 'submitterId', select: 'firstName lastName', strictPopulate: false },
    { path: 'assignedTo', select: 'firstName lastName', strictPopulate: false },
    { path: 'events.actorId', select: 'firstName lastName', strictPopulate: false },
    { path: 'events.assigneeId', select: 'firstName lastName', strictPopulate: false }
  ]);
  return ticket;
}

router.post('/tickets', async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = ticketInput.parse(request.body);
    const ticket = await SupportTicket.create({
      ...input,
      submitterId: request.user!.id,
      events: [{ type: 'submitted', actorId: input.anonymous ? undefined : request.user!.id }]
    });
    response.status(201).json({ ticket: await ticketPopulation(ticket) });
  } catch (error) { next(error); }
});

router.get('/my-tickets', async (request: AuthenticatedRequest, response, next) => {
  try {
    const tickets = await SupportTicket.find({ submitterId: request.user!.id })
      .select('+submitterId')
      .populate('submitterId', 'firstName lastName')
      .populate('assignedTo', 'firstName lastName')
      .populate('events.actorId', 'firstName lastName')
      .populate('events.assigneeId', 'firstName lastName')
      .sort({ updatedAt: -1 })
      .limit(100);
    response.json({ tickets });
  } catch (error) { next(error); }
});

router.get('/assignees', requirePermission('support:manage'), async (_request, response, next) => {
  try {
    const roles = await Role.find({ permissions: { $in: ['support:manage', 'support:assigned'] } }).select('_id').lean();
    const users = await User.find({ roleIds: { $in: roles.map((role) => role._id) }, status: 'active' })
      .select('firstName lastName')
      .sort({ lastName: 1, firstName: 1 })
      .lean();
    response.json({ assignees: users.map((user) => ({ _id: String(user._id), firstName: user.firstName, lastName: user.lastName })) });
  } catch (error) { next(error); }
});

router.get('/tickets', requirePermission('support:manage'), async (request, response, next) => {
  try {
    const status = request.query.status;
    if (status !== undefined && !['new', 'under_review', 'resolved'].includes(String(status))) {
      response.status(400).json({ error: 'Invalid ticket status' });
      return;
    }
    const tickets = await SupportTicket.find(status ? { status } : {})
      .select('+submitterId')
      .populate('submitterId', 'firstName lastName')
      .populate('assignedTo', 'firstName lastName')
      .populate('events.actorId', 'firstName lastName')
      .populate('events.assigneeId', 'firstName lastName')
      .sort({ updatedAt: -1 })
      .limit(200);
    response.json({ tickets });
  } catch (error) { next(error); }
});

router.get('/assigned-tickets', requirePermission('support:assigned'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const tickets = await SupportTicket.find({ assignedTo: request.user!.id })
      .populate('submitterId', 'firstName lastName')
      .populate('assignedTo', 'firstName lastName')
      .populate('events.actorId', 'firstName lastName')
      .populate('events.assigneeId', 'firstName lastName')
      .sort({ updatedAt: -1 })
      .limit(100);
    response.json({ tickets });
  } catch (error) { next(error); }
});

router.patch('/tickets/:id', requireAnyPermission(['support:manage', 'support:assigned']), async (request: AuthenticatedRequest, response, next) => {
  try {
    const ticketId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = ticketUpdateInput.parse(request.body);
    const ticket = await SupportTicket.findById(ticketId).select('+submitterId');
    if (!ticket) { response.status(404).json({ error: 'Ticket not found' }); return; }

    const roles = await Role.find({ _id: { $in: request.user!.roleIds } }).select('permissions').lean();
    const canManage = roles.some((role) => role.permissions.includes('support:manage'));
    if (!canManage && String(ticket.assignedTo ?? '') !== request.user!.id) {
      response.status(403).json({ error: 'You can only update tickets assigned to you' });
      return;
    }
    if (!canManage && input.assignedTo !== undefined) {
      response.status(403).json({ error: 'Only support managers can reassign tickets' });
      return;
    }
    if (input.status === 'resolved' && ticket.status !== 'resolved' && !input.note?.trim()) {
      response.status(400).json({ error: 'A resolution note is required' });
      return;
    }

    const before = { status: ticket.status, assignedTo: ticket.assignedTo ? String(ticket.assignedTo) : null };
    const events: Array<{ type: 'assigned' | 'status_changed' | 'note'; actorId: string; status?: string; assigneeId?: string | null; message?: string }> = [];
    const assigneeChanged = input.assignedTo !== undefined && String(ticket.assignedTo ?? '') !== String(input.assignedTo ?? '');
    const statusChanged = input.status !== undefined && input.status !== ticket.status;

    if (assigneeChanged) {
      if (input.assignedTo) {
        const assignee = await User.findOne({ _id: input.assignedTo, status: 'active' }).select('roleIds');
        if (!assignee) { response.status(404).json({ error: 'Assignee not found' }); return; }
        const assigneeRoles = await Role.find({ _id: { $in: assignee.roleIds } }).select('permissions').lean();
        if (!assigneeRoles.some((role) => role.permissions.includes('support:manage') || role.permissions.includes('support:assigned'))) {
          response.status(400).json({ error: 'Assignee is not authorized to handle support tickets' });
          return;
        }
      }
      ticket.assignedTo = input.assignedTo ?? undefined;
      events.push({ type: 'assigned', actorId: request.user!.id, assigneeId: input.assignedTo ?? null, ...(!statusChanged && input.note ? { message: input.note } : {}) });
    }

    if (statusChanged && input.status) {
      events.push({ type: 'status_changed', actorId: request.user!.id, status: input.status, ...(input.note ? { message: input.note } : {}) });
      ticket.status = input.status;
    } else if (input.note && !assigneeChanged) {
      events.push({ type: 'note', actorId: request.user!.id, message: input.note });
    }

    if (!events.length) { response.status(400).json({ error: 'No ticket changes were made' }); return; }
    ticket.events.push(...events);
    await ticket.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'support.ticket_updated',
      entityType: 'SupportTicket',
      entityId: ticket.id,
      before,
      after: { status: ticket.status, assignedTo: ticket.assignedTo ? String(ticket.assignedTo) : null }
    });
    response.json({ ticket: await ticketPopulation(ticket) });
  } catch (error) { next(error); }
});

export default router;
