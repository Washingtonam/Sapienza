import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { multipleSchools, schools, withSchool } from '../config/school.js';
import { Student } from '../models/Student.js';
import { Staff } from '../models/Staff.js';
import { SchoolSettings } from '../models/SchoolSettings.js';

const router = Router();
router.get('/config', (_, res) => {
  res
    .set('Cache-Control', 'no-store')
    .json({ schoolCodeRequired: multipleSchools() });
});

// A separate, high-entropy operator credential. Never accept school sessions.
router.post('/overview', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const key = process.env.SMS_OWNER_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) {
    res
      .status(503)
      .json({ error: 'Platform owner access has not been configured.' });
    return;
  }
  const supplied = req.header('authorization') ?? '';
  const expected = Buffer.from('Bearer ' + key);
  if (
    Buffer.byteLength(supplied) !== expected.length ||
    !timingSafeEqual(Buffer.from(supplied), expected)
  ) {
    res.status(401).json({ error: 'Owner access required.' });
    return;
  }
  try {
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
            code: s.code,
            name: settings?.schoolName || s.code,
            students,
            staff,
          };
        }),
      ),
    );
    res.json({ schools: rows });
  } catch (error) {
    next(error);
  }
});
export default router;
