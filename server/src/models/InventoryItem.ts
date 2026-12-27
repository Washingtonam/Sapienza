import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const stockMovementSchema = new Schema({
  quantityChange: { type: Number, required: true },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, required: true, default: Date.now }
}, { _id: true });

const inventoryItemSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  assetTag: { type: String, trim: true, uppercase: true, sparse: true, unique: true },
  category: { type: String, required: true, trim: true, maxlength: 80 },
  itemType: { type: String, enum: ['asset', 'supply'], required: true },
  quantity: { type: Number, required: true, min: 0, default: 1 },
  unit: { type: String, required: true, trim: true, maxlength: 30, default: 'unit' },
  location: { type: String, required: true, trim: true, maxlength: 120 },
  condition: { type: String, enum: ['excellent', 'good', 'fair', 'poor', 'needs_repair'], default: 'good' },
  reorderLevel: { type: Number, min: 0, default: 0 },
  notes: { type: String, trim: true, maxlength: 1000 },
  active: { type: Boolean, default: true },
  movements: { type: [stockMovementSchema], default: [] }
}, { timestamps: true });

inventoryItemSchema.index({ name: 1 });
inventoryItemSchema.index({ category: 1, active: 1 });

export const InventoryItem = model('InventoryItem', inventoryItemSchema);
