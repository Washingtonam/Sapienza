import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  switchSession,
  rolloverTerm,
  type SchoolYear,
  type EnrollmentClass,
  type SchoolTerm,
  type ClassEnrollment,
} from './api';
import './rollover.css';

export function SessionSwitch({
  years,
  selected,
  terms,
  classes,
  refresh,
}: {
  years: SchoolYear[];
  selected: string;
  terms: number;
  classes: number;
  refresh: () => void;
}) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const current = years.filter((y) => y.status === 'active');
  const target = years.find((y) => y._id === selected);
  if (!target) return null;
  const ready =
    current.length === 1 &&
    target.status === 'planned' &&
    new Date(target.startsAt) > new Date(current[0].endsAt);
  async function activate() {
    if (!ready || !target || !terms || busy) return;
    const name = target.name;
    if (
      !window.confirm(
        'Close ' +
          current[0].name +
          ' and activate ' +
          name +
          ' for this school? This changes the default session. Student placements, invoices and results stay unchanged.',
      )
    )
      return;
    wait(true);
    fail('');
    try {
      await switchSession(current[0]._id, target._id);
      tell(
        name +
          ' activated. Review student decisions in the previous class register.',
      );
      refresh();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to switch sessions.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="roll-panel">
      <div className="roll-line">
        <div>
          <small>SESSION PLANNING</small>
          <h3>
            {target.name} · {target.status}
          </h3>
        </div>
        <b>
          {terms} terms · {classes} classes
        </b>
      </div>
      <p>
        {current.length > 1
          ? 'Several sessions are active. Review their statuses before switching.'
          : !current.length
            ? 'No active session. Edit a session below to mark it active.'
            : ready
              ? 'Switching closes ' +
                current[0].name +
                ' and activates this session. Students stay in their current classes until you confirm year-end decisions.'
              : target.status === 'planned'
                ? 'Choose dates after the end of ' +
                  current[0].name +
                  ' to switch sessions.'
                : 'Select a later planned session above to prepare the next school year.'}
      </p>
      {ready && !terms && <p>Add at least one term to enable switching.</p>}
      {ready && !classes && (
        <p>Add destination classes before promoting or retaining students.</p>
      )}
      <div className="roll-line">
        {ready && (
          <button
            className="primary"
            disabled={busy || !terms}
            onClick={() => void activate()}
          >
            {busy ? 'Switching…' : 'Switch session'}
          </button>
        )}
        <Link to="/admin/students">Open class register →</Link>
      </div>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

export function belongsToTerm(e: ClassEnrollment, term: string) {
  return e.termId === term || !!e.additionalTerms?.includes(term);
}
export function TermRollover({
  group,
  terms,
  roster,
  update,
  busy,
  lock,
}: {
  group: EnrollmentClass;
  terms: SchoolTerm[];
  roster: ClassEnrollment[];
  update: (ids: string[], term: string) => void;
  busy: boolean;
  lock: (v: boolean) => void;
}) {
  const sources = terms.filter((t) =>
    terms.some((next) => next.order === t.order + 1),
  );
  const [choice, choose] = useState('');
  const [selected, select] = useState<string[]>([]);
  const [message, tell] = useState('');
  const [error, fail] = useState('');
  const source = sources.find((t) => t._id === choice) ?? sources[0];
  const target = source
    ? terms.find((t) => t.order === source.order + 1)
    : undefined;
  const previous = source
    ? roster.filter((e) => belongsToTerm(e, source._id))
    : [];
  const eligible = target
    ? previous.filter((e) => !belongsToTerm(e, target._id))
    : [];
  const ids = eligible
    .map((e) => e.studentId._id)
    .filter((id) => selected.includes(id));
  const all =
    !!eligible.length && ids.length === Math.min(250, eligible.length);
  async function apply() {
    if (busy || !ids.length || !source || !target) return;
    if (
      !window.confirm(
        'Add ' +
          ids.length +
          ' students in ' +
          group.name +
          ' to ' +
          target.name +
          ' · ' +
          group.schoolYearId.name +
          '? Earlier term records are kept. No invoices will be generated.',
      )
    )
      return;
    lock(true);
    fail('');
    tell('');
    try {
      const result = await rolloverTerm({
        from: source._id,
        to: target._id,
        year: group.schoolYearId._id,
        classId: group._id,
        students: ids,
      });
      update(ids, target._id);
      select([]);
      tell(
        target.name +
          ' · ' +
          result.added +
          ' added, ' +
          result.unchanged +
          ' already enrolled. Use Finance → Invoices to generate any new bills.',
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update this register.');
    } finally {
      lock(false);
    }
  }
  return (
    <details className="student-progression-disclosure">
      <summary>
        <span>Term rollover</span>
        <small>Continue in the same class · {group.schoolYearId.name}</small>
      </summary>
      <section className="roll-panel">
        {group.schoolYearId.status !== 'active' ? (
          <p>Choose a class in the active session for term rollover.</p>
        ) : !source || !target ? (
          <p>
            Add consecutive terms in Academic setup to continue this register.
          </p>
        ) : (
          <>
            <label>
              Term transition
              <select
                value={source._id}
                disabled={busy}
                onChange={(e) => {
                  choose(e.target.value);
                  select([]);
                  tell('');
                  fail('');
                }}
              >
                {sources.map((s) => (
                  <option value={s._id} key={s._id}>
                    {s.name} →{' '}
                    {terms.find((t) => t.order === s.order + 1)?.name}
                  </option>
                ))}
              </select>
            </label>
            <h3>
              {group.name} · {eligible.length} eligible
            </h3>
            <p>
              {previous.length - eligible.length} already carried forward. Only
              active students still in this class and enrolled in {source.name}{' '}
              are eligible. Earlier terms remain on the register.
            </p>
            {eligible.length > 0 && (
              <>
                <label>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={all}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? eligible.slice(0, 250).map((r) => r.studentId._id)
                          : [],
                      )
                    }
                  />{' '}
                  Select{' '}
                  {eligible.length > 250
                    ? 'first 250'
                    : 'all eligible students'}
                </label>
                <div className="roll-list">
                  {eligible.map(({ studentId: s }) => (
                    <label key={s._id}>
                      <input
                        type="checkbox"
                        disabled={
                          busy || (!ids.includes(s._id) && ids.length >= 250)
                        }
                        checked={ids.includes(s._id)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...ids, s._id]
                              : ids.filter((id) => id !== s._id),
                          )
                        }
                      />
                      {s.userId.firstName} {s.userId.lastName} ·{' '}
                      {s.admissionNumber}
                    </label>
                  ))}
                </div>
                <p>
                  Term rollover does not generate invoices. Review the register
                  before billing.
                </p>
                <button
                  className="primary"
                  disabled={busy || !ids.length}
                  onClick={() => void apply()}
                >
                  Add {ids.length} to {target.name}
                </button>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {message && <p role="status">{message}</p>}
          </>
        )}
      </section>
    </details>
  );
}
