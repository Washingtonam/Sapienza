import { reprice } from '../services/reprice.js';
import type { Response, NextFunction } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../types/auth.js';
import { schoolConnection } from '../config/school.js';
import { technologyBalances } from '../services/technology-balances.js';
import { charge } from '../services/technology-fee.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { Invoice } from '../models/Invoice.js';
import { AuditLog } from '../models/AuditLog.js';

const id = z.string().regex(/^[a-f0-9]{24}$/);
const input = z
  .object({
    classId: id,
    termId: id,
    revision: z.number().int(),
    amount: z.number().positive(),
    invoiceIds: z.array(id).min(1).max(500),
    dueDate: z.string().date(),
  })
  .strict();
export async function issueTechnologyBalances(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const request = input.parse(req.body);
    const actorId = req.user!.id;
    const dueDate = new Date(request.dueDate + 'T00:00:00+01:00');
    if (
      request.dueDate <
      new Date(Date.now() + 3600000).toISOString().slice(0, 10)
    ) {
      res.status(400).json({ error: 'Choose today or a future due date.' });
      return;
    }
    const count = await schoolConnection().transaction(async (session) => {
      const snapshot = await technologyBalances();
      if (
        !snapshot ||
        snapshot.policy.revision !== request.revision ||
        snapshot.policy.amount !== request.amount
      )
        return 0;
      const { policy } = snapshot;
      const ids = new Set(request.invoiceIds);
      const rows = snapshot.rows.filter(
        (r) =>
          r.classId === request.classId &&
          r.termId === request.termId &&
          ids.has(r.invoiceId),
      );
      if (rows.length !== request.invoiceIds.length) return 0;
      const year = rows[0].year;
      const planKey = [
        'technology',
        year,
        request.termId,
        request.classId,
        policy.revision,
        request.dueDate,
      ].join(':');
      const schedule = await FeeStructure.findOneAndUpdate(
        { planKey },
        {
          $setOnInsert: {
            technologyOnly: true,
            name: 'Technology fee',
            category: 'Technology fee',
            schoolYearId: year,
            classId: request.classId,
            termId: request.termId,
            items: [{ name: 'Technology fee', amount: policy.amount }],
            totalAmount: policy.amount,
            dueDate,
          },
        },
        { session, new: true, upsert: true },
      );
      const invoices = await Invoice.insertMany(
        rows.map((r) => ({
          studentId: r.studentId,
          feeStructureId: schedule._id,
          dueDate,
          createdBy: actorId,
          reviewedBy: actorId,
          reviewedAt: new Date(),
          approvalStatus: 'approved',
          status: 'unpaid',
          amountPaid: 0,
          billingYear: year,
          billingTerm: r.termId,
          billingFrequency: policy.frequency,
          agreedFee: policy.amount,
          agreementRevision: policy.revision,
          ...charge(
            r.studentId,
            year,
            r.termId,
            policy.frequency,
            policy.amount,
            0,
          ),
        })),
        { session },
      );
      await AuditLog.insertMany(
        invoices.map((bill, i) => ({
          actorId,
          action: 'invoice.technology_issued',
          entityType: 'Invoice',
          entityId: String(bill._id),
          after: {
            sourceInvoice: rows[i].invoiceId,
            amount: policy.amount,
            revision: policy.revision,
            dueDate,
          },
        })),
        { session },
      );
      return invoices.length;
    });
    if (!count) {
      res.status(409).json({
        error:
          'The agreement or student balances changed. Refresh and review before issuing.',
      });
      return;
    }
    res.status(201).json({ count });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      res.status(409).json({
        error:
          'A fee was already billed. Refresh and review the remaining balances.',
      });
      return;
    }
    next(e);
  }
}

// Correct the original bill without turning a past tuition payment into revenue.
export async function applyTechnologyBalances(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const parsed = input
    .pick({ invoiceIds: true, revision: true, amount: true })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Review the selected invoices first.' });
    return;
  }
  const stale = new Error(
    'Balances changed. Refresh and review the remaining invoices.',
  );
  try {
    const count = await schoolConnection().transaction(async (session) => {
      const ids = new Set(parsed.data.invoiceIds);
      const snapshot = await technologyBalances();
      if (
        !snapshot ||
        snapshot.policy.revision !== parsed.data.revision ||
        snapshot.policy.amount !== parsed.data.amount ||
        snapshot.rows.filter((r) => ids.has(r.invoiceId)).length !==
          parsed.data.invoiceIds.length
      )
        throw stale;
      const { policy } = snapshot;
      const result = await reprice(
        session,
        policy.revision,
        {
          feeKobo: Math.round(policy.amount * 100),
          frequency: policy.frequency,
        },
        ids,
      );
      if (result.updated !== ids.size) throw stale;
      await AuditLog.insertMany(
        [...ids].map((entityId) => ({
          actorId: req.user!.id,
          action: 'invoice.technology_applied',
          entityType: 'Invoice',
          entityId,
          after: policy,
        })),
        { session },
      );
      return result.updated;
    });
    res.json({ count });
  } catch (e) {
    if (e === stale || (e as { code?: number }).code === 11000) {
      res.status(409).json({ error: stale.message });
      return;
    }
    next(e);
  }
}
