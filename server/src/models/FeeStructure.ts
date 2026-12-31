import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const feeStructureSchema = new Schema({
  technologyOnly: Boolean,
  planKey: {type:String,unique:true,sparse:true},
  name: { type: String, required: true, trim: true },
  category: { type: String, required: true, trim: true, default: 'General' },
  schoolYearId: { type: Schema.Types.ObjectId, ref: 'SchoolYear', required: true },
  termId: { type: Schema.Types.ObjectId, ref: 'Term' },
  classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
  items: [{ name: { type: String, required: true }, amount: { type: Number, required: true, min: 0 } }],
  totalAmount: { type: Number, required: true, min: 0 },
  dueDate: { type: Date, required: true }
}, { timestamps: true });

export const FeeStructure = model('FeeStructure', feeStructureSchema);
