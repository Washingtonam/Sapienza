import { Schema } from 'mongoose';
import { model } from '../config/school.js';

export function buildPublicNoticeQuery(now = new Date()) {
  return {
    audience: 'public',
    status: 'published',
    publishAt: { $lte: now },
    $or: [
      { expiresAt: { $exists: false } },
      { expiresAt: { $gt: now } }
    ]
  };
}

const noticeSchema = new Schema({
  pinned: Boolean,
  urgent: Boolean,
  requireAcknowledgement: Boolean,
  files: [{_id:false,name:{type:String,required:true},size:Number,mime:{type:String,required:true}}],
  fileBytes: {type:[Buffer],select:false,default:undefined},
  title: { type: String, required: true, trim: true },
  body: { type: String, required: true },
  category: { type: String, required: true, trim: true },
  audience: { type: String, enum: ['public', 'students', 'parents', 'staff', 'alumni', 'classes'], default: 'public' },
  classIds: [{type: Schema.Types.ObjectId,ref:'Class'}],
  classNames: [String],
  classTarget: {type:String,enum:['students','parents','both']},
  publishAt: { type: Date, required: true },
  expiresAt: Date,
  remindedAt: { type: Date, select: false },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

noticeSchema.index({ status: 1, publishAt: -1, expiresAt: 1 });
export const Notice = model('Notice', noticeSchema);
