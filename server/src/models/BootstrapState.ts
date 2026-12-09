import { Schema, model } from 'mongoose';

const bootstrapStateSchema = new Schema({
  _id: { type: String, required: true },
  claimedAt: { type: Date, required: true }
}, { versionKey: false });

export const BootstrapState = model('BootstrapState', bootstrapStateSchema);
