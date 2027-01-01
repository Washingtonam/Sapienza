import { Router } from 'express';
import { Schema } from 'mongoose';
import { z } from 'zod';
import { model } from '../config/school.js';
import { SchoolClass } from '../models/Class.js';
import { Subject } from '../models/Subject.js';
import { Term } from '../models/Term.js';
import { requirePermission } from '../middleware/auth.js';
import type { AuthenticatedRequest } from '../types/auth.js';
import {
  getTeacherScope,
  hasSchoolwideRecordAccess,
  isAssignedSubject,
} from '../services/teacher-access.js';
import { writeAuditLog } from '../services/audit.js';

const schema = new Schema(
  {
    level: String,
    section: String,
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject' },
    term: String,
    topic: String,
    difficulty: String,
    questionText: String,
    type: String,
    options: [String],
    correctAnswer: { type: String, select: false },
    points: Number,
    author: Schema.Types.ObjectId,
  },
  { timestamps: true },
);
schema.index({ section: 1, level: 1, subjectId: 1, term: 1, topic: 1 });
const Item = model('BankQuestion', schema);
const router = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const context = z.object({ classId: id, subjectId: id });
const input = z.object({
  term: z.string().trim().min(1),
  topic: z.string().trim().min(1).max(120),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  questionText: z.string().trim().min(1).max(3000),
  type: z.enum(['multiple_choice', 'short_answer', 'true_false']),
  options: z.array(z.string().trim().min(1).max(300)).max(10),
  correctAnswer: z.string().trim().min(1).max(500),
  points: z.number().int().min(1).max(1000),
});
router.use(requirePermission('cbt:manage'));
router.route('/').get(handle).post(handle);
import type { Response, NextFunction } from 'express';
async function handle(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const read = req.method === 'GET';
    const { classId, subjectId } = context.parse(read ? req.query : req.body);
    if (
      !(await hasSchoolwideRecordAccess(req.user!.roleIds)) &&
      !isAssignedSubject(
        await getTeacherScope(req.user!.id),
        classId,
        subjectId,
      )
    ) {
      res.status(403).json({ error: 'Choose an assigned class and subject.' });
      return;
    }
    const group = await SchoolClass.findById(classId)
      .select('level section schoolYearId')
      .lean();
    if (!group || !(await Subject.exists({ _id: subjectId }))) {
      res.status(404).json({ error: 'Unknown class or subject.' });
      return;
    }
    const key = { level: group.level, section: group.section ?? '', subjectId };
    const terms = (
      await Term.find({ schoolYearId: group.schoolYearId })
        .sort({ order: 1 })
        .select('name')
        .lean()
    ).map((t) => t.name);
    if (read) {
      const filter = z
        .object({
          term: z.string().optional(),
          topic: z.string().optional(),
          difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
          page: z.coerce.number().int().min(1).max(10000).default(1),
        })
        .parse(req.query);
      const { page, ...criteria } = filter;
      const query = { ...key, ...criteria };
      const [items, count, topics] = await Promise.all([
        Item.find(query)
          .select('+correctAnswer')
          .sort({ _id: -1 })
          .skip((page - 1) * 20)
          .limit(20)
          .lean(),
        Item.countDocuments(query),
        Item.distinct('topic', {
          ...key,
          ...(criteria.term ? { term: criteria.term } : {}),
        }),
      ]);
      res.json({ items, count, topics: topics.sort(), terms });
      return;
    }
    const data = input.parse(req.body);
    if (!terms.includes(data.term)) {
      res.status(400).json({ error: 'Choose a term for this session.' });
      return;
    }
    if (data.type === 'true_false') data.options = ['True', 'False'];
    if (data.type === 'short_answer') data.options = [];
    if (
      data.type !== 'short_answer' &&
      (data.options.length < 2 ||
        new Set(data.options.map((x) => x.toLowerCase())).size !==
          data.options.length ||
        !data.options.includes(data.correctAnswer))
    ) {
      res
        .status(400)
        .json({ error: 'Use distinct choices and select the correct answer.' });
      return;
    }
    if (
      await Item.exists({
        ...key,
        term: data.term,
        questionText: data.questionText,
      })
    ) {
      res
        .status(409)
        .json({ error: 'This question is already saved for this term.' });
      return;
    }
    const item = await Item.create({ ...key, ...data, author: req.user!.id });
    await writeAuditLog({
      request: req,
      actorId: req.user!.id,
      action: 'question.saved',
      entityType: 'BankQuestion',
      entityId: item.id,
      after: key,
    });
    res.status(201).json({ id: item.id });
  } catch (e) {
    next(e);
  }
}
export default router;
