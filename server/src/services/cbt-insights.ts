import type { Types } from 'mongoose';
import { Assessment } from '../models/Assessment.js';
import { CbtAttempt } from '../models/CbtAttempt.js';
import { CbtQuestion } from '../models/CbtQuestion.js';
import { finishSavedAttempts } from './cbt-marks.js';
import { teacherRecordFilter, type TeacherScope } from './teacher-access.js';

export async function subjectAverages(
  classId: Types.ObjectId,
  term: string,
  scope: TeacherScope | null,
) {
  const links = await Assessment.find({
    classId,
    term,
    cbtExamId: { $exists: true },
    ...(scope ? teacherRecordFilter(scope) : {}),
  })
    .select('cbtExamId subjectId')
    .populate<{ subjectId: { _id: Types.ObjectId; name: string } | null }>(
      'subjectId',
      'name',
    )
    .lean();
  const examId = { $in: links.map((l) => l.cbtExamId) };
  await finishSavedAttempts({ examId });
  const totals = await CbtAttempt.aggregate<{
    _id: Types.ObjectId;
    sum: number;
    count: number;
  }>([
    {
      $match: {
        examId,
        status: 'submitted',
        percentage: { $gte: 0 },
        maxScore: { $gt: 0 },
      },
    },
    {
      $group: {
        _id: '$examId',
        sum: { $sum: '$percentage' },
        count: { $sum: 1 },
      },
    },
  ]);
  const byExam = new Map(links.map((l) => [String(l.cbtExamId), l.subjectId]));
  const groups = new Map<
    string,
    { name: string; sum: number; count: number; exams: number }
  >();
  for (const t of totals) {
    const subject = byExam.get(String(t._id));
    if (!subject) continue;
    const key = String(subject._id);
    const group = groups.get(key) ?? {
      name: subject.name,
      sum: 0,
      count: 0,
      exams: 0,
    };
    group.sum += t.sum;
    group.count += t.count;
    group.exams++;
    groups.set(key, group);
  }
  return Array.from(groups.values(), ({ name, sum, count, exams }) => ({
    name,
    average: sum / count,
    count,
    exams,
  })).sort((a, b) => a.average - b.average);
}

export async function questionStats(
  examId: Types.ObjectId,
  attempts: Array<{
    _id: Types.ObjectId;
    status: string;
    answers: Array<{
      questionId?: Types.ObjectId | null;
      answer?: string | null;
      isCorrect?: boolean | null;
    }>;
  }>,
) {
  const questions = await CbtQuestion.find({ examId })
    .select('questionText order')
    .lean();
  const items = questions.map((q) => ({
    id: String(q._id),
    text: q.questionText,
    order: q.order,
    correct: 0,
    blank: 0,
    missed: [] as string[],
  }));
  for (const a of attempts) {
    if (a.status !== 'submitted') continue;
    const answers = new Map(a.answers.map((x) => [String(x.questionId), x]));
    for (const item of items) {
      const answer = answers.get(item.id);
      if (answer?.isCorrect) item.correct++;
      else {
        if (!answer?.answer?.trim()) item.blank++;
        item.missed.push(String(a._id));
      }
    }
  }
  return items.sort((a, b) => a.correct - b.correct || a.order - b.order);
}
