import { useEffect, useState } from 'react';
import {
  saveRecordGrade,
  type AssessmentRecord,
  type GradeRecord,
  type ClassEnrollment,
  type SchoolSubject,
} from './api';
import './assessment-tools.css';

type Props = {
  dirty: (state: boolean) => void;
  roster: ClassEnrollment[];
  assessments: AssessmentRecord[];
  grades: GradeRecord[];
  subjects: SchoolSubject[];
  term: string;
  onSaved: (grades: GradeRecord[]) => void;
  busy: boolean;
  lock: (value: boolean) => void;
};
const refId = (ref: string | { _id: string }) =>
  typeof ref === 'string' ? ref : ref._id;
export function StudentMarkSheet({
  dirty,
  roster,
  assessments,
  grades,
  subjects,
  term,
  onSaved,
  busy,
  lock,
}: Props) {
  const [query, search] = useState('');
  const [studentId, choose] = useState('');
  const [draft, set] = useState<
    Record<string, { score: string; remarks: string }>
  >({});
  const [notice, say] = useState('');
  const students = roster
    .map((r) => r.studentId)
    .filter((s) => s?.userId)
    .map((s) => ({
      id: s._id,
      name: [s.userId.firstName, s.userId.middleName, s.userId.lastName]
        .filter(Boolean)
        .join(' '),
      code: s.admissionNumber,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const matches = students.filter((s) =>
    (s.name + ' ' + s.code).toLowerCase().includes(query.toLowerCase().trim()),
  );
  const selected = students.find((s) => s.id === studentId) ?? matches[0];
  const rows = assessments
    .filter((a) => a.term === term && a.subjectId)
    .sort((a, b) => refId(a.subjectId).localeCompare(refId(b.subjectId)));
  const existing = new Map(
    grades
      .filter((g) => g.studentId === selected?.id && g.assessmentId)
      .map((g) => [refId(g.assessmentId), g]),
  );
  const key = (id: string) => selected.id + '/' + id;
  const unsaved = Object.keys(draft).length > 0;
  useEffect(() => {
    dirty(unsaved);
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, dirty]);
  const missingSubjects = subjects.filter(
    (s) => !rows.some((r) => refId(r.subjectId) === s._id),
  );
  const changed = selected
    ? rows.filter((r) => draft[key(r._id)] && !r.cbtExamId)
    : [];
  async function save() {
    if (!selected) return;
    lock(true);
    say('');
    const saved: GradeRecord[] = [];
    const failures: string[] = [];
    const next = { ...draft };
    for (const row of changed) {
      const value = draft[key(row._id)];
      try {
        const { grade } = await saveRecordGrade({
          assessmentId: row._id,
          studentId: selected.id,
          score: Number(value.score),
          remarks: value.remarks,
        });
        saved.push({ ...grade, assessmentId: row });
        delete next[key(row._id)];
      } catch (e) {
        failures.push(
          row.title + ' — ' + (e instanceof Error ? e.message : 'Save failed'),
        );
      }
    }
    set(next);
    onSaved(saved);
    say([saved.length + ' saved for ' + selected.name, ...failures].join('. '));
    lock(false);
  }
  return (
    <section className="mark-panel">
      <h3>Grade a student</h3>
      <p>
        {term} · {students.length} students · Grades follow the school scale.
      </p>
      {missingSubjects.length > 0 && (
        <details>
          <summary>
            Subjects without an assessment ({missingSubjects.length})
          </summary>
          <p>{missingSubjects.map((s) => s.name).join(', ')}</p>
          <p>Create an assessment below to add a score column.</p>
        </details>
      )}
      <div className="mark-fields">
        <label>
          Find student
          <input
            type="search"
            placeholder="Name or admission number"
            value={query}
            disabled={busy}
            onChange={(e) => {
              search(e.target.value);
              choose('');
              say('');
            }}
          />
        </label>
        <label>
          Student
          <select
            disabled={busy}
            value={selected?.id ?? ''}
            onChange={(e) => {
              choose(e.target.value);
              say('');
            }}
          >
            {matches.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.code}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!selected ? (
        <p>No matching students.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <h3>
            {selected.name} · {selected.code}
          </h3>
          {!rows.length && (
            <p>
              Create an assessment below to start recording marks for this term.
            </p>
          )}
          {rows.map((row) => {
            const g = existing.get(row._id);
            const subject =
              subjects.find((s) => s._id === refId(row.subjectId))?.name ??
              (typeof row.subjectId === 'object'
                ? row.subjectId.name
                : 'Subject');
            const d = draft[key(row._id)];
            const value = d ?? {
              score: g ? String(g.score) : '',
              remarks: g?.remarks ?? '',
            };
            function edit(patch: Partial<typeof value>) {
              set({ ...draft, [key(row._id)]: { ...value, ...patch } });
              say('');
            }
            return (
              <div key={row._id} className="mark-row">
                <div>
                  <strong>{subject}</strong>
                  <div>
                    {row.title} · {row.type}
                  </div>
                </div>
                {row.cbtExamId ? (
                  <span>
                    {g
                      ? g.remarks +
                        ' → ' +
                        Number(g.score.toFixed(2)) +
                        ' / ' +
                        row.maxScore
                      : 'CBT · awaiting submission'}
                  </span>
                ) : (
                  <>
                    <label>
                      Score / {row.maxScore}
                      <input
                        aria-label={subject + ' ' + row.title + ' score'}
                        disabled={busy}
                        type="number"
                        step="any"
                        min={0}
                        max={row.maxScore}
                        required={!!d}
                        value={value.score}
                        onChange={(e) => edit({ score: e.target.value })}
                      />
                    </label>
                    <label>
                      Remarks
                      <input
                        disabled={busy}
                        value={value.remarks}
                        onChange={(e) => edit({ remarks: e.target.value })}
                      />
                    </label>
                  </>
                )}
                <strong>{d ? 'Unsaved' : (g?.grade ?? '—')}</strong>
              </div>
            );
          })}
          <div className="mark-actions">
            <button className="primary" disabled={busy || !changed.length}>
              {busy ? 'Saving…' : 'Save marks (' + changed.length + ')'}
            </button>
            <button
              type="button"
              disabled={busy || matches.indexOf(selected) >= matches.length - 1}
              onClick={() => {
                choose(matches[matches.indexOf(selected) + 1].id);
                say('');
              }}
            >
              Next student →
            </button>
          </div>
          {Object.keys(draft).length > changed.length && (
            <p>
              Other students have unsaved marks. Save them before leaving this
              page.
            </p>
          )}
          <p role="status">{notice}</p>
        </form>
      )}
    </section>
  );
}
