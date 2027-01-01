import { useEffect, useState } from 'react';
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
  const visible = rows.filter(
    (r) =>
      (!filter || filter === r.status) &&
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
