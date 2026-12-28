import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  currentSchool,
  provisionScope,
  schools,
  withSchool,
} from '../config/school.js';
import { managedSchools } from '../services/directory.js';
import { allocations } from '../services/allocations.js';
import { balances, transferHistory } from './remittances.js';
import { Term } from '../models/Term.js';
import { SchoolYear } from '../models/SchoolYear.js';

const day = 86400000;
const lagosDay = (date: Date) => Math.floor((date.getTime() + 3600000) / day);

// A final statement covers the full final week. A later collection starts
// its own grace period. These are estimates until statements are issued.
export function pastGrace(
  start: Date | null | undefined,
  paid: Date,
  week: number,
  grace: number,
  now: Date,
) {
  if (
    !start ||
    !Number.isFinite(start.getTime()) ||
    !Number.isInteger(week) ||
    week < 1 ||
    !Number.isInteger(grace) ||
    grace < 0
  )
    return null;
  return (
    lagosDay(now) >
    Math.max(lagosDay(start) + week * 7 - 1, lagosDay(paid)) + grace
  );
}

async function summary() {
  const subject = currentSchool().id;
  const [years, terms, decision, { records }] = await Promise.all([
    SchoolYear.find().select('startsAt').lean(),
    Term.find().select('startsAt').lean(),
    mongoose.connection
      .db!.collection('smsFinancialAgreements')
      .findOne(
        { subject, action: { $in: ['activate', 'pause'] } },
        { sort: { revision: -1 }, projection: { action: 1 } },
      ),
    transferHistory(),
  ]);
  const starts = (dates: typeof terms | typeof years) =>
    new Map(dates.map((t) => [String(t._id), t.startsAt]));
  const calendars = { term: starts(terms), session: starts(years) };
  const now = new Date();
  let late = 0,
    undated = 0;
  const report = await allocations((amount, date, period, policy) => {
    const calendar =
      policy.frequency === 'session' ? calendars.session : calendars.term;
    const expired = pastGrace(
      calendar.get(period ?? ''),
      date,
      policy.finalWeek,
      policy.graceDays,
      now,
    );
    if (expired === null) undated += amount;
    else if (expired) late += amount;
  });
  const transfers = balances(records, report.platform);
  const pendingCount = records.filter((r) => r.status === 'pending').length;
  const { billed, fee, school, platform, invoices, exceptions } = report;
  return {
    billed,
    fee,
    school,
    platform,
    invoices,
    exceptions,
    ...transfers,
    pendingCount,
    agreement:
      decision?.action === 'activate'
        ? 'Active'
        : decision
          ? 'Paused'
          : 'Inactive',
    overdue: Math.max(0, late - transfers.confirmed - transfers.pending),
    undated: Math.min(
      undated,
      Math.max(
        0,
        report.platform -
          Math.max(late, transfers.confirmed + transfers.pending),
      ),
    ),
  };
}
const router = Router();
router.post('/', async (req, res, next) => {
  try {
    const { code } = z
      .object({ code: z.string().min(3).max(16) })
      .strict()
      .parse(req.body);
    const school = schools().find((s) => s.code === code);
    const suspended = managedSchools().find(
      (s) => s.code === code && !s.active,
    );
    res.set('Cache-Control', 'no-store');
    if (school) res.json(await withSchool(school.id, summary));
    else if (suspended) res.json(await provisionScope(suspended, summary));
    else res.status(404).json({ error: 'School unavailable.' });
  } catch (error) {
    next(error);
  }
});
export default router;
