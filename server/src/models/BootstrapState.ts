import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const bootstrapStateSchema = new Schema({
  _id: { type: String, required: true },
  claimedAt: { type: Date, required: true }
}, { versionKey: false });

export const BootstrapState = model('BootstrapState', bootstrapStateSchema);
