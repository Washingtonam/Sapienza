import { CbtAttempt } from '../models/CbtAttempt.js';
import type { Types } from 'mongoose';

// Materialise timed submissions on demand, including after a server restart.
export async function finishSavedAttempts(scope: {studentId?:unknown; examId?:unknown}) {
  await CbtAttempt.updateMany({
    ...scope, status:'in_progress', savedAt:{$exists:true}, deadline:{$lte:new Date()}
  }, {$set:{status:'submitted',autoSubmitted:true}});
}

export function scaleCbtScore(score:number, maximum:number, target:number) {
  return (score / maximum) * target;
}

type Linked = {
  _id: Types.ObjectId;
  cbtExamId?: Types.ObjectId | null;
  maxScore: number;
};
export async function cbtMarks<T extends Linked>(
  items: T[],
  studentId?: string,
) {
  const links = new Map(
    items.filter((a) => a.cbtExamId).map((a) => [String(a.cbtExamId), a]),
  );
  if (!links.size) return [];
  await finishSavedAttempts({examId:{$in:[...links.keys()]},...(studentId?{studentId}:{})});
  const attempts = await CbtAttempt.find({
    examId: { $in: [...links.keys()] },
    status: 'submitted',
    maxScore: { $gt: 0 },
    score: { $gte: 0 },
    ...(studentId ? { studentId } : {}),
  })
    .select('examId studentId score maxScore grade submittedAt')
    .lean();
  return attempts.map((attempt) => {
    const a = links.get(String(attempt.examId))!;
    const score = scaleCbtScore(attempt.score!, attempt.maxScore!, a.maxScore);
    return {
      _id: attempt._id,
      studentId: attempt.studentId,
      assessmentId: a,
      score,
      grade: attempt.grade,
      createdAt: attempt.submittedAt,
      remarks: 'CBT · ' + attempt.score + '/' + attempt.maxScore,
    };
  });
}
