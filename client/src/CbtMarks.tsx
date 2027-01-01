import { useEffect, useRef, useState } from 'react';
import {
  cbtExamResults,
  createRecordAssessment,
  schoolTerms,
  type AssessmentRecord,
  type CbtExamRecord,
  type SchoolClass,
  type SchoolTerm,
} from './api';

const labels = {
  submitted: 'Marked',
  not_started: 'Not started',
  expired: 'Expired',
  in_progress: 'In progress',
};
type Sheet = Awaited<ReturnType<typeof cbtExamResults>>;
export function CbtMarks({
  exam,
  schoolClass,
  linked,
}: {
  exam: CbtExamRecord;
  schoolClass?: SchoolClass;
  linked: () => Promise<void>;
}) {
  const [open, toggle] = useState(false);
  const [sheet, setSheet] = useState<Sheet>();
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [term, setTerm] = useState('');
  const [type, setType] = useState<AssessmentRecord['type']>('test');
  const [maximum, setMaximum] = useState('20');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, search] = useState('');
  const [filter, select] = useState('');
  const [limit, show] = useState(25);
  const year = schoolClass?.schoolYearId;
  const subjectId =
    typeof exam.subjectId === 'string' ? exam.subjectId : exam.subjectId?._id;
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      const data = await cbtExamResults(exam._id);
      setSheet(data);
      if (!data.assessment && year) setTerms((await schoolTerms(year)).terms);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load marks');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (open) void refresh();
  }, [open, year]);
  async function link(event: React.FormEvent) {
    event.preventDefault();
    if (!schoolClass || !year || !subjectId || !term || busy) return;
    if (
      !window.confirm(
        'Count ' +
          exam.title +
          ' for ' +
          schoolClass.name +
          ' in ' +
          term +
          ' as a ' +
          type +
          ' out of ' +
          maximum +
          '? This link cannot be changed here.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await createRecordAssessment({
        title: exam.title,
        classId: schoolClass._id,
        subjectId,
        schoolYearId: year,
        term,
        type,
        maxScore: Number(maximum),
        cbtExamId: exam._id,
        published: true,
      });
      await linked();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to link assessment');
    } finally {
      setBusy(false);
    }
  }
  const rows = sheet?.results ?? [];
  const name = (r: Sheet['results'][number]) =>
    [
      r.studentId.userId?.firstName,
      r.studentId.userId?.lastName,
      r.studentId.admissionNumber,
    ]
      .filter(Boolean)
      .join(' ');
  const [threshold, setThreshold] = useState(50);
  const [questionLimit, setQuestionLimit] = useState(5);
  const scored = rows.filter(
    (r) => r.status === 'submitted' && typeof r.percentage === 'number',
  );
  const scores = scored.map((r) => r.percentage!).sort((a, b) => a - b);
  const selectedQuestion = sheet?.insights?.questions.find(
    (q) => 'missed:' + q.id === filter,
  );
  const missed = new Set(selectedQuestion?.missed);
  const followUp = useRef<HTMLDivElement>(null);
  const below = scored.filter((r) => r.percentage! < threshold).length;
  function focusRows(value: string) {
    if (value) requestAnimationFrame(() => followUp.current?.scrollIntoView({block:'center'}));
    search('');
    select(value);
    show(25);
  }
  const visible = rows.filter(
    (r) =>
      (!filter ||
        filter === r.status ||
        missed.has(r._id) ||
        (filter === 'support' &&
          r.status === 'submitted' &&
          r.percentage != null &&
          r.percentage < threshold)) &&
      name(r).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const assessment = sheet ? sheet.assessment : exam.assessment;
  return (
    <section className="cbt-card">
      <div className="cbt-actions">
        <button
          aria-expanded={open}
          aria-pressed={open}
          onClick={() => toggle(!open)}
        >
          {open ? 'Hide results' : 'Results & grading'}
        </button>
        <strong>
          {assessment
            ? assessment.term +
              ' · ' +
              assessment.type +
              ' / ' +
              assessment.maxScore
            : 'Practice only'}
        </strong>
      </div>
      {open && (
        <>
          {error && <p role="alert">{error}</p>}
          {busy && <p>Updating results…</p>}
          {sheet && !assessment && (
            <details>
              <summary>Count this CBT towards term grades</summary>
              <p>
                Existing and future submissions will count automatically. The
                school’s category weights apply when reports are generated.
                Missing and expired attempts receive no transferred mark.
              </p>
              {!year || !subjectId ? (
                <p>Check the class and subject before linking.</p>
              ) : !terms.length ? (
                <p>Check that this session has configured terms.</p>
              ) : (
                <form onSubmit={link}>
                  <div className="editor-fields">
                    <label>
                      Term
                      <select
                        required
                        value={term}
                        onChange={(e) => setTerm(e.target.value)}
                      >
                        <option value="">Choose term</option>
                        {terms.map((t) => (
                          <option key={t._id}>{t.name}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Category
                      <select
                        value={type}
                        onChange={(e) =>
                          setType(e.target.value as AssessmentRecord['type'])
                        }
                      >
                        {['test', 'exam', 'assignment', 'project'].map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Marks available
                      <input
                        required
                        type="number"
                        min="1"
                        value={maximum}
                        onChange={(e) => setMaximum(e.target.value)}
                      />
                    </label>
                  </div>
                  <p>
                    For example, 80% earns{' '}
                    {Number((Number(maximum) * 0.8).toFixed(2))} out of{' '}
                    {maximum || 0} before weighting.
                  </p>
                  <button className="save-content" disabled={busy || !term}>
                    Link to Grades
                  </button>
                </form>
              )}
            </details>
          )}
          {assessment && (
            <p>
              Submitted marks count in Grades. Report cards use the school’s
              weighting when generated. Published reports stay unchanged.
            </p>
          )}
          {sheet?.insights && (
            <div className="cbt-insights">
              <div className="cbt-actions">
                <strong>{schoolClass?.name} · Exam performance</strong>
                <span>{scored.length} scored</span>
              </div>
              {!scored.length ? (
                <p>
                  Performance will appear after the first marked submission.
                </p>
              ) : (
                <>
                  <div className="cbt-stats">
                    <div>
                      Class average
                      <b>
                        {(
                          scores.reduce((a, b) => a + b, 0) / scores.length
                        ).toFixed(1)}
                        %
                      </b>
                    </div>
                    <div>
                      Median
                      <b>
                        {(
                          (scores[Math.floor((scores.length - 1) / 2)] +
                            scores[Math.floor(scores.length / 2)]) /
                          2
                        ).toFixed(1)}
                        %
                      </b>
                    </div>
                    <div>
                      Score range
                      <b>
                        {scores[0]}–{scores[scores.length - 1]}%
                      </b>
                    </div>
                  </div>
                  <div className="cbt-actions">
                    <label>
                      Follow up below{' '}
                      <select
                        aria-label="Follow-up threshold"
                        value={threshold}
                        onChange={(e) => setThreshold(+e.target.value)}
                      >
                        {[30, 40, 50, 60, 70, 80, 90].map((n) => (
                          <option value={n} key={n}>
                            {n}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      aria-pressed={filter === 'support'}
                      onClick={() => focusRows('support')}
                    >
                      View {below} {below===1?'student':'students'}
                    </button>
                  </div>
                  <small>
                    This filter does not change grades. Only submitted scores
                    are included.
                  </small>
                  <details>
                    <summary>Questions to revisit · hardest first</summary>
                    <p>
                      Select a question to see students who missed it, including
                      blank answers.
                    </p>
                    {sheet.insights.questions
                      .slice(0, questionLimit)
                      .map((q) => (
                        <button
                          type="button"
                          key={q.id}
                          className="cbt-question-stat"
                          disabled={!q.missed.length}
                          aria-pressed={selectedQuestion?.id === q.id}
                          onClick={() => focusRows('missed:' + q.id)}
                        >
                          <strong>
                            Q{q.order} · {q.text}
                          </strong>
                          <progress
                            max={q.correct + q.missed.length || 1}
                            value={q.correct}
                            aria-label="Correct answers"
                          />
                          <span>
                            {q.correct} correct · {q.missed.length - q.blank}{' '}
                            incorrect · {q.blank} blank
                          </span>
                        </button>
                      ))}
                    {sheet.insights.questions.length > questionLimit && (
                      <button
                        className="save-content"
                        onClick={() => setQuestionLimit(questionLimit + 10)}
                      >
                        More questions
                      </button>
                    )}
                  </details>
                </>
              )}
              {assessment && sheet.insights.subjects.length > 0 && (
                <details>
                  <summary>Subject averages · {assessment.term}</summary>
                  <p>
                    Each marked submission counts equally across linked CBTs for
                    this class and term, before report weighting. Only subjects
                    you manage appear.
                  </p>
                  {sheet.insights.subjects.map((s, i) => (
                    <div className="cbt-subject-stat" key={i}>
                      <strong>
                        {s.name} · {s.average.toFixed(1)}%
                      </strong>
                      <progress
                        max={100}
                        value={s.average}
                        aria-label={s.name}
                      />
                      <small>
                        {s.count} {s.count===1?'submission':'submissions'} across {s.exams} {s.exams===1?'CBT':'CBTs'}
                      </small>
                    </div>
                  ))}
                </details>
              )}
            </div>
          )}
          {(filter === 'support' || selectedQuestion) && (
            <div ref={followUp} className="cbt-actions" role="status">
              <strong>
                {selectedQuestion
                  ? 'Missed Q' + selectedQuestion.order
                  : 'Below ' + threshold + '%'}{' '}
                · {visible.length} {visible.length===1?'match':'matches'}
              </strong>
              <button onClick={() => focusRows('')}>Show all students</button>
            </div>
          )}
          <div className="cbt-actions">
            <strong>
              {rows.filter((r) => r.status === 'submitted').length} of{' '}
              {rows.length} marked
            </strong>
            <button disabled={busy} onClick={() => void refresh()}>
              Refresh marks
            </button>
            <input
              type="search"
              placeholder="Name or admission number"
              aria-label="Find student"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Attempt status"
              value={filter}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">All students</option>
              <option value="support">Below {threshold}%</option>
              {selectedQuestion && (
                <option value={filter}>Missed Q{selectedQuestion.order}</option>
              )}
              {Object.entries(labels).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </div>
          {!busy && !visible.length && <p>No matching students.</p>}
          {visible.slice(0, limit).map((r) => (
            <div
              className="cbt-actions"
              key={r._id}
              style={{ borderTop: '1px solid #dce7e4', paddingTop: 10 }}
            >
              <strong style={{ flex: '1 1 190px' }}>{name(r)}</strong>
              <span>{labels[r.status]}</span>
              {r.status === 'submitted' && (
                <span>
                  {r.score}/{r.maxScore} · {r.percentage}% {r.grade}
                </span>
              )}
              {assessment && (
                <strong className="cbt-tag">
                  Grades ·{' '}
                  {r.transferred == null
                    ? '—'
                    : Number(r.transferred.toFixed(2)) +
                      '/' +
                      assessment.maxScore}
                </strong>
              )}
            </div>
          ))}
          {visible.length > limit && (
            <button className="save-content" onClick={() => show(limit + 25)}>
              Load more
            </button>
          )}
        </>
      )}
    </section>
  );
}
