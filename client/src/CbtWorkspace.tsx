import { CbtMarks } from './CbtMarks';
import './cbt.css';
import { request } from './api';
const wat = (ms: number) => new Date(ms + 3600000).toISOString().slice(0, 16);
const instant = (value: string) => new Date(value + '+01:00').toISOString();
import { QuestionBank } from './QuestionBank';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  addCbtQuestion,
  cbtExamQuestions,
  cbtExams,
  createCbtExam,
  myCbtResults,
  schoolClasses,
  schoolSubjects,
  startCbtExam,
  submitCbtExam,
  type CbtExamRecord,
  type CbtQuestionRecord,
  type SchoolClass,
  type SchoolSubject,
  type SessionUser,
} from './api';

const defaultExamForm = () => ({
  title: '',
  instructions: '',
  subjectId: '',
  classId: '',
  durationMinutes: 45,
  startsAt: wat(Date.now() + 86400000).slice(0, 10) + 'T09:00',
  endsAt: wat(Date.now() + 86400000).slice(0, 10) + 'T10:00',
  published: false,
});

const defaultQuestionForm = () => ({
  questionText: '',
  type: 'multiple_choice' as CbtQuestionRecord['type'],
  options: 'A, B, C, D',
  correctAnswer: '',
  points: 5,
  order: 1,
});

function formatDateTime(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-GB', {
        timeZone: 'Africa/Lagos',
        dateStyle: 'medium',
        timeStyle: 'short',
      }) + ' WAT';
}

export function CbtWorkspace({ user }: { user: SessionUser }) {
  const roles = user.roles?.map((role) => role.name) ?? [];
  const isTeacher = roles.some((role) =>
    ['teacher', 'head_teacher', 'admin', 'super_admin'].includes(role),
  );
  const isStudent = roles.includes('student');

  const [exams, setExams] = useState<CbtExamRecord[]>([]);
  const [examResults, setExamResults] = useState<
    Array<{
      _id: string;
      startedAt?: string;
      assessment?: CbtExamRecord['assessment'];
      examId?: {
        _id: string;
        title: string;
        subjectId?: { name: string; code?: string };
      };
      score?: number;
      maxScore?: number;
      percentage?: number;
      grade?: string;
      gradeRemark?: string;
      status?: string;
      submittedAt?: string;
    }>
  >([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [questions, setQuestions] = useState<CbtQuestionRecord[]>([]);
  const [examForm, setExamForm] = useState(defaultExamForm());
  const [questionForm, setQuestionForm] = useState(defaultQuestionForm());
  const [attempt, setAttempt] = useState<{
    session: number;
    id: string;
    startedAt: string;
    status: string;
  } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');

  const selectedExam = useMemo(
    () => exams.find((exam) => exam._id === selectedExamId) ?? null,
    [exams, selectedExamId],
  );

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      if (isTeacher) {
        const [examData, subjectData, classData] = await Promise.all([
          cbtExams(),
          schoolSubjects(),
          schoolClasses(),
        ]);
        setOffset(
          Date.parse(examData.serverNow || new Date().toISOString()) -
            Date.now(),
        );
        setExams(examData.exams);
        setSubjects(subjectData.subjects);
        setClasses(classData.classes);
        return;
      }
      if (isStudent) {
        const [examData, resultData] = await Promise.all([
          cbtExams(),
          myCbtResults(),
        ]);
        setOffset(
          Date.parse(examData.serverNow || new Date().toISOString()) -
            Date.now(),
        );
        setExams(examData.exams);
        setExamResults(resultData.results);
        return;
      }
      const examData = await cbtExams();
      setOffset(
        Date.parse(examData.serverNow || new Date().toISOString()) - Date.now(),
      );
      setExams(examData.exams);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load CBT data',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [user.id]);

  const [view, setView] = useState('list');
  const [filter, setFilter] = useState('All'),
    [group, setGroup] = useState('');
  const [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [minutes, setMinutes] = useState(45);
  const [offset, setOffset] = useState(0),
    [tick, setTick] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), attempt ? 1000 : 5000);
    return () => clearInterval(id);
  }, [attempt]);
  const now = tick + offset;
  const prior = (exam: CbtExamRecord) =>
    examResults.find((r) => r.examId?._id === exam._id);
  function stage(e: CbtExamRecord) {
    const r = prior(e);
    if (r?.status === 'submitted') return 'Submitted';
    if (
      e.status === 'closed' ||
      r?.status === 'expired' ||
      (r?.startedAt &&
        Date.parse(r.startedAt) + e.durationMinutes * 60000 <= now)
    )
      return 'Ended';
    if (!e.published || e.status === 'draft') return 'Draft';
    return Date.parse(e.endsAt) <= now
      ? 'Ended'
      : Date.parse(e.startsAt) > now
        ? 'Upcoming'
        : 'Live';
  }
  const rank = ['Live', 'Upcoming', 'Draft', 'Ended', 'Submitted'];
  const visible = exams
    .filter(
      (e) =>
        (!group || e.classId === group) &&
        (filter === 'All' || filter === stage(e)),
    )
    .sort(
      (a, b) =>
        rank.indexOf(stage(a)) - rank.indexOf(stage(b)) ||
        Date.parse(a.startsAt) - Date.parse(b.startsAt),
    );
  const remaining =
    selectedExam && attempt
      ? Math.max(
          0,
          Math.ceil(
            (Math.min(
              Date.parse(selectedExam.endsAt),
              Date.parse(attempt.startedAt) +
                selectedExam.durationMinutes * 60000,
            ) -
              now) /
              1000,
          ),
        )
      : 0;
  function navigate(page: string) {
    setView(page);
    setError('');
    setStatusMessage('');
    setSelectedExamId('');
    setQuestions([]);
    setQuestionForm(defaultQuestionForm());
    setResult(null);
    setAttempt(null);
    setAnswers({});
  }
  function prepare(exam: CbtExamRecord) {
    navigate('exam');
    setSelectedExamId(exam._id);
    setStart(wat(Date.parse(exam.startsAt)));
    setEnd(wat(Date.parse(exam.endsAt)));
    setMinutes(exam.durationMinutes);
  }
  async function schedule(published: boolean) {
    setSaving(true);
    setError('');
    setStatusMessage('');
    try {
      const payload = published
        ? {
            published,
            startsAt: instant(start),
            endsAt: instant(end),
            durationMinutes: minutes,
          }
        : { published };
      await request('/cbt/exams/' + selectedExamId + '/schedule', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await loadData();
      setStatusMessage(
        published
          ? 'Schedule saved. Students can now see this exam.'
          : 'Draft saved. You can edit the questions.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update schedule');
    } finally {
      setSaving(false);
    }
  }
  async function openExam(exam: CbtExamRecord) {
    setSaving(true);
    setError('');
    try {
      const started = isStudent ? await startCbtExam(exam._id) : null;
      const data = await cbtExamQuestions(exam._id);
      prepare(exam);
      setQuestions(data.questions);
      setTick(Date.now());
      setAttempt(started?.attempt ?? null);
      if (started) {
        const a = started.attempt;
        setOffset(Date.parse(started.serverNow) - Date.now());
        const remote = Object.fromEntries(
          (a.draft ?? []).map((d) => [d.questionId, d.answer]),
        );
        let restored = remote;
        try {
          const raw = sessionStorage.getItem('cbt:' + a.id);
          const local = raw ? JSON.parse(raw) : null;
          if (
            local?.pending &&
            local.session === a.session - 1 &&
            local.base === a.savedAt
          )
            restored = local.answers;
          else if (local && !local.session && !a.savedAt) restored = local;
        } catch {
          /* Use server copy. */
        }
        setAnswers(restored);
        setSync(a.savedAt ? 'Saved to school server' : 'Ready');
        base.current = a.savedAt;
        confirmed.current = remote;
      }
    } catch (examError) {
      setError(
        examError instanceof Error
          ? examError.message
          : 'Unable to open the exam',
      );
    } finally {
      setSaving(false);
    }
  }

  const [result, setResult] = useState<{
    score: number;
    maxScore: number;
    percentage: number;
    grade?: string;
    gradeRemark?: string;
    status: string;
    submittedAt?: string;
  } | null>(null);

  async function createExam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setStatusMessage('');
    try {
      const payload = {
        ...examForm,
        startsAt: instant(examForm.startsAt),
        endsAt: instant(examForm.endsAt),
        subjectId: examForm.subjectId,
        classId: examForm.classId,
      };
      const created = await createCbtExam(payload);
      setExams((current) => [
        created.exam,
        ...current.filter((exam) => exam._id !== created.exam._id),
      ]);
      setExamForm(defaultExamForm());
      prepare(created.exam);
      setQuestionForm(defaultQuestionForm());
      setQuestions([]);
      setStatusMessage(
        'Exam created. Add questions below to make it ready for students.',
      );
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'Unable to create exam',
      );
    } finally {
      setSaving(false);
    }
  }

  async function addQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedExamId) {
      setError('Choose an exam before adding a question');
      return;
    }
    setSaving(true);
    setError('');
    setStatusMessage('');
    try {
      const payload = {
        ...questionForm,
        order: 1 + Math.max(0, ...questions.map((q) => q.order)),
        options:
          questionForm.type === 'multiple_choice'
            ? questionForm.options
                .split(',')
                .map((value) => value.trim())
                .filter(Boolean)
            : questionForm.type === 'true_false'
              ? ['True', 'False']
              : [],
        correctAnswer: questionForm.correctAnswer.trim(),
        points: Number(questionForm.points),
      };
      const created = await addCbtQuestion(selectedExamId, payload);
      setQuestions((current) =>
        [...current, created.question].sort(
          (left, right) => left.order - right.order,
        ),
      );
      setQuestionForm({
        ...defaultQuestionForm(),
        order: created.question.order + 1,
      });
      setStatusMessage('Question added to the exam.');
    } catch (questionError) {
      setError(
        questionError instanceof Error
          ? questionError.message
          : 'Unable to add question',
      );
    } finally {
      setSaving(false);
    }
  }

  function updateAnswer(questionId: string, value: string) {
    setAnswers((current) => ({ ...current, [questionId]: value }));
  }

  const automatic = useRef('');
  const [sync, setSync] = useState('');
  const base = useRef<string | undefined>(undefined);
  const confirmed = useRef<Record<string, string>>({});
  const latest = useRef(answers);
  const active =
    !!attempt && attempt.status === 'in_progress' && !result && remaining > 0;
  useEffect(() => {
    latest.current = answers;
    if (!attempt || !active || confirmed.current === answers) return;
    try {
      sessionStorage.setItem(
        'cbt:' + attempt.id,
        JSON.stringify({
          pending: true,
          session: attempt.session,
          base: base.current,
          answers,
        }),
      );
    } catch {
      /* Keep in memory if storage is unavailable. */
    }
    setSync(navigator.onLine ? 'Saving…' : 'Offline · waiting to reconnect');
  }, [attempt, active, answers]);
  useEffect(() => {
    if (!attempt || !active) return;
    let stopped = false,
      sequence = 0,
      sending = false;
    let retryAt = 0;
    const save = async () => {
      const copy = latest.current;
      if (
        stopped ||
        sending ||
        copy === confirmed.current ||
        Date.now() < retryAt
      )
        return;
      if (!navigator.onLine) {
        setSync('Offline · waiting to reconnect');
        return;
      }
      sending = true;
      try {
        const saved = await request<{ savedAt: string }>(
          '/cbt/attempts/' + attempt.id + '/save',
          {
            method: 'POST',
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              session: attempt.session,
              sequence: ++sequence,
              answers: Object.entries(copy).map(([questionId, answer]) => ({
                questionId,
                answer,
              })),
            }),
          },
        );
        if (stopped) return;
        base.current = saved.savedAt;
        confirmed.current = copy;
        try {
          if (copy === latest.current)
            sessionStorage.removeItem('cbt:' + attempt.id);
          else
            sessionStorage.setItem(
              'cbt:' + attempt.id,
              JSON.stringify({
                pending: true,
                session: attempt.session,
                base: saved.savedAt,
                answers: latest.current,
              }),
            );
        } catch {
          /* Server copy is safe. */
        }
        setSync(copy === latest.current ? 'Saved to school server' : 'Saving…');
      } catch (e) {
        if (stopped) return;
        if (e instanceof Error && e.message.startsWith('Attempt')) {
          stopped = true;
          setSync(e.message);
        } else {
          setSync('Save unconfirmed · retrying automatically');
          retryAt = Date.now() + 3000;
        }
      } finally {
        sending = false;
      }
    };
    const resume = () => {
      retryAt = 0;
      if (navigator.onLine && confirmed.current === latest.current)
        setSync(base.current ? 'Saved to school server' : 'Ready');
      void save();
    };
    const offline = () =>
      setSync('Offline · only server saves count at the deadline');
    const timer = setInterval(save, 1200);
    window.addEventListener('online', resume);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', resume);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [attempt, active]);
  useEffect(() => {
    if (
      attempt?.status === 'in_progress' &&
      !result &&
      !saving &&
      remaining <= 3 &&
      remaining > 0 &&
      automatic.current !== attempt.id
    ) {
      automatic.current = attempt.id;
      void submitAnswers();
    }
  }, [attempt, remaining, saving, result]);

  async function submitAnswers(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!attempt) {
      setError('Start the exam before submitting your answers.');
      return;
    }
    setSaving(true);
    setError('');
    setStatusMessage('');
    try {
      const payload = questions.map((question) => ({
        questionId: question.id,
        answer: answers[question.id] ?? '',
      }));
      const response = await submitCbtExam(
        attempt.id,
        attempt.session,
        payload,
      );
      try {
        sessionStorage.removeItem('cbt:' + attempt.id);
      } catch {
        /* Storage unavailable. */
      }
      setResult(response.result);
      await loadData();
      setAttempt((current) =>
        current ? { ...current, status: response.result.status } : current,
      );
      setStatusMessage(
        response.result.status === 'expired'
          ? 'Submission arrived after the deadline and does not count.'
          : `Submitted. Score: ${response.result.score}/${response.result.maxScore} (${response.result.percentage}%).`,
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Unable to submit exam',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="content-manager">
        <p className="muted">Loading CBT workspace...</p>
      </section>
    );
  }

  return (
    <section className="content-manager">
      <div className="content-manager-heading">
        <div>
          <small>ASSESSMENTS</small>
          <h2>{isStudent ? 'CBT assessments' : 'Assessment workspace'}</h2>
          <p>
            {isStudent
              ? 'Take your available assessments and review your recent results.'
              : 'Create exams and reuse questions. Open an exam to review results or count it towards term grades.'}
          </p>
        </div>
      </div>

      {error && (
        <p className="content-manager-message error" role="alert">
          {error}
        </p>
      )}
      {statusMessage && (
        <p className="content-manager-message" role="status">
          {statusMessage}
        </p>
      )}

      {isTeacher && (
        <div className="cbt-actions">
          <button
            disabled={saving}
            aria-pressed={view === 'list'}
            onClick={() => navigate('list')}
          >
            Exam schedule
          </button>
          <button
            disabled={saving}
            aria-pressed={view === 'new'}
            onClick={() => navigate('new')}
          >
            New exam
          </button>
          <button
            disabled={saving}
            aria-pressed={view === 'bank'}
            onClick={() => navigate('bank')}
          >
            Question bank
          </button>
        </div>
      )}
      {view === 'list' && (
        <>
          <div className="cbt-actions">
            <select
              aria-label="Exam status"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {[
                'All',
                ...(isTeacher ? ['Draft'] : []),
                'Upcoming',
                'Live',
                'Ended',
                ...(isStudent ? ['Submitted'] : []),
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {isTeacher && (
              <select
                aria-label="Class"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
              >
                <option value="">All classes</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <button disabled={saving} onClick={() => void loadData()}>
              Refresh
            </button>
          </div>
          <div className="cbt-grid">
            {!visible.length && <p>No exams in this view.</p>}
            {visible.map((exam) => {
              const phase = stage(exam);
              const previous = prior(exam);
              return (
                <article className="cbt-card" key={exam._id}>
                  <div className="cbt-actions">
                    <strong className={'cbt-tag ' + phase}>{phase}</strong>
                    <span>{exam.durationMinutes} min</span>
                  </div>
                  <h3>{exam.title}</h3>
                  <span>
                    {typeof exam.subjectId === 'object'
                      ? exam.subjectId?.name
                      : subjects.find((s) => s._id === exam.subjectId)
                          ?.name}{' '}
                    {classes.find((c) => c._id === exam.classId)?.name}
                  </span>
                  {phase !== 'Draft' && (
                    <div>
                      Opens {formatDateTime(exam.startsAt)}
                      <br />
                      Closes {formatDateTime(exam.endsAt)}
                    </div>
                  )}
                  <small>
                    {exam.assessment
                      ? 'Linked to ' +
                        exam.assessment.term +
                        ' · ' +
                        exam.assessment.type +
                        ' / ' +
                        exam.assessment.maxScore
                      : 'Standalone CBT'}
                  </small>
                  {isTeacher && (
                    <button
                      className="save-content"
                      disabled={saving}
                      onClick={() => void openExam(exam)}
                    >
                      {phase === 'Draft' ? 'Prepare exam' : 'View exam'}
                    </button>
                  )}
                  {isStudent && (
                    <>
                      <p>{exam.instructions}</p>
                      {phase === 'Live' && (
                        <>
                          <small>
                            Submit before the timer expires or the exam closes,
                            whichever comes first.
                          </small>
                          <button
                            className="save-content"
                            disabled={saving}
                            onClick={() => {
                              if (
                                window.confirm(
                                  'Start or resume ' +
                                    exam.title +
                                    '? The timer continues if you leave. Only the latest tab can save. At timeout, the last server save counts.',
                                )
                              )
                                void openExam(exam);
                            }}
                          >
                            {previous ? 'Resume exam' : 'Start exam'}
                          </button>
                        </>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {view === 'exam' && selectedExam && isTeacher && (
        <section className="cbt-card">
          <small>
            {stage(selectedExam)} · {questions.length} questions ·{' '}
            {questions.reduce((n, q) => n + q.points, 0)} marks
          </small>
          <h3>{selectedExam.title}</h3>
          <p>{selectedExam.instructions}</p>
          <CbtMarks
            key={selectedExam._id}
            exam={selectedExam}
            schoolClass={classes.find((c) => c._id === selectedExam.classId)}
            linked={loadData}
          />
          {selectedExam.locked ? (
            <p>The schedule is locked because students have started.</p>
          ) : (
            <>
              <div className="editor-fields">
                <label>
                  Opens (WAT)
                  <input
                    type="datetime-local"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label>
                  Closes (WAT)
                  <input
                    type="datetime-local"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
                <label>
                  Duration in minutes
                  <input
                    type="number"
                    min="1"
                    value={minutes || ''}
                    onChange={(e) => setMinutes(+e.target.value)}
                  />
                </label>
              </div>
              <div className="cbt-actions">
                {[15, 30, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    aria-pressed={minutes === m}
                    onClick={() => setMinutes(m)}
                  >
                    {m} min
                  </button>
                ))}
                <button
                  disabled={!start || minutes < 1 || minutes > 1440}
                  onClick={() =>
                    setEnd(wat(Date.parse(instant(start)) + minutes * 60000))
                  }
                >
                  Close after duration
                </button>
              </div>
              <div className="cbt-actions">
                <button
                  disabled={
                    saving || !questions.length || !start || !end || minutes < 1
                  }
                  aria-pressed="true"
                  onClick={() => void schedule(true)}
                >
                  {selectedExam.published
                    ? 'Update schedule'
                    : 'Publish to class'}
                </button>
                {selectedExam.published ? (
                  <button
                    disabled={saving}
                    onClick={() => void schedule(false)}
                  >
                    Return to draft
                  </button>
                ) : (
                  <span>
                    {questions.length
                      ? 'Students will see the schedule when published.'
                      : 'Add your first question below to enable publishing.'}
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {isTeacher &&
        (view === 'bank' ||
          (view === 'exam' &&
            selectedExam &&
            !selectedExam.published &&
            !selectedExam.locked)) && (
          <QuestionBank
            key={selectedExamId}
            classes={classes}
            subjects={subjects}
            exam={selectedExam}
            questions={questions}
            added={(q) => {
              setQuestions((old) => [...old, q]);
              setQuestionForm((old) => ({ ...old, order: q.order + 1 }));
            }}
          />
        )}
      {isTeacher && view === 'new' && (
        <form className="branding-editor" onSubmit={createExam}>
          <div className="branding-header">
            <div>
              <small>NEW EXAM</small>
              <h3>Create a private draft</h3>
            </div>
            <button className="save-content" type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save draft'}
            </button>
          </div>
          <div className="editor-fields">
            <label>
              Title
              <input
                value={examForm.title}
                onChange={(event) =>
                  setExamForm((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                required
              />
            </label>
            <label>
              Duration (minutes)
              <input
                type="number"
                min={1}
                value={examForm.durationMinutes}
                onChange={(event) =>
                  setExamForm((current) => ({
                    ...current,
                    durationMinutes: Number(event.target.value) || 1,
                  }))
                }
                required
              />
            </label>
            <label>
              Subject
              <select
                value={examForm.subjectId}
                onChange={(event) =>
                  setExamForm((current) => ({
                    ...current,
                    subjectId: event.target.value,
                  }))
                }
                required
              >
                <option value="">Select a subject</option>
                {subjects.map((subject) => (
                  <option value={subject._id} key={subject._id}>
                    {subject.name} ({subject.code})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Class
              <select
                value={examForm.classId}
                onChange={(event) =>
                  setExamForm((current) => ({
                    ...current,
                    classId: event.target.value,
                  }))
                }
                required
              >
                <option value="">Select a class</option>
                {classes.map((schoolClass) => (
                  <option value={schoolClass._id} key={schoolClass._id}>
                    {schoolClass.name} · {schoolClass.level}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide-field">
              Instructions
              <textarea
                rows={4}
                value={examForm.instructions}
                onChange={(event) =>
                  setExamForm((current) => ({
                    ...current,
                    instructions: event.target.value,
                  }))
                }
              />
            </label>
          </div>
        </form>
      )}

      {view === 'exam' && (
        <section className="cbt-card">
          {isStudent && selectedExam && (
            <>
              <div className="managed-list-title">
                <strong>{selectedExam.title}</strong>
              </div>
              <p className="muted">
                {selectedExam.instructions || 'No additional instructions.'}
              </p>
              {attempt?.status === 'in_progress' && (
                <div className="cbt-clock">
                  {Math.floor(remaining / 60)}:
                  {String(remaining % 60).padStart(2, '0')} remaining ·{' '}
                  {Object.values(answers).filter((a) => a.trim()).length} of{' '}
                  {questions.length} answered · Auto-submit at 3 seconds
                  <div role="status">{remaining ? sync : 'Time ended'}</div>
                </div>
              )}
              {(!remaining || result) && (
                <button
                  className="save-content"
                  onClick={() => {
                    navigate('list');
                    void loadData();
                  }}
                >
                  Back to exams
                </button>
              )}
              {questions.length && remaining && !result ? (
                <form onSubmit={submitAnswers}>
                  <fieldset
                    disabled={saving}
                    style={{ border: 0, padding: 0, minWidth: 0 }}
                  >
                    {' '}
                    <div className="editor-fields">
                      {' '}
                      {questions.map((question, index) => (
                        <div className="wide-field" key={question.id}>
                          <label>
                            Question {index + 1} ({question.points} pts)
                            <strong>{question.questionText}</strong>
                          </label>
                          {question.type === 'multiple_choice' &&
                            question.options.map((option) => (
                              <label key={option} className="muted">
                                <input
                                  type="radio"
                                  name={question.id}
                                  value={option}
                                  checked={answers[question.id] === option}
                                  onChange={(event) =>
                                    updateAnswer(
                                      question.id,
                                      event.target.value,
                                    )
                                  }
                                />{' '}
                                {option}
                              </label>
                            ))}
                          {question.type === 'true_false' &&
                            ['True', 'False'].map((option) => (
                              <label key={option} className="muted">
                                <input
                                  type="radio"
                                  name={question.id}
                                  value={option}
                                  checked={answers[question.id] === option}
                                  onChange={(event) =>
                                    updateAnswer(
                                      question.id,
                                      event.target.value,
                                    )
                                  }
                                />{' '}
                                {option}
                              </label>
                            ))}
                          {question.type === 'short_answer' && (
                            <textarea
                              rows={3}
                              value={answers[question.id] ?? ''}
                              onChange={(event) =>
                                updateAnswer(question.id, event.target.value)
                              }
                              placeholder="Type your answer here"
                            />
                          )}
                        </div>
                      ))}{' '}
                    </div>
                    <button
                      className="save-content"
                      type="submit"
                      disabled={saving}
                    >
                      {saving ? 'Submitting...' : 'Submit answers'}
                    </button>
                  </fieldset>
                </form>
              ) : (
                !result && (
                  <p>
                    Only answers saved to the server before time ended count.
                    Reconnect and open your results to confirm.
                  </p>
                )
              )}
              {result?.status === 'submitted' && (
                <div className="content-manager-message">
                  <strong>Result:</strong> {result.score}/{result.maxScore} (
                  {result.percentage}%){' '}
                  {[result.grade, result.gradeRemark]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </>
          )}

          {isTeacher && selectedExam && (
            <>
              {!selectedExam.published && !selectedExam.locked && (
                <>
                  {' '}
                  <div className="managed-list-title">
                    <strong>Add question</strong>
                  </div>
                  <form onSubmit={addQuestion} className="content-editor">
                    <div className="editor-fields">
                      <label className="wide-field">
                        Question
                        <textarea
                          rows={3}
                          value={questionForm.questionText}
                          onChange={(event) =>
                            setQuestionForm((current) => ({
                              ...current,
                              questionText: event.target.value,
                            }))
                          }
                          required
                        />
                      </label>
                      <label>
                        Type
                        <select
                          value={questionForm.type}
                          onChange={(event) =>
                            setQuestionForm((current) => ({
                              ...current,
                              type: event.target
                                .value as CbtQuestionRecord['type'],
                            }))
                          }
                        >
                          <option value="multiple_choice">
                            Multiple choice
                          </option>
                          <option value="true_false">True / False</option>
                          <option value="short_answer">Short answer</option>
                        </select>
                      </label>
                      <label>
                        Points
                        <input
                          type="number"
                          min={1}
                          value={questionForm.points}
                          onChange={(event) =>
                            setQuestionForm((current) => ({
                              ...current,
                              points: Number(event.target.value) || 1,
                            }))
                          }
                          required
                        />
                      </label>
                      {questionForm.type !== 'short_answer' && (
                        <label className="wide-field">
                          Options
                          <input
                            value={questionForm.options}
                            onChange={(event) =>
                              setQuestionForm((current) => ({
                                ...current,
                                options: event.target.value,
                              }))
                            }
                            placeholder={
                              questionForm.type === 'true_false'
                                ? 'True, False'
                                : 'A, B, C, D'
                            }
                          />
                        </label>
                      )}
                      <label className="wide-field">
                        Correct answer
                        <input
                          value={questionForm.correctAnswer}
                          onChange={(event) =>
                            setQuestionForm((current) => ({
                              ...current,
                              correctAnswer: event.target.value,
                            }))
                          }
                          required
                        />
                      </label>
                    </div>
                    <button
                      className="save-content"
                      type="submit"
                      disabled={saving}
                    >
                      {saving ? 'Saving...' : 'Add question'}
                    </button>
                  </form>
                </>
              )}
              {questions.length > 0 && (
                <div className="managed-list-title">
                  <strong>Exam questions</strong>
                </div>
              )}
              {questions.map((question, index) => (
                <article key={question.id} className="notice-item">
                  <strong>
                    {index + 1}. {question.questionText}
                  </strong>
                  <span>
                    {question.type} · {question.points} pts
                  </span>
                  <small>
                    {question.options.length
                      ? question.options.join(' | ')
                      : 'Short answer'}
                  </small>
                </article>
              ))}
            </>
          )}
        </section>
      )}
      {view === 'list' && (
        <div className="cbt-grid">
          {isStudent && examResults.some((r) => r.status === 'submitted') && (
            <div className="managed-list-title">
              <strong>Recent results</strong>
            </div>
          )}
          {isStudent &&
            examResults
              .filter((r) => r.status === 'submitted')
              .map((entry) => (
                <article key={entry._id} className="notice-item">
                  <strong>{entry.examId?.title ?? 'Assessment'}</strong>
                  <div>
                    {entry.assessment
                      ? entry.status === 'submitted'
                        ? 'Linked to ' +
                          entry.assessment.term +
                          ' · ' +
                          entry.assessment.type +
                          ' · ' +
                          Number(
                            (
                              ((entry.score ?? 0) * entry.assessment.maxScore) /
                              (entry.maxScore || 1)
                            ).toFixed(2),
                          ) +
                          '/' +
                          entry.assessment.maxScore
                        : 'No submitted mark transferred'
                      : 'Standalone CBT'}
                  </div>
                  <span>
                    {entry.percentage ?? 0}%{' '}
                    {[entry.grade, entry.gradeRemark]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <small>
                    {entry.status ?? 'completed'} ·{' '}
                    {entry.submittedAt
                      ? new Date(entry.submittedAt).toLocaleString()
                      : ''}
                  </small>
                </article>
              ))}
        </div>
      )}
    </section>
  );
}
