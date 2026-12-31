import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const invoiceSchema = new Schema({
  studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  feeStructureId: { type: Schema.Types.ObjectId, ref: 'FeeStructure', required: true },
  approvalStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'approved' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reviewNote: { type: String, trim: true, maxlength: 1000 },
  technologyFee: Number,
  technologyHistory: {type:[{_id:false, paid:Number,total:Number,fee:Number,revision:Number}],default:undefined,select:false},
  technologyKey: { type: String, select: false },
  billingYear: { type: String, select: false },
  billingTerm: { type: String, select: false },
  billingFrequency: { type: String, select: false },
  agreementRevision: { type: Number, select: false },
  agreedFee: { type: Number, select: false },
  amount: { type: Number, required: true, min: 0 },
  amountPaid: { type: Number, required: true, min: 0, default: 0 },
  balance: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['unpaid', 'partial', 'paid', 'overdue'], default: 'unpaid' },
  dueDate: { type: Date, required: true }
}, { timestamps: true });

invoiceSchema.index({ studentId: 1, feeStructureId: 1 }, { unique: true });
invoiceSchema.index({ technologyKey: 1 }, { unique: true, sparse: true });
export const Invoice = model('Invoice', invoiceSchema);
