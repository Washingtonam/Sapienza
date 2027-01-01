import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const assignmentSchema = new Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
  classId: { type: Schema.Types.ObjectId, ref: 'Class', required: true },
  teacherId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueAt: { type: Date, required: true },
  questions: {type:[new Schema({questionText:String, options:[String], points:Number, type:String, topic:String},{_id:false})],default:undefined},
  answerKey:{type:[String],select:false,default:undefined},
  attachments: [{ name: String, url: String }],
  status: { type: String, enum: ['draft', 'published', 'closed'], default: 'draft' }
}, { timestamps: true });

export const Assignment = model('Assignment', assignmentSchema);
