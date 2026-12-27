import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const maintenanceEventSchema = new Schema({
  action: { type: String, enum: ['submitted', 'status_changed', 'assigned', 'updated'], required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['submitted', 'approved', 'in_progress', 'completed', 'rejected'] },
  assigneeId: { type: Schema.Types.ObjectId, ref: 'User' },
  note: { type: String, trim: true, maxlength: 2000 },
  estimatedCost: { type: Number, min: 0 },
  actualCost: { type: Number, min: 0 },
  createdAt: { type: Date, required: true, default: Date.now }
}, { _id: true });

const maintenanceRequestSchema = new Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  location: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], required: true, default: 'normal' },
  status: { type: String, enum: ['submitted', 'approved', 'in_progress', 'completed', 'rejected'], required: true, default: 'submitted' },
  assetId: { type: Schema.Types.ObjectId, ref: 'InventoryItem' },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  estimatedCost: { type: Number, min: 0 },
  actualCost: { type: Number, min: 0 },
  events: { type: [maintenanceEventSchema], default: [] }
}, { timestamps: true });

maintenanceRequestSchema.index({ requestedBy: 1, createdAt: -1 });
maintenanceRequestSchema.index({ status: 1, priority: 1, updatedAt: -1 });
maintenanceRequestSchema.index({ assignedTo: 1, status: 1, updatedAt: -1 });

export const MaintenanceRequest = model('MaintenanceRequest', maintenanceRequestSchema);
