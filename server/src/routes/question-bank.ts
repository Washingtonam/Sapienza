import { presets } from '../services/presets.js';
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
    const subject = await Subject.findById(subjectId).select('name').lean();
    if (!group || !subject) {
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
      res.json({
        items,
        count,
        topics: topics.sort(),
        terms,
        starter: presets(subject.name, group.level),
      });
      return;
    }
    const batch = Array.isArray(req.body.items);
    const rows = batch
      ? z.array(input).min(1).max(30).parse(req.body.items)
      : [input.parse(req.body)];
    for (const data of rows) {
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
          .json({
            error: 'Use distinct choices and select the correct answer.',
          });
        return;
      }
    }
    const existing = await Item.find({
      ...key,
      term: { $in: rows.map((r) => r.term) },
      questionText: { $in: rows.map((r) => r.questionText) },
    })
      .select('term questionText')
      .lean();
    const seen = new Set(
      existing.map((r) => JSON.stringify([r.term, r.questionText])),
    );
    const fresh = rows.filter((row) => {
      const token = JSON.stringify([row.term, row.questionText]);
      if (seen.has(token)) return false;
      seen.add(token);
      return true;
    });
    if (!fresh.length && !batch) {
      res
        .status(409)
        .json({ error: 'This question is already saved for this term.' });
      return;
    }
    const saved = fresh.length
      ? await Item.insertMany(
          fresh.map((row) => ({ ...key, ...row, author: req.user!.id })),
        )
      : [];
    if (saved.length)
      await writeAuditLog({
        request: req,
        actorId: req.user!.id,
        action: 'question.saved',
        entityType: 'BankQuestion',
        entityId: String(saved[0]._id),
        after: { ...key, ids: saved.map((r) => r._id) },
      });
    res
      .status(201)
      .json({
        id: saved[0]?._id,
        saved: saved.length,
        skipped: rows.length - saved.length,
      });
  } catch (e) {
    next(e);
  }
}
export default router;
