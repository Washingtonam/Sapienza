import { Schema } from 'mongoose';
import { model } from '../config/school.js';

const aiUsageSchema = new Schema({
  requestId: { type: String, required: true, unique: true },
  deploymentId: { type: String, required: true, index: true },
  actorHash: { type: String, required: true },
  provider: { type: String, required: true },
  model: { type: String, required: true },
  intent: { type: String, required: true },
  status: { type: String, enum: ['completed', 'failed'], required: true },
  inputTokens: { type: Number, min: 0, default: 0 },
  outputTokens: { type: Number, min: 0, default: 0 },
  estimatedCostMicros: { type: Number, min: 0 },
  currency: { type: String, default: 'USD' },
  pricingVersion: { type: String, required: true },
  durationMs: { type: Number, min: 0, required: true }
}, { timestamps: true });

aiUsageSchema.index({ deploymentId: 1, createdAt: -1 });

const aiMonthlyBudgetSchema = new Schema({
  _id: { type: String, required: true },
  deploymentId: { type: String, required: true },
  month: { type: String, required: true },
  spentMicros: { type: Number, min: 0, default: 0 },
  reservedMicros: { type: Number, min: 0, default: 0 },
  usedRequests: { type: Number, min: 0, default: 0 },
  reservedRequests: { type: Number, min: 0, default: 0 }
}, { timestamps: true });

const aiUserQuotaSchema = new Schema({
  _id: { type: String, required: true },
  deploymentId: { type: String, required: true },
  actorHash: { type: String, required: true },
  day: { type: String, required: true },
  requestCount: { type: Number, min: 0, default: 0 },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

aiUserQuotaSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AIUsage = model('AIUsage', aiUsageSchema);
export const AIMonthlyBudget = model('AIMonthlyBudget', aiMonthlyBudgetSchema);
export const AIUserQuota = model('AIUserQuota', aiUserQuotaSchema);
