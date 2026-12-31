import { createHash } from 'node:crypto';
import type { Response, NextFunction } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../types/auth.js';
import { schoolConnection } from '../config/school.js';
import { FeeStructure } from '../models/FeeStructure.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { AuditLog } from '../models/AuditLog.js';

const label = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .refine((n) => !/^technology\s*fees?$/i.test(n));
const schema = z
  .object({
    targets: z
      .array(
        z.object({
          id: z.string().regex(/^[a-f0-9]{24}$/),
          updatedAt: z.string().datetime(),
        }),
      )
      .min(1)
      .max(500),
    edit: z
      .object({
        name: label,
        category: z.string().trim().min(1).max(100),
        dueDate: z.string().date(),
        items: z
          .array(
            z.object({
              name: label,
              amount: z.number().nonnegative().max(1e9).multipleOf(0.01),
            }),
          )
          .min(1)
          .max(40),
      })
      .strict()
      .nullable(),
    confirm: z.string().length(64).optional(),
  })
  .strict();
class Conflict extends Error {}
const k = (n: number) => Math.round(n * 100);
export async function changeFees(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error:
          'Check names, dates and amounts. Technology fees are managed separately.',
      });
      return;
    }
    const { targets, edit, confirm } = parsed.data;
    const total = edit?.items.reduce((n, i) => n + k(i.amount), 0) ?? 0;
    if (edit && (!total || targets.length !== 1))
      throw new Conflict('Edit one fee structure with a positive total.');
    const result = await schoolConnection().transaction(async (session) => {
      const ids = targets.map((t) => t.id);
      const fees = await FeeStructure.find({
        _id: { $in: ids },
        technologyOnly: { $ne: true },
      })
        .session(session)
        .sort({ _id: 1 })
        .lean();
      const versions = new Map(targets.map((t) => [t.id, t.updatedAt]));
      if (
        fees.length !== ids.length ||
        fees.some(
          (f) => f.updatedAt?.toISOString() !== versions.get(String(f._id)),
        )
      )
        throw new Conflict('Fee structures changed. Refresh and try again.');
      const years = [...new Set(fees.map((f) => String(f.schoolYearId)))];
      if (
        (await SchoolYear.countDocuments({
          _id: { $in: years },
          status: { $in: ['active', 'planned'] },
        }).session(session)) !== years.length
      )
        throw new Conflict('Only active or planned sessions can be changed.');
      const filter = { feeStructureId: { $in: ids } };
      const bills = await Invoice.find(filter)
        .select('+technologyHistory +billingFrequency +agreementRevision')
        .sort({ _id: 1 })
        .session(session)
        .lean();
      const linked = { invoiceId: { $in: bills.map((b) => b._id) } };
      if (
        !edit &&
        (bills.some((b) => b.amountPaid > 0) ||
          (await Payment.exists(linked).session(session)))
      )
        throw new Conflict(
          'A selected structure has payment records. Edit it instead or deselect it before deleting.',
        );
      if (
        edit &&
        (await Payment.exists({
          ...linked,
          $or: [{ status: 'pending' }, { approvalStatus: 'pending' }],
        }).session(session))
      )
        throw new Conflict(
          'Resolve pending payments before changing invoices.',
        );
      if (!edit) {
        const carriers = bills.filter(
          (b) => b.technologyFee && b.approvalStatus !== 'rejected',
        );
        if (carriers.length) {
          const others = await FeeStructure.find({
            _id: { $nin: ids },
            schoolYearId: { $in: years },
          })
            .session(session)
            .lean();
          const byId = new Map(fees.map((f) => [String(f._id), f]));
          const reserved = new Set(
            carriers.map((b) => {
              const f = byId.get(String(b.feeStructureId))!;
              return [
                b.studentId,
                f.schoolYearId,
                b.billingFrequency === 'session' ? 'all' : f.termId,
              ].join('/');
            }),
          );
          const lookup = new Map(others.map((f) => [String(f._id), f]));
          const remaining = await Invoice.find({
            studentId: { $in: carriers.map((b) => b.studentId) },
            feeStructureId: { $in: others.map((f) => f._id) },
            approvalStatus: { $ne: 'rejected' },
          })
            .session(session)
            .lean();
          if (
            remaining.some((b) => {
              const f = lookup.get(String(b.feeStructureId))!;
              return ['all', f.termId].some((t) =>
                reserved.has([b.studentId, f.schoolYearId, t].join('/')),
              );
            })
          )
            throw new Conflict(
              'This would remove the technology fee from a student with other invoices. Edit the structure or select the related unpaid structures together.',
            );
        }
      }
      const dueDate = edit
        ? new Date(edit.dueDate + 'T23:59:59+01:00')
        : undefined;
      const updates = [];
      let reopened = 0;
      if (edit)
        for (const b of bills) {
          if (b.approvalStatus === 'rejected') continue;
          const fee = k(b.technologyFee ?? 0),
            paid = k(b.amountPaid),
            old = k(b.amount),
            amount = total + fee;
          if (old - fee !== k(fees[0].totalAmount))
            throw new Conflict(
              'An invoice has a different school charge. Review it before editing.',
            );
          if (amount < paid || (fee && paid && amount < old))
            throw new Conflict(
              'This reduction requires a payment or technology fee adjustment. No changes were made.',
            );
          if (paid === old && amount > old) reopened++;
          const history = (b.technologyHistory ?? []).map(
            ({ paid, total, fee, revision }) => ({
              paid,
              total,
              fee,
              revision,
            }),
          );
          if (fee && amount !== old && paid > (history.at(-1)?.paid ?? 0)) {
            history.push({
              paid,
              total: old,
              fee,
              revision: b.agreementRevision ?? 0,
            });
          }
          updates.push({
            updateOne: {
              filter: { _id: b._id },
              update: {
                $set: {
                  amount: amount / 100,
                  balance: (amount - paid) / 100,
                  status:
                    paid === amount ? 'paid' : paid ? 'partial' : 'unpaid',
                  dueDate,
                  technologyHistory: history,
                  updatedAt: new Date(),
                },
              },
            },
          });
        }
      const token = createHash('sha256')
        .update(JSON.stringify([targets, edit, bills]))
        .digest('hex');
      const summary = {
        token,
        count: edit ? updates.length : bills.length,
        reopened,
      };
      if (!confirm) return summary;
      if (confirm !== token)
        throw new Conflict(
          'Invoices changed. Review the new totals before confirming.',
        );
      if (edit) {
        await FeeStructure.updateOne(
          { _id: ids[0] },
          { $set: { ...edit, dueDate, totalAmount: total / 100 } },
          { session },
        );
        if (updates.length)
          await Invoice.collection.bulkWrite(updates, { session });
      } else {
        await Invoice.deleteMany(filter, { session });
        await FeeStructure.deleteMany({ _id: { $in: ids } }, { session });
      }
      await AuditLog.insertMany(
        fees.map((f) => ({
          actorId: req.user!.id,
          action: edit ? 'fee_structure.updated' : 'fee_structure.deleted',
          entityType: 'FeeStructure',
          entityId: String(f._id),
          before: f,
          after: { edit, invoices: summary.count, reopened },
        })),
        { session },
      );
      return summary;
    });
    res.json(result);
  } catch (e) {
    if (e instanceof Conflict) {
      res.status(409).json({ error: e.message });
      return;
    }
    next(e);
  }
}
