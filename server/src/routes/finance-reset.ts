import { createHmac } from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../types/auth.js';
import { schoolConnection, currentSchool } from '../config/school.js';
import { env } from '../config/env.js';

export function resetEnabled() {
  const name = schoolConnection().name;
  return (
    process.env.SCHOOL_DATA_MODE === 'test' &&
    process.env.NODE_ENV !== 'production' &&
    !!name &&
    process.env.SMS_FINANCE_TEST_DATABASE === name
  );
}
const input = z
  .object({
    scope: z.enum(['structures', 'invoices', 'payments', 'all']),
    review: z.string().optional(),
    confirmation: z.string().optional(),
  })
  .strict();
class Conflict extends Error {}
export async function financeReset(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!res.locals.root || !resetEnabled()) {
      res
        .status(403)
        .json({
          error:
            'Finance reset requires a dedicated test database and school super administrator.',
        });
      return;
    }
    const { scope, review, confirmation } = input.parse(req.body);
    const connection = schoolConnection(),
      db = connection.db!,
      subject = currentSchool().id;
    const result = await connection.transaction(async (session) => {
      const structures = db.collection(
        connection.model('FeeStructure').collection.name,
      );
      const invoices = db.collection(
        connection.model('Invoice').collection.name,
      );
      const payments = db.collection(
        connection.model('Payment').collection.name,
      );
      const remittances = mongoose.connection.db!.collection<{
        _id: string;
        subject: string;
      }>('smsRemittances');
      const snapshot = {
        structures: await structures
          .find({}, { session })
          .sort({ _id: 1 })
          .toArray(),
        invoices: await invoices
          .find({}, { session })
          .sort({ _id: 1 })
          .toArray(),
        payments: await payments
          .find({}, { session })
          .sort({ _id: 1 })
          .toArray(),
        remittances: await remittances
          .find({ subject }, { session })
          .sort({ _id: 1 })
          .toArray(),
      };
      const counts = Object.fromEntries(
        Object.entries(snapshot).map(([key, rows]) => [key, rows.length]),
      );
      if (scope === 'structures' && counts.invoices)
        throw new Conflict(
          'Reset invoices first or select all test finance records.',
        );
      if (
        scope === 'invoices' &&
        (counts.payments || snapshot.invoices.some((i) => i.amountPaid))
      )
        throw new Conflict(
          'Reset test payments first or select all test finance records.',
        );
      if (scope !== 'all' && counts.remittances)
        throw new Conflict(
          'Linked remittances require a full test finance reset.',
        );
      if (
        snapshot.payments.some(
          (p) => !['cash', 'bank_transfer', 'other'].includes(p.provider),
        )
      )
        throw new Conflict(
          'Online payment records require separate reconciliation. Reset blocked.',
        );
      const actorId = new mongoose.Types.ObjectId(req.user!.id);
      const token = createHmac('sha256', env.JWT_SECRET)
        .update(JSON.stringify([actorId, subject, scope, snapshot]))
        .digest('hex');
      const phrase =
        'RESET ' + currentSchool().code + ' ' + scope.toUpperCase();
      if (!review && !confirmation) return { counts, token, phrase };
      if (review !== token || confirmation !== phrase)
        throw new Conflict(
          'Review the current records and enter the exact confirmation.',
        );
      const batch = new mongoose.Types.ObjectId(),
        at = new Date();
      const backup = db.collection('financeTestBackups');
      for (const [kind, rows] of Object.entries(snapshot)) {
        if (rows.length)
          await backup.insertMany(
            rows.map((record) => ({
              batch,
              at,
              actorId,
              subject,
              kind,
              record,
            })),
            { session },
          );
      }
      if (scope === 'all')
        await remittances.deleteMany({ subject }, { session });
      if (scope === 'payments' || scope === 'all')
        await payments.deleteMany({}, { session });
      if (scope === 'payments')
        await invoices.updateMany(
          {},
          [
            {
              $set: {
                amountPaid: 0,
                balance: '$amount',
                status: { $cond: [{ $gt: ['$amount', 0] }, 'unpaid', 'paid'] },
                updatedAt: at,
              },
            },
            { $unset: 'technologyHistory' },
          ],
          { session },
        );
      if (scope === 'invoices' || scope === 'all')
        await invoices.deleteMany({}, { session });
      if (scope === 'structures' || scope === 'all')
        await structures.deleteMany({}, { session });
      await db
        .collection(connection.model('AuditLog').collection.name)
        .insertOne(
          {
            actorId,
            createdAt: at,
            action: 'finance.test_reset',
            entityType: 'FinanceBackup',
            entityId: String(batch),
            before: counts,
            after: { scope },
          },
          { session },
        );
      return { batch };
    });
    res.json(result);
  } catch (error) {
    if (error instanceof Conflict) {
      res.status(409).json({ error: error.message });
      return;
    }
    next(error);
  }
}
