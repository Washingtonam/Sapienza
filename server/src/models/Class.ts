import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const classSchema = new Schema({
  name: { type: String, required: true, trim: true },
  section: String,
  plannedSubjects: [{type: Schema.Types.ObjectId, ref: "Subject"}],
  arm: String,
  structureKey: String,
  level: { type: String, required: true, trim: true },
  schoolYearId: { type: Schema.Types.ObjectId, ref: 'SchoolYear', required: true },
  classTeacherId: { type: Schema.Types.ObjectId, ref: 'Staff' }
}, { timestamps: true });

classSchema.index({ name: 1, schoolYearId: 1 }, { unique: true });
classSchema.index({ schoolYearId: 1, structureKey: 1 }, {
  unique: true, partialFilterExpression: { structureKey: { $type: 'string' } }
});
export const SchoolClass = model('Class', classSchema);
