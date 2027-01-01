import { questionStats, subjectAverages } from '../services/cbt-insights.js';
import { finishSavedAttempts, scaleCbtScore } from '../services/cbt-marks.js';
import bank from './question-bank.js';
import {Assessment} from '../models/Assessment.js';
import { evaluate, scaleFor } from '../services/grading.js';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { CbtAttempt } from '../models/CbtAttempt.js';
import { CbtExam } from '../models/CbtExam.js';
import { CbtQuestion } from '../models/CbtQuestion.js';
import { Role } from '../models/Role.js';
import { Student } from '../models/Student.js';
import { getTeacherScope, hasSchoolwideRecordAccess, isAssignedSubject, teacherRecordFilter } from '../services/teacher-access.js';
import { writeAuditLog } from '../services/audit.js';
import type { AuthenticatedRequest } from '../types/auth.js';

const router = Router();
router.use(authenticate);
router.use('/bank',bank);

const examInput = z.object({ title: z.string().min(1), instructions: z.string().optional(), subjectId: z.string(), classId: z.string(), durationMinutes: z.number().int().positive(), startsAt: z.coerce.date(), endsAt: z.coerce.date(), status: z.enum(['draft', 'scheduled', 'open', 'closed']).optional(), published: z.boolean().optional() });
const questionInput = z.object({ questionText: z.string().min(1), type: z.enum(['multiple_choice', 'true_false', 'short_answer']), options: z.array(z.string().min(1)).optional(), correctAnswer: z.string().min(1), points: z.number().int().positive(), order: z.number().int().positive() });
const answerInput = z.object({ questionId: z.string(), answer: z.string().optional() });

function sanitizeQuestion(question: { _id: unknown; questionText: string; type: string; options?: string[]; points: number; order: number }) {
  return { id: question._id, questionText: question.questionText, type: question.type, options: question.options ?? [], points: question.points, order: question.order };
}

async function currentStudent(userId: string) {
  return Student.findOne({ userId }).select('_id classId').lean();
}

router.get('/exams', requirePermission('cbt:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const filter: Record<string, unknown> = request.query.classId ? { classId: request.query.classId } : {};
    const studentAccount = await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'student' });
    if (studentAccount) {
      const student = await currentStudent(request.user!.id);
      filter.classId = student?.classId ?? { $in: [] };
      filter.published = true;
      filter.status = { $in: ['scheduled', 'open'] };
    }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      filter.$and = [teacherRecordFilter(await getTeacherScope(request.user!.id))];
    }
    const exams = await CbtExam.find(filter).populate('subjectId', 'name code').sort({ startsAt: -1 }).lean();
    const links = await Assessment.find({cbtExamId:{$in:exams.map(e=>e._id)}}).select('cbtExamId term type title maxScore').lean();
    response.json({ serverNow:new Date(), exams:exams.map(e=>({...e,assessment:links.find(a=>String(a.cbtExamId)===String(e._id))})) });
  } catch (error) { next(error); }
});

router.post('/exams', requirePermission('cbt:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = {...examInput.parse(request.body),published:false,status:'draft' as const};
    if (input.endsAt <= input.startsAt) { response.status(400).json({ error: 'The exam must end after it starts' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!isAssignedSubject(scope, input.classId, input.subjectId)) { response.status(403).json({ error: 'You are not assigned to this class and subject' }); return; }
    }
    const exam = await CbtExam.create(input);
    await writeAuditLog({ request, actorId: request.user!.id, action: 'cbt_exam.created', entityType: 'CbtExam', entityId: exam.id, after: input });
    response.status(201).json({ exam });
  } catch (error) { next(error); }
});

router.post('/exams/:examId/schedule', requirePermission('cbt:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = z.discriminatedUnion('published', [
      z.object({ published: z.literal(false) }),
      examInput.pick({ startsAt:true, endsAt:true, durationMinutes:true }).extend({published:z.literal(true)})
    ]).parse(request.body);
    const exam = await CbtExam.findById(request.params.examId);
    if (!exam) { response.status(404).json({error:'Exam not found'}); return; }
    if (!await hasSchoolwideRecordAccess(request.user!.roleIds) &&
        !isAssignedSubject(await getTeacherScope(request.user!.id), String(exam.classId), String(exam.subjectId))) {
      response.status(403).json({error:'You are not assigned to this exam.'}); return;
    }
    if (exam.locked || await CbtAttempt.exists({examId:exam._id})) {
      response.status(409).json({error:'A student has started. The schedule is locked.'}); return;
    }
    if (input.published) {
      if (input.endsAt.getTime() <= Date.now() || input.endsAt.getTime()-input.startsAt.getTime() < input.durationMinutes*60000) {
        response.status(400).json({error:'Choose a future closing time and allow the full exam duration.'}); return;
      }
      if (!await CbtQuestion.exists({examId:exam._id})) {
        response.status(400).json({error:'Add questions before scheduling.'}); return;
      }
      if (await CbtExam.exists({_id:{$ne:exam._id},classId:exam.classId,published:true,status:{$in:['open','scheduled']},startsAt:{$lt:input.endsAt},endsAt:{$gt:input.startsAt}})) {
        response.status(409).json({error:'This class already has an exam during that time. Choose another window.'}); return;
      }
    }
    const updated = await CbtExam.findOneAndUpdate({_id:exam._id,locked:{$ne:true},updatedAt:exam.updatedAt},
      {...input,status:input.published?'scheduled':'draft'}, {new:true});
    if (!updated) {response.status(409).json({error:'Exam changed. Refresh and try again.'}); return;}
    await writeAuditLog({request,actorId:request.user!.id,action:input.published?'cbt_exam.scheduled':'cbt_exam.withdrawn',entityType:'CbtExam',entityId:exam.id,after:input});
    response.json({exam:updated});
  } catch(error) { next(error); }
});

router.post('/exams/:examId/questions', requirePermission('cbt:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const input = questionInput.parse(request.body);
    if (input.type === 'multiple_choice' && (!input.options || input.options.length < 2)) { response.status(400).json({ error: 'Multiple-choice questions require at least two options' }); return; }
    if (input.type === 'true_false' && (!input.options || input.options.length !== 2)) { response.status(400).json({ error: 'True/false questions require two options' }); return; }
    const exam = await CbtExam.findById(request.params.examId).select('_id classId subjectId published locked');
    if (!exam) { response.status(404).json({ error: 'Exam not found' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const scope = await getTeacherScope(request.user!.id);
      if (!isAssignedSubject(scope, String(exam.classId), String(exam.subjectId))) { response.status(403).json({ error: 'You are not assigned to this exam class and subject' }); return; }
    }
    if(exam.published || exam.locked){response.status(409).json({error:"Return this exam to drafts to add questions."});return}
    if(await CbtAttempt.exists({examId:exam._id})){response.status(409).json({error:'Questions are locked once a student starts.'});return}
    const question = await CbtQuestion.create({ ...input, examId: exam._id });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'cbt_question.created', entityType: 'CbtQuestion', entityId: question.id, after: { ...input, examId: exam.id } });
    response.status(201).json({ question: sanitizeQuestion(question) });
  } catch (error) { next(error); }
});

router.get('/exams/:examId/questions', requirePermission('cbt:read'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const exam = await CbtExam.findById(request.params.examId).select('title instructions durationMinutes startsAt endsAt status classId published').lean();
    if (!exam) { response.status(404).json({ error: 'Exam not found' }); return; }
    if (await Role.exists({ _id: { $in: request.user!.roleIds }, name: 'teacher' }) && !await hasSchoolwideRecordAccess(request.user!.roleIds)) {
      const fullExam = await CbtExam.findById(request.params.examId).select('classId subjectId').lean();
      const scope = await getTeacherScope(request.user!.id);
      if (!fullExam || !isAssignedSubject(scope, String(fullExam.classId), String(fullExam.subjectId))) { response.status(403).json({ error: 'You are not assigned to this exam class and subject' }); return; }
    }
    const student = await currentStudent(request.user!.id);
    if (await Role.exists({_id:{$in:request.user!.roleIds},name:'student'})) {
      const active = student && await CbtAttempt.findOne({examId:exam._id,studentId:student._id,status:'in_progress'});
      if (!student || !active || Date.now() >= active.startedAt.getTime()+exam.durationMinutes*60000) {
        response.status(403).json({error:'Start the exam to see questions.'}); return;
      }
      const now = new Date();
      if (String(exam.classId) !== String(student.classId) || !exam.published || exam.status === 'draft' || exam.status === 'closed' || now < exam.startsAt || now >= exam.endsAt) {
        response.status(403).json({ error: 'This exam is not available to you' });
        return;
      }
    }
    const questions = await CbtQuestion.find({ examId: exam._id }).sort({ order: 1 }).lean();
    response.json({ exam, questions: questions.map(sanitizeQuestion) });
  } catch (error) { next(error); }
});

router.post('/exams/:examId/start', requirePermission('cbt:attempt'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const [exam, student] = await Promise.all([CbtExam.findById(request.params.examId).lean(), currentStudent(request.user!.id)]);
    if (!exam || !student) { response.status(404).json({ error: 'Exam or student profile not found' }); return; }
    if (String(exam.classId) !== String(student.classId)) { response.status(403).json({ error: 'This exam is not assigned to your class' }); return; }
    const now = new Date();
    if (exam.status === 'draft' || exam.status === 'closed' || !exam.published || now < exam.startsAt || now >= exam.endsAt) { response.status(400).json({ error: 'This exam is not currently available' }); return; }
    if(!await CbtQuestion.exists({examId:exam._id})){response.status(400).json({error:'This test has no questions yet.'});return}
    const existing = await CbtAttempt.findOne({ examId: exam._id, studentId: student._id });
    if (existing) {
      if (existing.status!=='in_progress' || Date.now()>=existing.startedAt.getTime()+exam.durationMinutes*60000) {
        response.status(409).json({error:'Attempt ended. Refresh your results.'});return;
      }
      const resumed = await CbtAttempt.findOneAndUpdate({_id:existing._id,status:'in_progress'},
        {$inc:{session:1},$set:{sequence:0}},{new:true});
      if(!resumed){response.status(409).json({error:'Attempt already closed.'});return;}
      response.json({serverNow:new Date(),attempt:{id:resumed.id,startedAt:resumed.startedAt,status:resumed.status,
        session:resumed.session,savedAt:resumed.savedAt,
        draft:resumed.answers.map(a=>({questionId:a.questionId,answer:a.answer}))}});
      return;
    }
    // Concurrent starts for the same window may share the lock.
    if (!exam.locked && !await CbtExam.findOneAndUpdate({
      _id:exam._id, published:true, status:exam.status, startsAt:exam.startsAt,
      endsAt:exam.endsAt, durationMinutes:exam.durationMinutes
    }, {locked:true})) {
      response.status(409).json({error:'Schedule changed. Refresh and try again.'}); return;
    }
    const attempt = await CbtAttempt.create({ examId: exam._id, studentId: student._id, startedAt: now, session:1, sequence:0 });
    await writeAuditLog({ request, actorId: request.user!.id, action: 'cbt_attempt.started', entityType: 'CbtAttempt', entityId: attempt.id, after: { examId: exam._id, studentId: student._id } });
    response.status(201).json({serverNow:new Date(), attempt: { session:attempt.session,id: attempt.id, startedAt: attempt.startedAt, status: attempt.status } });
  } catch (error) { next(error); }
});

router.post(['/attempts/:attemptId/submit','/attempts/:attemptId/save'], requirePermission('cbt:attempt'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const draft = /\/save\/?$/i.test(request.path);
    const input = z.object({ answers:z.array(answerInput),session:z.number().int().positive().optional(),sequence:z.number().int().positive().optional() }).parse(request.body);
    const student = await currentStudent(request.user!.id);
    const attempt = await CbtAttempt.findById(request.params.attemptId);
    if (!attempt || !student || String(attempt.studentId) !== String(student._id)) { response.status(404).json({ error: 'Attempt not found' }); return; }
    if (attempt.status!=='in_progress' || attempt.session!==input.session) {
      response.status(409).json({error:'Attempt closed or resumed elsewhere. Refresh to check your results.'});return;
    }
    const exam = await CbtExam.findById(attempt.examId);
    if (!exam || !exam.published || !['open','scheduled'].includes(exam.status) || String(exam.classId)!==String(student.classId)) {
      response.status(403).json({error:'Exam unavailable.'});return;
    }
    const now = new Date();
    const deadline = new Date(Math.min(attempt.startedAt.getTime()+exam.durationMinutes*60000,exam.endsAt.getTime()));
    if (now>=deadline || now<exam.startsAt) {
      await finishSavedAttempts({studentId:student._id,examId:exam._id});
      response.status(409).json({error:'Exam window closed. Refresh to check your results.'});return;
    }
    if (draft && (!input.session || !input.sequence)) {response.status(400).json({error:'Missing save revision.'});return;}
    const questions = await CbtQuestion.find({ examId: exam._id }).select('+correctAnswer').lean();
    const answerMap = new Map(input.answers.map((answer) => [answer.questionId, answer.answer?.trim() ?? '']));
    if(answerMap.size!==input.answers.length || questions.filter(q=>answerMap.has(String(q._id))).length!==answerMap.size){
      response.status(400).json({error:'Invalid or duplicate question.'});return;
    }
    const answers = questions.map((question) => {
      const answer = answerMap.get(String(question._id)) ?? '';
      const isCorrect = answer.length > 0 && answer.localeCompare(question.correctAnswer.trim(), undefined, { sensitivity: 'accent' }) === 0;
      return { questionId: question._id, answer, isCorrect, pointsAwarded: isCorrect ? question.points : 0 };
    });
    const maxScore = questions.reduce((total, question) => total + question.points, 0);
    const score = answers.reduce((total, answer) => total + answer.pointsAwarded, 0);
    attempt.set('answers', answers);
    attempt.score = score;
    attempt.maxScore = maxScore;
    attempt.percentage = maxScore ? Math.round(score / maxScore * 10000) / 100 : 0;
    if (maxScore) Object.assign(attempt, evaluate(await scaleFor(exam.classId), attempt.percentage));
    // Store a private scored snapshot so deadline recovery never relies on the student's clock.
    const saved = await CbtAttempt.updateOne({
      _id:attempt._id,status:'in_progress',session:input.session??{$exists:false},
      ...(draft?{sequence:{$lt:input.sequence}}:{})
    },{$set:{
      answers,score,maxScore,percentage:attempt.percentage,grade:attempt.grade,gradeRemark:attempt.gradeRemark,
      savedAt:now,deadline,submittedAt:draft?deadline:now,status:draft?'in_progress':'submitted',
      ...(draft?{sequence:input.sequence}:{})
    }});
    if (!saved.matchedCount) {response.status(409).json({error:'Attempt changed. Refresh to resume.'});return;}
    if(draft){response.json({savedAt:now});return;}
    attempt.status='submitted';
    attempt.submittedAt=now;
    await writeAuditLog({ request, actorId: request.user!.id, action:'cbt_attempt.submitted', entityType:'CbtAttempt', entityId:attempt.id, after:{score,maxScore,percentage:attempt.percentage,status:attempt.status} });
    response.json({ result: { attemptId: attempt.id, grade: attempt.grade, gradeRemark: attempt.gradeRemark, score, maxScore, percentage: attempt.percentage, status: attempt.status, submittedAt: attempt.submittedAt } });
  } catch (error) { next(error); }
});

router.get('/exams/:examId/results', requirePermission('cbt:manage'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const exam = await CbtExam.findById(request.params.examId).select('classId subjectId durationMinutes endsAt').lean();
    if (!exam) { response.status(404).json({error:'Exam not found'}); return; }
    const scope = await hasSchoolwideRecordAccess(request.user!.roleIds) ? null : await getTeacherScope(request.user!.id);
    if (scope && !isAssignedSubject(scope,String(exam.classId),String(exam.subjectId))) {
      response.status(403).json({error:'You are not assigned to this class and subject.'}); return;
    }
    await finishSavedAttempts({examId:exam._id});
    const [attempts,link] = await Promise.all([
      CbtAttempt.find({examId:exam._id}).select('studentId status startedAt score maxScore percentage grade answers.questionId answers.answer answers.isCorrect').lean(),
      Assessment.findOne({cbtExamId:exam._id}).select('cbtExamId maxScore term type title').lean()
    ]);
    const students = await Student.find({$or:[
      {classId:exam.classId,enrollmentStatus:'active'},
      {_id:{$in:attempts.map(a=>a.studentId)}}
    ]}).select('admissionNumber userId').populate('userId','firstName lastName').sort({admissionNumber:1}).lean();
    const byStudent = new Map(attempts.map(a=>[String(a.studentId),a]));
    const now = Date.now();
    const results = students.map(student=>{
      const a = byStudent.get(String(student._id));
      const expired = a?.status==='in_progress' && now>=Math.min(exam.endsAt.getTime(),a.startedAt.getTime()+exam.durationMinutes*60000);
      const status = expired?'expired':a?.status??'not_started';
      const marks = a?.status==='submitted' ? {
        score:a.score,maxScore:a.maxScore,percentage:a.percentage,grade:a.grade,
        transferred:link && a.maxScore && a.score!=null ? scaleCbtScore(a.score,a.maxScore,link.maxScore):undefined
      } : {};
      return {_id:a?._id??student._id,studentId:student,status,...marks};
    });
    const [questions,subjects] = await Promise.all([
      questionStats(exam._id,attempts),
      link ? subjectAverages(exam.classId,link.term,scope) : []
    ]);
    response.json({results,assessment:link,insights:{questions,subjects}});
  } catch (error) { next(error); }
});

router.get('/my-results', requirePermission('cbt:attempt'), async (request: AuthenticatedRequest, response, next) => {
  try {
    const student = await currentStudent(request.user!.id);
    if (!student) { response.status(404).json({ error: 'Student profile not found' }); return; }
    await finishSavedAttempts({studentId:student._id});
    const attempts=await CbtAttempt.find({studentId:student._id}).populate('examId','title subjectId').sort({createdAt:-1}).lean();
    const links=await Assessment.find({cbtExamId:{$in:attempts.map(a=>a.examId?._id).filter(Boolean)}}).select('cbtExamId term type maxScore').lean();
    response.json({results:attempts.map(a=>({_id:a._id,examId:a.examId,startedAt:a.startedAt,status:a.status,
      ...(a.status==='submitted'?{score:a.score,maxScore:a.maxScore,grade:a.grade,gradeRemark:a.gradeRemark,percentage:a.percentage,submittedAt:a.submittedAt,autoSubmitted:a.autoSubmitted}:{}),
      assessment:links.find(l=>String(l.cbtExamId)===String(a.examId?._id))}))});
  } catch (error) { next(error); }
});

export default router;
