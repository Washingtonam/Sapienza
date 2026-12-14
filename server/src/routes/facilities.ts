import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { MaintenanceRequest } from '../models/MaintenanceRequest.js';
import { Role } from '../models/Role.js';
import { User } from '../models/User.js';
import { canTransitionMaintenanceStatus } from '../services/maintenance.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);

const itemFields = z.object({
  name: z.string().trim().min(1).max(120),
  assetTag: z.string().trim().max(40).optional().transform((value) => value || undefined),
  category: z.string().trim().min(1).max(80),
  itemType: z.enum(['asset', 'supply']),
  quantity: z.number().finite().min(0).max(10000000),
  unit: z.string().trim().min(1).max(30),
  location: z.string().trim().min(1).max(120),
  condition: z.enum(['excellent', 'good', 'fair', 'poor', 'needs_repair']),
  reorderLevel: z.number().finite().min(0).max(10000000),
  notes: z.string().trim().max(1000).optional(),
  active: z.boolean().optional()
});

const createItemInput = itemFields.omit({ active: true });
const updateItemInput = itemFields.partial().strict().refine((value) => Object.keys(value).length > 0, 'At least one inventory field is required');

const stockAdjustmentInput = z.object({
  quantityChange: z.number().finite().min(-10000000).max(10000000).refine((value) => value !== 0, 'Quantity change cannot be zero'),
  reason: z.string().trim().min(3).max(500)
});

const requestInput = z.object({
  title: z.string().trim().min(4).max(120),
  category: z.string().trim().min(1).max(80),
  location: z.string().trim().min(1).max(120),
  description: z.string().trim().min(10).max(5000),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assetId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  estimatedCost: z.number().finite().min(0).max(100000000).optional()
});

const updateRequestInput = z.object({
  status: z.enum(['submitted', 'approved', 'in_progress', 'completed', 'rejected']).optional(),
  assignedTo: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  estimatedCost: z.number().finite().min(0).max(100000000).optional(),
  actualCost: z.number().finite().min(0).max(100000000).optional(),
  note: z.string().trim().min(1).max(2000).optional()
}).strict().refine((value) => Object.keys(value).length > 0, 'At least one request update is required');

const population = [
  { path: 'requestedBy', select: 'firstName lastName' },
  { path: 'assignedTo', select: 'firstName lastName' },
  { path: 'approvedBy', select: 'firstName lastName' },
  { path: 'assetId', select: 'name assetTag category location' },
  { path: 'events.actorId', select: 'firstName lastName' },
  { path: 'events.assigneeId', select: 'firstName lastName' }
];

router.get('/inventory/items', requirePermission(['inventory:read', 'inventory:manage']), async (_request, response, next) => {
  try {
    const items = await InventoryItem.find().sort({ active: -1, category: 1, name: 1 }).lean();
    response.json({ items });
  } catch (error) { next(error); }
});

router.post('/inventory/items', requirePermission('inventory:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = createItemInput.parse(request.body);
    const item = await InventoryItem.create({ ...input, movements: input.quantity > 0 ? [{ quantityChange: input.quantity, reason: 'Opening balance', actorId: request.user!.id }] : [] });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'inventory.item_created', entityType: 'InventoryItem', entityId: item.id, after: item.toObject() });
    response.status(201).json({ item });
  } catch (error) { next(error); }
});

router.patch('/inventory/items/:id', requirePermission('inventory:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const itemId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = updateItemInput.parse(request.body);
    const item = await InventoryItem.findById(itemId);
    if (!item) { response.status(404).json({ error: 'Inventory item not found' }); return; }
    const before = item.toObject();
    const updated = await InventoryItem.findByIdAndUpdate(itemId, { $set: input }, { new: true, runValidators: true });
    if (!updated) { response.status(404).json({ error: 'Inventory item not found' }); return; }
    await writeAuditLog({ request, actorId: request.user!.id, action: 'inventory.item_updated', entityType: 'InventoryItem', entityId: updated.id, before, after: updated.toObject() });
    response.json({ item: updated });
  } catch (error) { next(error); }
});

router.post('/inventory/items/:id/adjust', requirePermission('inventory:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const itemId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = stockAdjustmentInput.parse(request.body);
    const quantityChange = Math.round(input.quantityChange * 1000) / 1000;
    if (quantityChange === 0) { response.status(400).json({ error: 'Quantity change must be at least 0.001 in magnitude' }); return; }
    const before = await InventoryItem.findOne({ _id: itemId, active: true }).select('quantity').lean();
    if (!before) { response.status(404).json({ error: 'Active inventory item not found' }); return; }
    const item = await InventoryItem.findOneAndUpdate({
      _id: itemId,
      active: true,
      ...(quantityChange < 0 ? { quantity: { $gte: Math.abs(quantityChange) } } : {})
    }, {
      $inc: { quantity: quantityChange },
      $push: { movements: { quantityChange, reason: input.reason, actorId: request.user!.id, createdAt: new Date() } }
    }, { new: true, runValidators: true });
    if (!item) { response.status(409).json({ error: 'Adjustment would reduce stock below zero' }); return; }
    await writeAuditLog({ request, actorId: request.user!.id, action: 'inventory.stock_adjusted', entityType: 'InventoryItem', entityId: item.id, before: { quantity: before.quantity }, after: { quantity: item.quantity, quantityChange, reason: input.reason } });
    response.json({ item });
  } catch (error) { next(error); }
});

router.post('/maintenance/requests', requirePermission('maintenance:submit'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = requestInput.parse(request.body);
    if (input.assetId) {
      const asset = await InventoryItem.findOne({ _id: input.assetId, active: true }).select('_id');
      if (!asset) { response.status(404).json({ error: 'Active inventory item not found' }); return; }
    }
    const maintenanceRequest = await MaintenanceRequest.create({
      ...input,
      requestedBy: request.user!.id,
      status: 'submitted',
      events: [{ action: 'submitted', actorId: request.user!.id }]
    });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'maintenance.request_submitted', entityType: 'MaintenanceRequest', entityId: maintenanceRequest.id, after: maintenanceRequest.toObject() });
    await maintenanceRequest.populate(population);
    response.status(201).json({ request: maintenanceRequest });
  } catch (error) { next(error); }
});

router.get('/maintenance/requests/mine', requirePermission('maintenance:submit'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const requests = await MaintenanceRequest.find({ requestedBy: request.user!.id }).populate(population).sort({ updatedAt: -1 }).limit(100);
    response.json({ requests });
  } catch (error) { next(error); }
});

router.get('/maintenance/assignees', requirePermission('maintenance:manage'), async (_request, response, next) => {
  try {
    const roles = await Role.find({ permissions: 'maintenance:submit' }).select('_id').lean();
    const assignees = await User.find({ roleIds: { $in: roles.map((role) => role._id) }, status: 'active' })
      .select('firstName lastName')
      .sort({ lastName: 1, firstName: 1 })
      .lean();
    response.json({ assignees: assignees.map(({ _id, firstName, lastName }) => ({ _id: String(_id), firstName, lastName })) });
  } catch (error) { next(error); }
});

router.get('/maintenance/requests', requirePermission('maintenance:manage'), async (request, response, next) => {
  try {
    const status = request.query.status;
    if (status !== undefined && !['submitted', 'approved', 'in_progress', 'completed', 'rejected'].includes(String(status))) {
      response.status(400).json({ error: 'Invalid maintenance status' });
      return;
    }
    const requests = await MaintenanceRequest.find(status ? { status } : {}).populate(population).sort({ priority: -1, updatedAt: -1 }).limit(200);
    response.json({ requests });
  } catch (error) { next(error); }
});

router.patch('/maintenance/requests/:id', requirePermission('maintenance:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const requestId = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const input = updateRequestInput.parse(request.body);
    const maintenanceRequest = await MaintenanceRequest.findById(requestId);
    if (!maintenanceRequest) { response.status(404).json({ error: 'Maintenance request not found' }); return; }
    const currentStatus = maintenanceRequest.status as 'submitted' | 'approved' | 'in_progress' | 'completed' | 'rejected';
    if (currentStatus === 'completed' || currentStatus === 'rejected') {
      response.status(409).json({ error: 'Finalized maintenance requests cannot be changed' });
      return;
    }
    const nextStatus = input.status ?? currentStatus;
    const statusChanged = nextStatus !== currentStatus;
    if (statusChanged && !canTransitionMaintenanceStatus(currentStatus, nextStatus)) {
      response.status(409).json({ error: `Cannot change a ${currentStatus.replace('_', ' ')} request to ${nextStatus.replace('_', ' ')}` });
      return;
    }
    if (statusChanged && ['completed', 'rejected'].includes(nextStatus) && !input.note?.trim()) {
      response.status(400).json({ error: 'A note is required to complete or reject a request' });
      return;
    }
    if (input.actualCost !== undefined && nextStatus !== 'completed') {
      response.status(400).json({ error: 'Actual cost can only be recorded when completing a request' });
      return;
    }
    const assigneeChanged = input.assignedTo !== undefined && String(maintenanceRequest.assignedTo ?? '') !== String(input.assignedTo ?? '');
    if (assigneeChanged && input.assignedTo) {
      const assignee = await User.findOne({ _id: input.assignedTo, status: 'active' }).select('roleIds');
      if (!assignee) { response.status(404).json({ error: 'Assignee not found' }); return; }
      const assigneeRoles = await Role.find({ _id: { $in: assignee.roleIds } }).select('permissions').lean();
      if (!assigneeRoles.some((role) => role.permissions.includes('maintenance:submit'))) {
        response.status(400).json({ error: 'Assignee is not authorized to handle maintenance requests' });
        return;
      }
    }

    const before = {
      status: maintenanceRequest.status,
      assignedTo: maintenanceRequest.assignedTo ? String(maintenanceRequest.assignedTo) : null,
      estimatedCost: maintenanceRequest.estimatedCost,
      actualCost: maintenanceRequest.actualCost
    };
    const events: Array<{ action: 'status_changed' | 'assigned' | 'updated'; actorId: string; status?: string; assigneeId?: Types.ObjectId | null; note?: string; estimatedCost?: number; actualCost?: number }> = [];
    if (assigneeChanged) {
      maintenanceRequest.assignedTo = input.assignedTo ? new Types.ObjectId(input.assignedTo) : undefined;
      events.push({ action: 'assigned', actorId: request.user!.id, assigneeId: input.assignedTo ? new Types.ObjectId(input.assignedTo) : null, ...(input.note && !statusChanged ? { note: input.note } : {}) });
    }
    if (statusChanged) {
      maintenanceRequest.status = nextStatus;
      if (nextStatus === 'approved') maintenanceRequest.approvedBy = new Types.ObjectId(request.user!.id);
      events.push({ action: 'status_changed', actorId: request.user!.id, status: nextStatus, ...(input.note ? { note: input.note } : {}), ...(input.actualCost !== undefined ? { actualCost: input.actualCost } : {}) });
    } else if (input.note && !assigneeChanged) {
      events.push({ action: 'updated', actorId: request.user!.id, note: input.note, ...(input.actualCost !== undefined ? { actualCost: input.actualCost } : {}) });
    }
    if (input.estimatedCost !== undefined) maintenanceRequest.estimatedCost = input.estimatedCost;
    if (input.actualCost !== undefined) maintenanceRequest.actualCost = input.actualCost;
    const estimatedCostChanged = input.estimatedCost !== undefined && input.estimatedCost !== before.estimatedCost;
    if (estimatedCostChanged) {
      if (events.length) events[events.length - 1].estimatedCost = input.estimatedCost;
      else events.push({ action: 'updated', actorId: request.user!.id, estimatedCost: input.estimatedCost });
    }
    if (events.length === 0) { response.status(400).json({ error: 'No maintenance request changes were made' }); return; }
    maintenanceRequest.events.push(...events);
    await maintenanceRequest.save();
    await writeAuditLog({
      request,
      actorId: request.user!.id,
      action: 'maintenance.request_updated',
      entityType: 'MaintenanceRequest',
      entityId: maintenanceRequest.id,
      before,
      after: { status: maintenanceRequest.status, assignedTo: maintenanceRequest.assignedTo ? String(maintenanceRequest.assignedTo) : null, estimatedCost: maintenanceRequest.estimatedCost, actualCost: maintenanceRequest.actualCost }
    });
    await maintenanceRequest.populate(population);
    response.json({ request: maintenanceRequest });
  } catch (error) { next(error); }
});

export default router;
