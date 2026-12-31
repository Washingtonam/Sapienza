import type { Response, NextFunction } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../types/auth.js';
import { schoolConnection } from '../config/school.js';
import { Role } from '../models/Role.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { approvalConflict } from '../services/technology-fee.js';
import { writeAuditLog } from '../services/audit.js';
import { paymentAlert } from '../services/school-alerts.js';

const receipt = z.object({
  invoiceId: z.string().regex(/^[a-f0-9]{24}$/i),
  expectedBalance: z.number().positive(),
  approveInvoice: z.boolean(),
  amount: z
    .number()
    .positive()
    .refine(
      (v) =>
        Number.isSafeInteger(Math.round(v * 100)) &&
        Math.round(v * 100) / 100 === v,
    ),
  provider: z.enum(['cash', 'bank_transfer', 'other']),
  key: z.string().uuid(),
  reference: z.string().trim().max(100).optional(),
});
class Conflict extends Error {}
export async function quickReceipt(
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
) {
  try {
    const actorId = request.user!.id;
    if (
      !(await Role.exists({
        _id: { $in: request.user!.roleIds },
        name: 'super_admin',
      }))
    ) {
      response
        .status(403)
        .json({
          error: 'Only a school super admin can confirm receipts directly.',
        });
      return;
    }
    const input = receipt.parse(request.body);
    const transactionReference = input.reference || 'RECEIPT-' + input.key;
    if (input.approveInvoice) {
      const conflict = await approvalConflict(input.invoiceId);
      if (conflict) throw new Conflict(conflict);
    }
    const payment = await schoolConnection().transaction(async (session) => {
      const invoice = await Invoice.findOne({
        _id: input.invoiceId,
        approvalStatus: input.approveInvoice ? 'pending' : 'approved',
        balance: input.expectedBalance,
      }).session(session);
      if (!invoice)
        throw new Conflict(
          'Invoice changed. Refresh and check the current balance.',
        );
      if (input.amount > invoice.balance)
        throw new Conflict('Amount exceeds the outstanding balance.');
      if (
        await Payment.exists({
          invoiceId: invoice._id,
          approvalStatus: 'pending',
        }).session(session)
      )
        throw new Conflict(
          'Review the pending receipt for this invoice first.',
        );
      const now = new Date();
      const before = {
        balance: invoice.balance,
        amountPaid: invoice.amountPaid,
      };
      if (input.approveInvoice) {
        invoice.set({
          approvalStatus: 'approved',
          reviewedBy: actorId,
          reviewedAt: now,
        });
        await writeAuditLog({
          request,
          actorId,
          action: 'invoice.approved',
          entityType: 'Invoice',
          entityId: invoice.id,
          after: { approvalStatus: 'approved' },
        });
      }
      invoice.balance =
        Math.round((invoice.balance - input.amount) * 100) / 100;
      invoice.amountPaid =
        Math.round((invoice.amountPaid + input.amount) * 100) / 100;
      invoice.status = invoice.balance === 0 ? 'paid' : 'partial';
      await invoice.save({ session });
      const [saved] = await Payment.create(
        [
          {
            invoiceId: invoice._id,
            studentId: invoice.studentId,
            amount: input.amount,
            provider: input.provider,
            transactionReference,
            status: 'successful',
            approvalStatus: 'approved',
            paidAt: now,
            recordedBy: actorId,
            reviewedBy: actorId,
            reviewedAt: now,
          },
        ],
        { session },
      );
      await writeAuditLog({
        request,
        actorId,
        action: 'payment.profile_recorded',
        entityType: 'Payment',
        entityId: saved.id,
        before,
        after: {
          invoiceId: invoice.id,
          studentId: String(invoice.studentId),
          amount: input.amount,
          provider: input.provider,
          transactionReference,
          invoiceBalance: invoice.balance,
          paidAt: now,
        },
      });
      return saved;
    });
    await paymentAlert(payment);
    response.status(201).json({ transactionReference });
  } catch (e) {
    if (e instanceof Conflict) {
      response.status(409).json({ error: e.message });
      return;
    }
    if ((e as { code?: number })?.code === 11000) {
      response
        .status(409)
        .json({
          error:
            'Payment reference already used. Check receipts before retrying.',
        });
      return;
    }
    next(e);
  }
}
