import { Router } from 'express';
import { Schema, type ClientSession } from 'mongoose';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { model, schoolConnection } from '../config/school.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import { SchoolYear } from '../models/SchoolYear.js';
import { Term } from '../models/Term.js';
import { AuditLog } from '../models/AuditLog.js';

const Publication = model(
  'CalendarPublication',
  new Schema({
    name: String,
    items: [
      new Schema(
        {
          term: String,
          order: Number,
          kind: String,
          label: String,
          start: String,
          end: String,
        },
        { _id: false },
      ),
    ],
    publishedAt: Date,
  }),
);
const router = Router();
const active = { status: { $in: ['active', 'planned'] } };
const format = (d: Date) => d.toISOString().slice(0, 10);
const hash = (data: unknown) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex');
async function snapshot(id: string, session: ClientSession | null = null) {
  const year = await SchoolYear.findOne({ ...active, _id: id }).session(
    session,
  );
  if (!year) return null;
  const terms = await Term.find({ schoolYearId: id })
    .sort({ order: 1 })
    .session(session);
  const previous = await Publication.findById(id).session(session);
  const items = terms
    .flatMap((t) => {
      const info = { term: t.name, order: t.order };
      const dates = [];
      if (t.startsAt)
        dates.push({ kind: 'Resumption', start: format(t.startsAt) });
      if (t.endsAt) dates.push({ kind: 'Term ends', start: format(t.endsAt) });
      return [
        ...dates.map((d) => ({ ...info, ...d, end: d.start, label: '' })),
        ...(t.events ?? []).map((e) => ({
          ...info,
          kind: e.kind,
          start: e.start!,
          end: e.end!,
          label: e.label ?? '',
        })),
      ];
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  const data = { name: year.name, items };
  return {
    ...data,
    token: hash([data, previous?.publishedAt]),
    publishedAt: previous?.publishedAt,
  };
}
router.get('/published', async (_req, res, next) => {
  try {
    const years = await SchoolYear.find(active)
      .sort({ status: 1, startsAt: 1 })
      .select('_id');
    const calendars = await Publication.find({
      _id: { $in: years.map((y) => y._id) },
    }).lean();
    res
      .set('Cache-Control', 'private, no-store')
      .json({
        calendars: years.flatMap((y) =>
          calendars.filter((c) => String(c._id) === y.id),
        ),
      });
  } catch (e) {
    next(e);
  }
});
const id = z.string().regex(/^[a-f0-9]{24}$/);
router.get(
  '/preview/:id',
  requirePermission('academics:manage'),
  async (req, res, next) => {
    try {
      const data =
        id.safeParse(req.params.id).success && (await snapshot(String(req.params.id)));
      if (!data) {
        res.status(404).json({ error: 'Choose a planned or active session.' });
        return;
      }
      res.json(data);
    } catch (e) {
      next(e);
    }
  },
);
router.post(
  '/publish/:id',
  requirePermission('academics:manage'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({ publish: z.boolean(), token: z.string().length(64) })
        .safeParse(req.body);
      const key = String(req.params.id);
      if (!body.success || !id.safeParse(key).success) {
        res.status(400).json({ error: 'Check the calendar preview.' });
        return;
      }
      const { publish, token } = body.data;
      const saved = await schoolConnection().transaction(async (session) => {
        const data = await snapshot(key, session);
        if (!data || data.token !== token || (publish && !data.items.length))
          return false;
        if (publish)
          await Publication.findByIdAndUpdate(
            key,
            {
              $set: {
                name: data.name,
                items: data.items,
                publishedAt: new Date(),
              },
            },
            { session, upsert: true },
          );
        else await Publication.deleteOne({ _id: key }, { session });
        await AuditLog.create(
          [
            {
              actorId: req.user!.id,
              action: publish ? 'calendar.published' : 'calendar.withdrawn',
              entityType: 'SchoolYear',
              entityId: key,
              after: { count: data.items.length },
            },
          ],
          { session },
        );
        return true;
      });
      if (!saved) {
        res
          .status(409)
          .json({
            error:
              'Reload the preview and check the saved dates before continuing.',
          });
        return;
      }
      res.json({ success: true });
    } catch (e) {
      next(e);
    }
  },
);
export default router;
