// Run after build against an isolated local replica set on port 27181.
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import supertest from 'supertest';
import { randomUUID } from 'node:crypto';
process.env.MONGODB_URI =
  'mongodb://127.0.0.1:27181/import_' +
  randomUUID().replaceAll('-', '') +
  '?replicaSet=importTest';
process.env.JWT_SECRET = randomUUID();
process.env.PAYMENT_WEBHOOK_SECRET = randomUUID();
const { app } = await import('../dist/app.js');
const { syncDefaultRoles, Role } = await import('../dist/models/Role.js');
const { User } = await import('../dist/models/User.js');
const { createAccessToken } = await import('../dist/services/tokens.js');
await mongoose.connect(process.env.MONGODB_URI, {
  serverSelectionTimeoutMS: 3000,
});
mongoose.set('transactionAsyncLocalStorage', true);
try {
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await syncDefaultRoles();
  const api = supertest(app);
  const m = (name) => mongoose.model(name);
  const users = {},
    tokens = {};
  for (const role of await Role.find()) {
    const user = await User.create({
      email: role.name + '@example.org',
      passwordHash: 'test',
      firstName: 'Demo',
      lastName: role.name,
      roleIds: [role._id],
    });
    users[role.name] = user;
    tokens[role.name] =
      'Bearer ' +
      createAccessToken({
        id: user.id,
        email: user.email,
        roleIds: user.roleIds,
      });
  }
  const get = async (role, path, status = 200) => {
    const result = await api
      .get('/api/' + path)
      .set('Authorization', tokens[role]);
    assert.equal(
      result.status,
      status,
      role + ' ' + path + ' ' + result.status + ' ' + String(result.body.error),
    );
    return result.body;
  };
  const year = await m('SchoolYear').create({
    name: 'Test year',
    status: 'active',
    startsAt: new Date(),
    endsAt: new Date(),
  });
  const term = await m('Term').create({
    schoolYearId: year.id,
    name: 'First',
    order: 1,
  });
  const [a, b] = await m('Class').create(
    ['Primary 1', 'Primary 2'].map((name) => ({
      name,
      level: name,
      schoolYearId: year.id,
    })),
  );
  const teacher = await m('Staff').create({
    userId: users.teacher.id,
    jobTitle: 'Teacher',
    employeeNumber: 'T1',
  });
  const maths = await m('Subject').create({
    name: 'Mathematics',
    code: 'MATH',
  });
  await m('TeachingAssignment').create({
    staffId: teacher.id,
    classId: a.id,
    subjectId: maths.id,
    assignedBy: users.registrar.id,
  });
  const student = await m('Student').create({
    userId: users.student.id,
    admissionNumber: 'ST01',
    admissionDate: new Date(),
    classId: a.id,
  });
  await m('StudentEnrollment').create({
    studentId: student.id,
    classId: a.id,
    schoolYearId: year.id,
    termId: term.id,
    registeredBy: users.secretary.id,
  });
  const scalePath = 'academics/grading';
  const change = (role, scope, bands, revision = 0) =>
    api
      .put('/api/' + scalePath)
      .set('Authorization', tokens[role])
      .send({ scope, revision, bands });
  const { defaults } = await get('admin', scalePath);
  assert.equal((await get('registrar', scalePath)).editable, false);
  await get('teacher', scalePath, 403);
  await change('registrar', 'school', defaults).expect(403);
  await change('head_teacher', 'school', defaults.slice(0, -1)).expect(400);
  const bands = [
    { minimum: 80, grade: 'A', remark: 'Excellent' },
    { minimum: 0, grade: 'B', remark: 'Good' },
  ];
  await change('admin', 'school', bands).expect(200);
  await change('admin', 'school', defaults).expect(409);
  await m('Class').updateOne({ _id: a.id }, { section: 'Primary' });
  const { evaluate, scaleFor } = await import('../dist/services/grading.js');
  assert.equal(evaluate(await scaleFor(a.id), 79.99).grade, 'B');
  assert.equal(evaluate(await scaleFor(a.id), 80).grade, 'A');
  await change('head_teacher', 'Primary', [
    { ...bands[0], grade: 'Meeting' },
    bands[1],
  ]).expect(200);
  assert.equal(evaluate(await scaleFor(b.id), 85).grade, 'A');
  const assessment = await m('Assessment').create({
    type: 'test',
    title: 'Arithmetic',
    subjectId: maths.id,
    classId: a.id,
    schoolYearId: year.id,
    term: term.name,
    maxScore: 20,
  });
  const scored = await api
    .post('/api/records/grades')
    .set('Authorization', tokens.teacher)
    .send({
      studentId: student.id,
      assessmentId: assessment.id,
      score: 17,
      grade: 'F',
    })
    .expect(201);
  assert.equal(scored.body.grade.grade, 'Meeting');
  const publish = () =>
    api
      .post('/api/records/report-cards/' + student.id + '/publish')
      .set('Authorization', tokens.registrar)
      .send({ schoolYearId: year.id, term: term.name })
      .expect(201);
  assert.equal(
    (await publish()).body.reportCard.subjects[0].gradeRemark,
    'Excellent',
  );
  const exam = await m('CbtExam').create({
    title: 'Numbers',
    subjectId: maths.id,
    classId: a.id,
    durationMinutes: 30,
    startsAt: new Date(),
    endsAt: new Date(Date.now() + 1800000),
    status: 'open',
    published: true,
  });
  const q = await m('CbtQuestion').create({
    examId: exam.id,
    questionText: 'Two plus two?',
    type: 'short_answer',
    correctAnswer: '4',
    points: 1,
    order: 1,
  });
  const attempt = await m('CbtAttempt').create({
    examId: exam.id,
    studentId: student.id,
    startedAt: new Date(),
  });
  const submission = await api
    .post('/api/cbt/attempts/' + attempt.id + '/submit')
    .set('Authorization', tokens.student)
    .send({ answers: [{ questionId: q.id, answer: '4' }] })
    .expect(200);
  assert.equal(submission.body.result.grade, 'Meeting');
  await change('admin', 'Primary', null, 1).expect(200);
  assert.equal(evaluate(await scaleFor(a.id), 85).grade, 'A');
  assert.equal((await publish()).body.reportCard.subjects[0].grade, 'Meeting');
  console.log(
    'PASS grading access, boundaries, class overrides and published snapshots',
  );
  assert.equal(
    (await get('student', 'cbt/my-results')).results[0].grade,
    'Meeting',
  );
  const roster = (c) =>
    'academics/enrollments?schoolYearId=' + year.id + '&classId=' + c.id;
  for (const role of ['head_teacher', 'registrar', 'admin', 'super_admin']) {
    for (const path of [
      'school-years',
      'terms',
      'classes',
      'subjects',
      'teachers',
      'teaching-assignments',
      'readiness/' + year.id,
    ])
      await get(role, 'academics/' + path);
    assert.equal(
      (await get(role, 'academics/enrollment-classes')).classes.length,
      2,
    );
    await get(role, roster(a));
  }
  await get('head_teacher', 'records/attendance/command?date=2026-01-01');
  await get('head_teacher', 'finance/invoices', 403);
  await get('head_teacher', 'admin/users', 403);
  await get('secretary', 'admissions/inquiries');
  for (const role of ['registrar', 'secretary'])
    await get(role, 'contacts/guardians');
  await get('secretary', roster(a));
  await get('bursar', 'finance/invoices');
  await get('bursar', 'finance/invoice-options');
  await get('school_nurse', 'welfare/health');
  await get('teacher', 'welfare/health', 403);
  for (const role of [
    'teacher',
    'secretary',
    'school_nurse',
    'bursar',
    'parent',
    'student',
    'pta_executive',
  ])
    await get(role, 'academics/teachers', 403);
  assert.equal(
    (await get('teacher', 'academics/enrollment-classes')).classes.length,
    0,
  );
  assert.deepEqual(
    (
      await get('teacher', 'academics/enrollment-classes?teaching=1')
    ).classes.map((c) => c._id),
    [a.id],
  );
  await get('teacher', roster(a), 403);
  await get('teacher', roster(b) + '&teaching=1', 403);
  const list = await get('teacher', roster(a) + '&teaching=1');
  assert.equal(list.enrollments[0].studentId.userId.firstName, 'Demo');
  assert.deepEqual(Object.keys(list.enrollments[0].studentId.userId).sort(), [
    '_id',
    'firstName',
    'lastName',
  ]);
  for (const role of ['student', 'parent']) {
    await get(role, 'finance/my-invoices');
    await get(role, 'finance/invoices', 403);
    await get(role, roster(a), 403);
  }
  for (const [role, question, href] of [
    ['head_teacher', 'How do I view classes?', '/academic-setup#classes'],
    [
      'head_teacher',
      'How do I change a class teacher?',
      '/academic-setup#teachers',
    ],
    [
      'secretary',
      'How do I upload a student roster?',
      '/staff/students?action=spreadsheet',
    ],
    [
      'registrar',
      'How do I link a parent to a student?',
      '/registrar/guardians#guardian-import',
    ],
    ['bursar', 'How do I record a payment?', '/bursar/invoices'],
    ['student', 'Where are my results?', '/student/records'],
    ['teacher', 'How do I record grades?', '/staff/grades'],
    [
      'school_nurse',
      'How do I record a clinic visit?',
      '/staff/welfare/health',
    ],
    ['parent', 'How do I check school fees?', '/family/fees'],
    ['pta_executive', 'How do I review assigned concerns?', '/support'],
  ]) {
    const chat = await api
      .post('/api/help/chat')
      .set('Authorization', tokens[role])
      .send({ question, currentPath: '/staff' })
      .expect(200);
    assert.equal(
      chat.body.sources[0].href,
      href,
      role + ' ' + JSON.stringify(chat.body),
    );
  }
  for (const role of [
    'head_teacher',
    'secretary',
    'bursar',
    'teacher',
    'parent',
    'student',
    'registrar',
    'school_nurse',
    'pta_executive',
    'super_admin',
    'admin',
  ]) {
    const guide = await api
      .post('/api/help/chat')
      .set('Authorization', tokens[role])
      .send({ question: 'Where should I start?', currentPath: '/staff' })
      .expect(200);
    assert.equal(guide.body.kind, 'verified', role);
    assert.ok(guide.body.sources.length);
    if (!['super_admin', 'admin'].includes(role))
      assert.ok(guide.body.sources.every((s) => !s.href.startsWith('/admin/')));
  }
  const setWeights = (role, scope, revision, weights) =>
    api
      .put('/api/academics/grading/weights')
      .set('Authorization', tokens[role])
      .send({ scope, revision, weights });
  const allocations = { test: 40, assignment: 0, project: 0, exam: 60 };
  await setWeights('registrar', 'school', 1, allocations).expect(403);
  await setWeights('admin', 'school', 1, { ...allocations, test: 50 }).expect(
    400,
  );
  await setWeights('admin', 'school', 1, allocations).expect(200);
  assert.equal((await publish()).body.reportCard.subjects[0].average, 85);
  const second = await m('Term').create({
    schoolYearId: year.id,
    name: 'Second',
    order: 2,
  });
  const makeItem = async (type, maxScore, score) => {
    const item = await m('Assessment').create({
      title: type,
      type,
      maxScore,
      classId: a.id,
      schoolYearId: year.id,
      subjectId: maths.id,
      term: second.name,
    });
    if (score !== undefined)
      await m('Grade').create({
        studentId: student.id,
        assessmentId: item.id,
        score,
        gradedBy: users.teacher.id,
      });
    return item;
  };
  const secondCard = (id = student.id) =>
    api
      .post('/api/records/report-cards/' + id + '/publish')
      .set('Authorization', tokens.registrar)
      .send({ schoolYearId: year.id, term: second.name });
  const t1 = await makeItem('test', 20, 20);
  const t2 = await makeItem('test', 50, 25);
  await secondCard().expect(400);
  const finalExam = await makeItem('exam', 100);
  await secondCard().expect(400);
  await m('Grade').create({
    studentId: student.id,
    assessmentId: finalExam.id,
    score: 80,
    gradedBy: users.teacher.id,
  });
  await setWeights('head_teacher', 'Primary', 2, {
    ...allocations,
    test: 20,
    exam: 80,
  }).expect(200);
  const firstCard = await secondCard().expect(201);
  assert.equal(firstCard.body.reportCard.average, 79);
  assert.deepEqual(
    firstCard.body.reportCard.subjects[0].components.map((c) => c.earned),
    [15, 64],
  );
  await setWeights('admin', 'Primary', 3, null).expect(200);
  assert.equal((await secondCard().expect(201)).body.reportCard.average, 79);
  const hint = await get(
    'teacher',
    'records/assessment-weights?classId=' + a.id + '&term=Second',
  );
  assert.equal(hint.locked, true);
  assert.equal(hint.weights.test, 20);
  await get(
    'teacher',
    'records/assessment-weights?classId=' + b.id + '&term=Second',
    403,
  );
  const other = await m('Student').create({
    userId: new mongoose.Types.ObjectId(),
    admissionNumber: 'ST02',
    admissionDate: new Date(),
    classId: a.id,
  });
  await m('StudentEnrollment').create({
    studentId: other.id,
    classId: a.id,
    schoolYearId: year.id,
    termId: second.id,
    registeredBy: users.secretary.id,
  });
  for (const [item, score] of [
    [t1, 20],
    [t2, 25],
    [finalExam, 80],
  ])
    await m('Grade').create({
      studentId: other.id,
      assessmentId: item.id,
      score,
      gradedBy: users.teacher.id,
    });
  assert.equal(
    (await secondCard(other.id).expect(201)).body.reportCard.average,
    79,
  );
  console.log(
    'PASS weights, missing marks, section overrides and class snapshots',
  );
  const { library: catalogue } =
    await import('../dist/routes/subject-library.js');
  const { presets } = await import('../dist/services/presets.js');
  const names = new Set();
  for (const band of catalogue)
    for (const group of Object.values(band.groups))
      for (const name of Object.values(group)) {
        names.add(name);
        for (const level of band.levels) {
          const { packs, numeric } = presets(name, level);
          assert.ok(packs.length + numeric.length, name + ' ' + level);
          for (const pack of packs) {
            assert.ok(pack.pairs.length >= 4, pack.topic);
            assert.ok(
              pack.pairs.every(
                (pair) => pair.length === 2 && pair.every(Boolean),
              ),
              pack.topic,
            );
            for (const i of [0, 1])
              assert.equal(
                new Set(pack.pairs.map((pair) => pair[i])).size,
                pack.pairs.length,
                pack.topic,
              );
          }
        }
      }
  console.log('PASS starter coverage', names.size, 'subject names');
  const bank = 'cbt/bank?classId=' + a.id + '&subjectId=' + maths.id;
  await get('student', bank, 403);
  await get('teacher', bank.replace(a.id, b.id), 403);
  const entry = {
    classId: a.id,
    subjectId: maths.id,
    term: term.name,
    topic: 'Numbers',
    difficulty: 'Easy',
    type: 'multiple_choice',
    questionText: 'What is 2 + 2?',
    options: ['3', '4'],
    correctAnswer: '4',
    points: 1,
  };
  const saveQuestion = (data) =>
    api.post('/api/cbt/bank').set('Authorization', tokens.teacher).send(data);
  await saveQuestion({ ...entry, correctAnswer: '8' }).expect(400);
  await saveQuestion(entry).expect(201);
  await saveQuestion(entry).expect(409);
  const library = await get('teacher', bank + '&topic=Numbers&difficulty=Easy');
  assert.equal(library.items[0].correctAnswer, '4');
  assert.ok(library.starter.numeric.includes('Addition'));
  const next = { ...entry, questionText: 'Which number is double two?' };
  const group = {
    classId: a.id,
    subjectId: maths.id,
    items: [entry, next, next],
  };
  await saveQuestion({
    ...group,
    items: [next, { ...next, correctAnswer: '7' }],
  }).expect(400);
  const batch = await saveQuestion(group).expect(201);
  assert.equal(batch.body.saved, 1);
  assert.equal(batch.body.skipped, 2);
  assert.equal((await saveQuestion(group).expect(201)).body.saved, 0);
  assert.equal((await get('teacher', bank + '&difficulty=Hard')).count, 0);
  const task = {
    classId: a.id,
    subjectId: maths.id,
    title: 'Number practice',
    description: 'Answer both',
    dueAt: new Date(Date.now() + 86400000),
    status: 'draft',
    questions: [
      entry,
      {
        ...entry,
        type: 'short_answer',
        options: [],
        questionText: 'Spell the number 4.',
        correctAnswer: 'four',
      },
    ],
  };
  const createTask = (data) =>
    api
      .post('/api/records/assignments')
      .set('Authorization', tokens.teacher)
      .send(data);
  await createTask({ ...task, classId: b.id }).expect(403);
  const draft = (await createTask(task).expect(201)).body.assignment;
  assert.equal(draft.answerKey, undefined);
  assert.equal(
    (await get('student', 'records/assignments')).assignments.length,
    0,
  );
  const route = 'records/assignments/' + draft._id;
  const publishTask = () =>
    api
      .post('/api/' + route + '/publish')
      .set('Authorization', tokens.teacher)
      .send({});
  const reply = (answers) =>
    api
      .post('/api/records/assignment-submissions')
      .set('Authorization', tokens.student)
      .send({ assignmentId: draft._id, answers });
  await reply(['4', 'four']).expect(403);
  await publishTask().expect(200);
  await publishTask().expect(409);
  const visible = (await get('student', 'records/assignments')).assignments[0];
  assert.equal(visible.questions.length, 2);
  assert.equal(visible.answerKey, undefined);
  assert.equal(visible.questions[0].correctAnswer, undefined);
  assert.ok(!JSON.stringify(visible).includes('four'));
  await get('student', route + '/review', 403);
  await reply(['4']).expect(400);
  await reply(['7', 'four']).expect(400);
  await reply(['4', 'four']).expect(201);
  const review = await get('teacher', route + '/review');
  assert.deepEqual(review.answerKey, ['4', 'four']);
  assert.deepEqual(review.submissions[0].answers, ['4', 'four']);
  assert.equal(
    (await get('student', 'records/assignments')).assignments[0].submission
      .status,
    'submitted',
  );
  const foreign = await m('Assignment').create({
    ...task,
    classId: b.id,
    teacherId: users.head_teacher.id,
    questions: [],
  });
  await get('teacher', 'records/assignments/' + foreign.id + '/review', 403);
  const essay = (
    await createTask({
      ...task,
      title: 'Written work',
      questions: [],
      status: 'published',
    }).expect(201)
  ).body.assignment;
  await api
    .post('/api/records/assignment-submissions')
    .set('Authorization', tokens.student)
    .send({ assignmentId: essay._id, answerText: 'My response' })
    .expect(201);
  console.log(
    'PASS assignment draft, publish, answer key isolation, review and submissions',
  );
  const term3 = await m('Term').create({
    schoolYearId: year.id,
    name: 'Third',
    order: 3,
  });
  const payload = {
    title: 'Numbers CBT',
    classId: a.id,
    subjectId: maths.id,
    term: term3.name,
    schoolYearId: year.id,
    type: 'test',
    maxScore: 20,
    cbtExamId: exam.id,
    published: true,
  };
  const link = (data) =>
    api
      .post('/api/records/assessments')
      .set('Authorization', tokens.teacher)
      .send(data);
  await link({ ...payload, term: term.name }).expect(409);
  const resultsPath = 'cbt/exams/' + exam.id + '/results';
  await get('student', resultsPath, 403);
  const practice = await get('teacher', resultsPath);
  assert.equal(practice.assessment, null);
  assert.equal(practice.results.find(r=>r._id===attempt.id).transferred, undefined);
  const linked = (await link(payload).expect(201)).body.assessment;
  await link(payload).expect(409);
  const markedSheet = await get('teacher', resultsPath);
  const markedRow = markedSheet.results.find(r=>r._id===attempt.id);
  assert.equal(markedRow.transferred, 20);
  assert.equal(markedRow.grade, 'Meeting');
  assert.equal(markedRow.studentId.admissionNumber, student.admissionNumber);
  assert.equal(markedRow.answers, undefined);
  assert.equal(markedRow.studentId.address, undefined);
  assert.equal(markedSheet.assessment.term, term3.name);
  const lookup = await get('teacher', 'records/grades');
  assert.equal(
    lookup.grades.find((g) => g.assessmentId._id === linked._id).score,
    20,
  );
  await api
    .post('/api/records/grades')
    .set('Authorization', tokens.teacher)
    .send({ studentId: student.id, assessmentId: linked._id, score: 7 })
    .expect(409);
  const final = await m('Assessment').create({
    classId: a.id,
    subjectId: maths.id,
    term: term3.name,
    schoolYearId: year.id,
    type: 'exam',
    title: 'Final',
    maxScore: 100,
  });
  await m('Grade').create({
    studentId: student.id,
    assessmentId: final.id,
    score: 50,
    gradedBy: users.teacher.id,
  });
  const report = await api
    .post('/api/records/report-cards/' + student.id + '/publish')
    .set('Authorization', tokens.registrar)
    .send({ schoolYearId: year.id, term: term3.name })
    .expect(201);
  assert.equal(report.body.reportCard.subjects[0].cbt[0].score, 20);
  assert.equal(report.body.reportCard.average, 70);
  console.log('PASS question bank, access, linked marks and weighted report');
  const window7 = {
    startsAt: new Date(Date.now() + 3600000),
    endsAt: new Date(Date.now() + 7200000),
    durationMinutes: 45,
    published: true,
  };
  const postExam = (path, data, role = 'teacher') =>
    api
      .post('/api/cbt/exams' + path)
      .set('Authorization', tokens[role])
      .send(data);
  const makeDraft = async () => {
    const { body } = await postExam('', {
      ...window7,
      title: 'Scheduled maths',
      classId: a.id,
      subjectId: maths.id,
    }).expect(201);
    assert.equal(body.exam.published, false);
    return '/' + body.exam._id;
  };
  const paper = await makeDraft();
  const reschedule = (data) => postExam(paper + '/schedule', data);
  await reschedule(window7).expect(400);
  const addItem = (path) =>
    postExam(path + '/questions', {
      type: 'short_answer',
      questionText: 'Two plus three?',
      correctAnswer: '5',
      points: 1,
      order: 1,
    });
  await addItem(paper).expect(201);
  await reschedule({ ...window7, durationMinutes: 61 }).expect(400);
  await reschedule(window7).expect(200);
  await postExam(paper + '/schedule', { published: false }, 'student').expect(
    403,
  );
  await postExam(paper + '/start', {}, 'student').expect(400);
  await get('student', 'cbt/exams' + paper + '/questions', 403);
  await addItem(paper).expect(409);
  const clash = await makeDraft();
  await addItem(clash).expect(201);
  await postExam(clash + '/schedule', window7).expect(409);
  await reschedule({ published: false }).expect(200);
  await m('CbtExam').updateOne({ _id: exam.id }, { status: 'closed' });
  await reschedule({
    ...window7,
    startsAt: new Date(Date.now() - 60000),
  }).expect(200);
  await get('student', 'cbt/exams' + paper + '/questions', 403);
  await postExam(paper + '/start', {}, 'student').expect(201);
  const opened = await get('student', 'cbt/exams' + paper + '/questions');
  assert.equal(opened.questions.length, 1);
  assert.equal(opened.questions[0].correctAnswer, undefined);
  await reschedule({ published: false }).expect(409);
  const resumed = (await postExam(paper+'/start',{},'student').expect(200)).body.attempt;
  const savePath='/api/cbt/attempts/'+resumed.id+'/';
  const saveDraft=(session,sequence,answer,action='save')=>api.post(savePath+action)
    .set('Authorization',tokens.student)
    .send({session,sequence,answers:[{questionId:opened.questions[0].id,answer}]});
  const checkpoint=await saveDraft(resumed.session,2,'5').expect(200);
  assert.deepEqual(Object.keys(checkpoint.body),['savedAt']);
  await saveDraft(resumed.session,1,'6').expect(409);
  const personal=async()=> (await get('student','cbt/my-results')).results.find(r=>r._id===resumed.id);
  assert.equal((await personal()).score,undefined);
  assert.equal((await personal()).answers,undefined);
  const again=(await postExam(paper+'/start',{},'student').expect(200)).body.attempt;
  assert.equal(again.startedAt,resumed.startedAt);
  assert.deepEqual(again.draft,[{questionId:opened.questions[0].id,answer:'5'}]);
  await saveDraft(resumed.session,3,'7','submit').expect(409);
  await saveDraft(again.session,1,'5').expect(200);
  const past=new Date(Date.now()-1000);
  await m('CbtAttempt').updateOne({_id:resumed.id},{
    startedAt:new Date(Date.now()-46*60000),deadline:past,submittedAt:past
  });
  await saveDraft(again.session,2,'7','submit').expect(409);
  const recovered=await personal();
  assert.equal(recovered.status,'submitted');
  assert.equal(recovered.autoSubmitted,true);
  assert.equal(recovered.score,1);
  await saveDraft(again.session,3,'7').expect(409);
  console.log('PASS CBT recovery, private drafts, stale sessions and deadline protection');
  const otherSubject = await m('Subject').create({name:'Music theory',code:'MTHY'});
  const otherExam = await m('CbtExam').create({
    title:'Music',classId:a.id,subjectId:otherSubject.id,durationMinutes:30,
    startsAt:new Date(),endsAt:new Date(Date.now()+3600000),status:'open',published:true
  });
  await m('Assessment').create({...payload,subjectId:otherSubject.id,cbtExamId:otherExam.id,title:'Music'});
  await m('CbtAttempt').create({studentId:student.id,examId:otherExam.id,startedAt:new Date(),status:'submitted',score:7,maxScore:10,percentage:70});
  for(const [i,status] of ['submitted','in_progress','expired'].entries()){
    const extra=await m('Student').create({userId:new mongoose.Types.ObjectId(),admissionNumber:'IT'+i,admissionDate:new Date(),classId:a.id});
    await m('CbtAttempt').create({studentId:extra.id,examId:exam.id,status,startedAt:new Date(),score:0,maxScore:1,percentage:0,answers:[{questionId:q.id,answer:'',isCorrect:false}]});
  }
  const insights=(await get('teacher',resultsPath)).insights;
  assert.deepEqual(insights.subjects,[{name:'Mathematics',average:50,count:2,exams:1}]);
  assert.equal(insights.questions[0].correct,1);
  assert.equal(insights.questions[0].missed.length,1);
  assert.equal(insights.questions[0].blank,1);
  assert.equal(insights.questions[0].correctAnswer,undefined);
  assert.equal((await get('admin',resultsPath)).insights.subjects.length,2);
  await get('teacher','cbt/exams/'+otherExam.id+'/results',403);
  assert.deepEqual(practice.insights.subjects,[]);
  console.log('PASS CBT question analysis, subject scope and incomplete attempt exclusions');
  console.log('PASS CBT scheduling and attempt locks');
  console.log(
    'PASS portal access, class scope, restricted records and role-specific help',
  );
} finally {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
