import { CbtAttempt } from '../models/CbtAttempt.js';
import type { Types } from 'mongoose';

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
