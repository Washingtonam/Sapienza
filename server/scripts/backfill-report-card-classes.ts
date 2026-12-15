import mongoose from 'mongoose';
import { connectDatabase } from '../src/config/database.js';
import { ReportCard } from '../src/models/ReportCard.js';
import { StudentEnrollment } from '../src/models/StudentEnrollment.js';
import { resolveReportCardClassIds } from '../src/services/student-progression.js';

const apply = process.argv.includes('--apply');

try {
  await connectDatabase();
  const cards = await ReportCard.find({ $or: [{ classId: { $exists: false } }, { classId: null }] })
    .select('_id studentId schoolYearId')
    .lean();
  const enrollments = cards.length ? await StudentEnrollment.find({
    $or: cards.map((card) => ({ studentId: card.studentId, schoolYearId: card.schoolYearId }))
  }).select('studentId schoolYearId classId').lean() : [];
  const classIds = resolveReportCardClassIds(
    cards.map((card) => ({
      id: String(card._id),
      studentId: String(card.studentId),
      schoolYearId: String(card.schoolYearId)
    })),
    enrollments.map((enrollment) => ({
      studentId: String(enrollment.studentId),
      schoolYearId: String(enrollment.schoolYearId),
      classId: String(enrollment.classId)
    }))
  );
  const updates = cards.flatMap((card) => {
    const classId = classIds.get(String(card._id));
    return classId ? [{
      updateOne: {
        filter: { _id: card._id, classId: null },
        update: { $set: { classId: new mongoose.Types.ObjectId(classId) } }
      }
    }] : [];
  });
  const unresolved = cards.filter((card) => !classIds.get(String(card._id)));
  console.log(`Report cards missing a class snapshot: ${cards.length}`);
  console.log(`Safe exact-year enrollment matches: ${updates.length}`);
  console.log(`Require administrator review (not guessed): ${unresolved.length}`);
  for (const card of unresolved) {
    console.log(`Unresolved report card ${card._id}: student ${card.studentId}, school year ${card.schoolYearId}`);
  }
  if (apply && updates.length) {
    const result = await ReportCard.bulkWrite(updates);
    console.log(`Backfilled report card class snapshots: ${result.modifiedCount}`);
  } else {
    console.log('Dry run only. Re-run with --apply to write exact enrollment matches.');
  }
} catch (error) {
  console.error('Report card class backfill failed:', error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
