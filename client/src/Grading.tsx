import { useEffect, useState } from 'react';
import { request } from './api';
import './grading.css';

type Band = { minimum: number; grade: string; remark: string };
type Scale = { _id: string; revision: number; bands?: Band[] };
type Settings = {
  scopes: string[];
  defaults: Band[];
  editable: boolean;
  scales: Scale[];
};
const url = '/academics/grading';
const descriptive: Band[] = [
  { minimum: 80, grade: 'Exceeding', remark: 'Exceeds expectations' },
  { minimum: 60, grade: 'Meeting', remark: 'Meets expectations' },
  { minimum: 40, grade: 'Developing', remark: 'Making progress' },
  { minimum: 0, grade: 'Emerging', remark: 'Needs more support' },
];
export function Grading() {
  const [data, setData] = useState<Settings>();
  const [error, setError] = useState('');
  const [scope, choose] = useState('school');
  useEffect(() => {
    request<Settings>(url)
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  if (!data) return <p role="status">{error || 'Loading grading rules…'}</p>;
  const current = data.scales.find((s) => s._id === scope);
  const school =
    data.scales.find((s) => s._id === 'school')?.bands ?? data.defaults;
  return (
    <section className="grade-editor">
      <h2>Grading system</h2>
      <p>
        Applies across sessions to newly saved scores, submitted tests and
        first-time report cards. Published cards retain their original scale.
      </p>
      <label>
        Apply to
        <select value={scope} onChange={(e) => choose(e.target.value)}>
          {data.scopes.map((s) => (
            <option key={s} value={s}>
              {s === 'school'
                ? 'Whole school'
                : s +
                  (data.scales.some((r) => r._id === s && r.bands)
                    ? ' · custom'
                    : ' · school default')}
            </option>
          ))}
        </select>
      </label>
      <Editor
        key={scope}
        scope={scope}
        current={current}
        fallback={scope === 'school' ? data.defaults : school}
        editable={data.editable}
        saved={(row) =>
          setData({
            ...data,
            scales: [...data.scales.filter((s) => s._id !== scope), row],
          })
        }
      />
    </section>
  );
}
function Editor({
  scope,
  current,
  fallback,
  editable,
  saved,
}: {
  scope: string;
  current?: Scale;
  fallback: Band[];
  editable: boolean;
  saved: (row: Scale) => void;
}) {
  const [rows, set] = useState(current?.bands ?? fallback);
  const [score, preview] = useState('85');
  const [busy, wait] = useState(false);
  const [note, say] = useState('');
  const [error, fail] = useState('');
  const invalid =
    rows.some(
      (r, i) =>
        !r.grade.trim() ||
        !Number.isInteger(r.minimum) ||
        r.minimum < 0 ||
        r.minimum > 100 ||
        (i > 0 && r.minimum >= rows[i - 1].minimum),
    ) ||
    new Set(rows.map((r) => r.grade.trim().toLowerCase())).size !== rows.length;
  const result =
    score !== '' && Number(score) <= 100 && !invalid
      ? rows.find((r) => Number(score) >= r.minimum)
      : undefined;
  function edit(next: Band[]) {
    set(next);
    say('Unsaved changes');
    fail('');
  }
  function change(i: number, patch: Partial<Band>) {
    edit(rows.map((row, j) => (i === j ? { ...row, ...patch } : row)));
  }
  async function save(reset = false) {
    wait(true);
    fail('');
    say('');
    try {
      const { scale } = await request<{ scale: Scale }>(url, {
        method: 'PUT',
        body: JSON.stringify({
          scope,
          revision: current?.revision ?? 0,
          bands: reset ? null : rows,
        }),
      });
      saved(scale);
      set(scale.bands ?? fallback);
      say(
        'Grading saved for ' +
          (scope === 'school' ? 'the whole school' : scope) +
          '.',
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save');
    } finally {
      wait(false);
    }
  }
  const gap = rows.findIndex(
    (b, i) => i > 0 && rows[i - 1].minimum - b.minimum >= 2,
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p>
        {scope === 'school'
          ? 'Sections without custom rules use this scale.'
          : current?.bands
            ? 'This section has its own scale.'
            : 'Following the school scale. Saving creates a section override.'}{' '}
        Each minimum includes that score. Enter scores from highest to lowest.
      </p>
      {!editable && (
        <p>
          Read only. Contact the administrator or head teacher to make changes.
        </p>
      )}
      <fieldset disabled={!editable || busy}>
        {rows.map((r, i) => (
          <div className="grade-band" key={i}>
            <label>
              Minimum %
              <input
                type="number"
                min={0}
                max={100}
                required
                readOnly={i === rows.length - 1}
                value={Number.isNaN(r.minimum) ? '' : r.minimum}
                onChange={(e) => change(i, { minimum: e.target.valueAsNumber })}
              />
            </label>
            <label>
              Grade
              <input
                required
                maxLength={32}
                value={r.grade}
                onChange={(e) => change(i, { grade: e.target.value })}
              />
            </label>
            <label>
              Remark
              <input
                maxLength={100}
                value={r.remark}
                onChange={(e) => change(i, { remark: e.target.value })}
              />
            </label>
            {editable && i < rows.length - 1 && rows.length > 2 && (
              <button
                type="button"
                aria-label={'Remove ' + r.grade}
                onClick={() => edit(rows.filter((_, j) => j !== i))}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {editable && (
          <div className="grade-actions">
            <button
              type="button"
              disabled={gap < 1 || rows.length >= 15}
              onClick={() =>
                edit([
                  ...rows.slice(0, gap),
                  {
                    minimum: Math.floor(
                      (rows[gap - 1].minimum + rows[gap].minimum) / 2,
                    ),
                    grade: '',
                    remark: '',
                  },
                  ...rows.slice(gap),
                ])
              }
            >
              + Add grade
            </button>
            <button type="button" onClick={() => edit(descriptive)}>
              Try descriptive grades
            </button>
            <button
              type="button"
              onClick={() => edit(current?.bands ?? fallback)}
            >
              Undo edits
            </button>
          </div>
        )}
      </fieldset>
      <div className="grade-preview">
        <label>
          Test a score (%)
          <input
            type="number"
            min={0}
            max={100}
            step="any"
            value={score}
            onChange={(e) => preview(e.target.value)}
          />
        </label>
        <output>
          {result
            ? [result.grade, result.remark].filter(Boolean).join(' · ')
            : '—'}
        </output>
      </div>
      {invalid && (
        <p role="alert">
          Use unique grade names and descending whole numbers from 100 to 0.
        </p>
      )}
      {editable && (
        <div className="grade-actions">
          <button className="primary" type="submit" disabled={invalid || busy}>
            {busy ? 'Saving…' : 'Save grading system'}
          </button>
          {current?.bands && (
            <button
              disabled={busy}
              type="button"
              onClick={() => {
                if (
                  window.confirm(
                    'Remove these custom rules for future results?',
                  )
                )
                  void save(true);
              }}
            >
              {scope === 'school'
                ? 'Restore original scale'
                : 'Use school default'}
            </button>
          )}
        </div>
      )}
      <p role="status">{note}</p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
