import { onboardingStatus } from './setup.js';
import financialSummary from './financial-summary.js';
import { remittances } from './remittances.js';
import { allocations } from '../services/allocations.js';
import agreements from './agreements.js';
import {
  registration,
  registerSchool,
  changeStatus,
  managedSchools,
} from '../services/directory.js';
import { z } from 'zod';
import ownerAuth from './owner-auth.js';
import { Router } from 'express';
import { multipleSchools, schools, withSchool } from '../config/school.js';
import { Student } from '../models/Student.js';
import { Staff } from '../models/Staff.js';
import { SchoolSettings } from '../models/SchoolSettings.js';

const router = Router();
router.get('/config', (_, res) => {
  res
    .set('Cache-Control', 'no-store')
    .json({ schoolCodeRequired: multipleSchools(), directoryVersion: 1, schoolSetup: true, dashboardVersion: 3, financialAgreements: true, technologyFees: true, paymentAllocations: true, remittances: true, financialDashboard: true, guidedOnboarding: true, rosterChecks: true, termRollover: true, roleReview: true, auditHistory: true, launchReview: true, classStructure: true, calendarTemplate: true, subjectLibrary: true, academicWizard: true, classAttendance: true, attendanceInsights: true, academicIntegration: true, sessionPreparation: true, academicReadiness: true, weeklyTimetable: true, timetablePublishing: true, schoolCalendar: true, notificationCentre: true, automatedAlerts: true, communicationsDashboard: true, confirmationReports: true, noticeAcknowledgements: true, noticeHighlights: true, noticeFiles: true, classNotices: true, noticeReminders: true, noticeEngagement: true, scheduledNotices: true, alertDeliveries: true, alertPreferences: true });
});

router.use(ownerAuth);
router.post('/onboarding', async (req,res,next)=>{
 try {
 const {code}=z.object({code:z.string().regex(/^[A-Z0-9]{3,16}$/)}).strict().parse(req.body);
 const school=schools().find(s=>s.code===code);
 if(!school){res.status(404).json({error:'School unavailable.'});return;}
 res.set('Cache-Control','no-store').json(await withSchool(school.id,onboardingStatus));
 } catch(e){next(e)}
});
router.use('/financial-summary',financialSummary);
router.post('/remittances', remittances(true));
router.post('/allocations', async (req, res, next) => {
  try {
    const { code } = z.object({ code: z.string().min(3).max(16) }).strict().parse(req.body);
    const school = schools().find(s => s.code === code);
    if (!school) { res.status(404).json({ error: 'School unavailable.' }); return; }
    res.set('Cache-Control', 'no-store').json(await withSchool(school.id, allocations));
  } catch (error) { next(error); }
});
router.use('/agreements',agreements);
router.post('/schools', async (req, res, next) => {
  try {
    const input = registration.parse(req.body);
    if (!(await registerSchool(input))) {
      res
        .status(409)
        .json({ error: 'School code already reserved or directory full.' });
      return;
    }
    res.status(201).json({ code: input.code });
  } catch (error) {
    next(error);
  }
});
router.post('/status', async (req, res, next) => {
  try {
    const { code, active } = z
      .object({
        code: z.string().regex(/^[A-Z0-9]{3,16}$/),
        active: z.boolean(),
      })
      .strict()
      .parse(req.body);
    if (!(await changeStatus(code, active))) {
      res
        .status(409)
        .json({
          error: 'School unavailable or its status has already changed.',
        });
      return;
    }
    res.json({ code, active });
  } catch (error) {
    next(error);
  }
});
router.post('/overview', async (_req, res, next) => {
  try {
    const managed = managedSchools();
    const rows = await Promise.all(
      schools().map((s) =>
        withSchool(s.id, async () => {
          const [settings, students, staff] = await Promise.all([
            SchoolSettings.findOne({ status: 'published' })
              .select('schoolName')
              .lean(),
            Student.countDocuments(),
            Staff.countDocuments(),
          ]);
          return {
            ...(managed.some((e) => e.id === s.id)
              ? { managed: true, active: true }
              : {}),
            code: s.code,
            name: settings?.schoolName || s.code,
            students,
            staff,
          };
        }),
      ),
    );
    res.json({
      schools: [
        ...rows,
        ...managed
          .filter((e) => !e.active)
          .map((e) => ({
            name: e.name,
            code: e.code,
            managed: true,
            active: false,
            students: 0,
            staff: 0,
          })),
      ],
    });
  } catch (error) {
    next(error);
  }
});
export default router;
