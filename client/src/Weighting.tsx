import { useEffect, useState } from 'react';
import { request } from './api';
import './grading.css';

const labels = {
  test: 'Tests',
  assignment: 'Assignments',
  project: 'Projects',
  exam: 'Examination',
};
type Category = keyof typeof labels;
type Weights = Record<Category, number>;
const categories = Object.keys(labels) as Category[];
const presets: Weights[] = [
  { test: 20, assignment: 10, project: 10, exam: 60 },
  { test: 20, assignment: 10, project: 0, exam: 70 },
  { test: 40, assignment: 0, project: 0, exam: 60 },
  { test: 30, assignment: 10, project: 10, exam: 50 },
];
type Rule = { _id: string; revision: number; weights?: Weights };
type Settings = { editable: boolean; scales: Rule[]; scopes: string[] };
const url = '/academics/grading';

export function Weighting() {
  const [settings, load] = useState<Settings>();
  const [scope, select] = useState('school');
  const [draft, edit] = useState<Weights>();
  const [sample, change] = useState<Weights>({
    test: 80,
    assignment: 90,
    project: 70,
    exam: 75,
  });
  const [saving, lock] = useState(false);
  const [error, fail] = useState('');
  const [message, say] = useState('');
  useEffect(() => {
    request<Settings>(url)
      .then(load)
      .catch((e) => fail(e.message));
  }, []);
  if (!settings)
    return <p role="status">{error || 'Loading assessment weights…'}</p>;
  const { editable, scales, scopes } = settings;
  const current = scales.find((s) => s._id === scope);
  const school = scales.find((s) => s._id === 'school');
  const active = current?.weights ?? school?.weights;
  const values = draft ?? active ?? presets[0];
  const total = categories.reduce((n, k) => n + values[k], 0);
  const valid =
    total === 100 &&
    categories.every(
      (k) => Number.isInteger(values[k]) && values[k] >= 0 && values[k] <= 100,
    );
  const result = categories.reduce(
    (n, k) => n + (values[k] * sample[k]) / 100,
    0,
  );
  function update(w?: Weights) {
    edit(w);
    say('');
    fail('');
  }
  async function save(weights: Weights | null) {
    if (!settings) return;
    lock(true);
    fail('');
    say('');
    try {
      const { scale } = await request<{ scale: Rule }>(url + '/weights', {
        method: 'PUT',
        body: JSON.stringify({
          scope,
          revision: current?.revision ?? 0,
          weights,
        }),
      });
      load({
        ...settings,
        scales: [...scales.filter((r) => r._id !== scope), scale],
      });
      edit(undefined);
      say(
        'Saved for ' + (scope === 'school' ? 'the whole school' : scope) + '.',
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Save failed');
    } finally {
      lock(false);
    }
  }
  return (
    <section className="grade-editor">
      <h2>Continuous assessment & exams</h2>
      <p>
        Choose how each assessment type contributes to a subject’s final score.
        The first published report fixes the method for that class and term.
      </p>
      <label>
        Apply to
        <select
          disabled={saving}
          value={scope}
          onChange={(e) => {
            if (!draft || window.confirm('Discard unsaved weights?')) {
              select(e.target.value);
              update();
            }
          }}
        >
          {scopes.map((s) => (
            <option key={s} value={s}>
              {s === 'school'
                ? 'Whole school'
                : s +
                  (scales.some((row) => row._id === s && row.weights)
                    ? ' · custom'
                    : ' · school default')}
            </option>
          ))}
        </select>
      </label>
      <p>
        <strong>
          {active
            ? current?.weights
              ? 'Active weights'
              : 'Using school weights'
            : 'Raw points active'}
        </strong>{' '}
        {active
          ? categories.map((k) => labels[k] + ' ' + active[k] + '%').join(' · ')
          : 'Scores are added before calculating the percentage. The suggested weights below are for preview only.'}
      </p>
      {editable ? (
        <div className="grade-actions">
          {presets.map((p) => (
            <button
              key={p.test + '-' + p.exam}
              type="button"
              disabled={saving}
              onClick={() => update(p)}
            >
              {100 - p.exam}% {p.assignment ? 'CA' : 'tests'} · {p.exam}% exam
            </button>
          ))}
        </div>
      ) : (
        <p>Only an administrator or head teacher can change these settings.</p>
      )}
      <p>
        Set unused categories to 0%. Two tests with a combined weight of 20%
        count for 10% each, regardless of maximum marks. Every weighted category
        needs a recorded score for each subject before publication.
      </p>
      {categories.map((k) => (
        <div key={k} className="weight-row">
          <strong>{labels[k]}</strong>
          <label>
            Weight (%)
            <input
              aria-label={labels[k] + ' weight'}
              disabled={!editable || saving}
              type="number"
              min={0}
              max={100}
              value={Number.isNaN(values[k]) ? '' : values[k]}
              onChange={(e) =>
                update({ ...values, [k]: e.target.valueAsNumber })
              }
            />
          </label>
          <label>
            Sample (%)
            <input
              aria-label={labels[k] + ' sample'}
              type="number"
              min={0}
              max={100}
              step="any"
              value={Number.isNaN(sample[k]) ? '' : sample[k]}
              onChange={(e) =>
                change({ ...sample, [k]: e.target.valueAsNumber })
              }
            />
          </label>
          <output>
            {values[k] >= 0 && sample[k] >= 0 && sample[k] <= 100
              ? ((values[k] * sample[k]) / 100).toFixed(2)
              : '—'}{' '}
            pts
          </output>
        </div>
      ))}
      <div className="grade-preview">
        <strong>
          Total weight {Number.isFinite(total) ? total + '%' : '—'}
        </strong>
        <span>
          Sample result{' '}
          {valid && categories.every((k) => sample[k] >= 0 && sample[k] <= 100)
            ? result.toFixed(2) + '%'
            : '—'}
        </span>
      </div>
      {!valid && (
        <p role="alert">Use whole numbers from 0 to 100 that add up to 100%.</p>
      )}
      {editable && (
        <div className="grade-actions">
          <button
            className="primary"
            disabled={saving || !valid}
            onClick={() => void save(values)}
          >
            {saving ? 'Saving…' : 'Save weights'}
          </button>
          {draft && (
            <button disabled={saving} onClick={() => update()}>
              Discard edits
            </button>
          )}
          {current?.weights && (
            <button
              disabled={saving}
              onClick={() => {
                if (
                  window.confirm(
                    'Remove these weights for future class reports?',
                  )
                )
                  void save(null);
              }}
            >
              {scope === 'school'
                ? 'Return to raw points'
                : 'Use school default'}
            </button>
          )}
        </div>
      )}
      <p role="status">{message || (draft ? 'Unsaved weights' : '')}</p>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
