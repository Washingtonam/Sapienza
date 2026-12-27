import { randomUUID } from 'node:crypto';
import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const ticketEventSchema = new Schema({
  type: { type: String, enum: ['submitted', 'assigned', 'status_changed', 'note'], required: true },
  actorId: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['new', 'under_review', 'resolved'] },
  assigneeId: { type: Schema.Types.ObjectId, ref: 'User' },
  message: { type: String, trim: true }
}, { timestamps: true });

const supportTicketSchema = new Schema({
  ticketNumber: { type: String, required: true, unique: true, default: () => `SUP-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}` },
  submitterId: { type: Schema.Types.ObjectId, ref: 'User', required: true, select: false },
  anonymous: { type: Boolean, required: true, default: false },
  category: { type: String, enum: ['suggestion', 'complaint', 'incident'], required: true },
  subject: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  status: { type: String, enum: ['new', 'under_review', 'resolved'], required: true, default: 'new' },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User' },
  events: { type: [ticketEventSchema], default: [] }
}, {
  timestamps: true,
  toJSON: {
    transform: (_document, value) => {
      if (value.anonymous) Reflect.deleteProperty(value, 'submitterId');
      return value;
    }
  }
});

supportTicketSchema.index({ submitterId: 1, createdAt: -1 });
supportTicketSchema.index({ assignedTo: 1, status: 1, updatedAt: -1 });
supportTicketSchema.index({ status: 1, updatedAt: -1 });

export const SupportTicket = model('SupportTicket', supportTicketSchema);
