import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { academicReadiness, type SchoolYear } from './api';
import './readiness.css';

export function AcademicReadiness({ year }: { year: SchoolYear }) {
  const [data, setData] =
    useState<Awaited<ReturnType<typeof academicReadiness>>>();
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  const [section, filter] = useState('');
  const [term, choose] = useState('');
  const path = useLocation().pathname;
  useEffect(() => {
    let active = true;
    fail(false);
    setData(undefined);
    academicReadiness(year._id)
      .then((d) => {
        if (active) setData(d);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [year._id, refresh]);
  function update() {
    filter('');
    choose('');
    reload((n) => n + 1);
  }
  if (!data)
    return (
      <div className="ready-panel" role="status">
        {error ? (
          <button onClick={update}>Readiness unavailable · Retry</button>
        ) : (
          'Checking session readiness…'
        )}
      </div>
    );
  const { rows, terms, review, feesAllowed } = data;
  const visible = rows.filter((r) => !section || r.section === section);
  const teachers = visible.filter((r) => !r.teacher);
  const plans = visible.filter((r) => !r.planned);
  const assignments = visible.filter((r) => r.unassigned.length);
  const payments = visible.flatMap((r) =>
    terms
      .filter((t) => (!term || term === t._id) && r.missing?.includes(t._id))
      .map((t) => ({ r, t })),
  );
  const gaps = [1, 2, 3].filter((n) => !terms.some((t) => t.order === n));
  const pending = review?.groups.reduce((n, g) => n + g.count, 0) ?? 0;
  const issues =
    teachers.length + plans.length + assignments.length + payments.length;
  return (
    <section className="ready-panel" aria-label="Academic readiness">
      <div className="ready-head">
        <div>
          <small>SESSION READINESS</small>
          <h2>{year.name}</h2>
        </div>
        <button type="button" onClick={update}>
          Refresh checks
        </button>
      </div>
      {!rows.length && (
        <p>
          <a href="#classes">Set up classes</a> to start checking coverage.
        </p>
      )}
      {gaps.length > 0 && (
        <p>
          <a href="#setup-terms">Add missing terms</a> · {gaps.join(', ')}
        </p>
      )}
      {!!rows.length && (
        <>
          <div className="ready-head">
            <label>
              Section
              <select value={section} onChange={(e) => filter(e.target.value)}>
                <option value="">All sections</option>
                {[...new Set(rows.map((r) => r.section))].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            {feesAllowed && !!terms.length && (
              <label>
                Fee coverage
                <select value={term} onChange={(e) => choose(e.target.value)}>
                  <option value="">All configured terms</option>
                  {terms.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p>
            {visible.length} {visible.length === 1 ? 'class' : 'classes'}{' '}
            checked ·{' '}
            {issues
              ? 'Open a check to see what needs attention.'
              : 'No gaps in the class checks shown.'}
          </p>
          <div className="ready-checks">
            <details>
              <summary>
                Class teachers{' '}
                <b>
                  {teachers.length ? teachers.length + ' missing' : 'Assigned'}
                </b>
              </summary>
              {teachers.map((c) => (
                <p key={c.id}>
                  {c.name} · <a href="#teachers">Assign an active teacher</a>
                </p>
              ))}
            </details>
            <details>
              <summary>
                Subject plans{' '}
                <b>{plans.length ? plans.length + ' to review' : 'In place'}</b>
              </summary>
              {plans.map((c) => (
                <p key={c.id}>
                  {c.name} ·{' '}
                  <a href="#subjects">Complete empty or invalid plan</a>
                </p>
              ))}
            </details>
            <details>
              <summary>
                Subject teachers{' '}
                <b>
                  {assignments.length
                    ? assignments.length + ' to review'
                    : plans.length
                      ? 'Check plans'
                      : 'Assigned'}
                </b>
              </summary>
              {assignments.map((c) => (
                <p key={c.id}>
                  {c.name} ·{' '}
                  <a href="#teaching">Assign {c.unassigned.join(', ')}</a>
                </p>
              ))}
              <p>Only subjects in the class plan are checked.</p>
            </details>
            <details>
              <summary>
                Fee schedules{' '}
                <b>
                  {!feesAllowed
                    ? 'Access required'
                    : !terms.length
                      ? 'Add terms'
                      : payments.length
                        ? payments.length + ' missing'
                        : 'In place'}
                </b>
              </summary>
              {!feesAllowed ? (
                <p>Finance access is required.</p>
              ) : (
                <p>Each class needs a fee schedule for each term checked.</p>
              )}
              {payments.map(({ r, t }) => (
                <p key={r.id + t._id}>
                  <Link
                    to={'/admin/finance/fees?group=' + r.id + '&term=' + t._id}
                  >
                    {r.name} · {t.name} →
                  </Link>
                </p>
              ))}
            </details>
          </div>
        </>
      )}
      <details className="ready-review">
        <summary>
          Promotion decisions · whole school{' '}
          <b>
            {!review
              ? 'Access required'
              : !review.source
                ? 'No prior session'
                : pending + ' pending'}
          </b>
        </summary>
        {review?.source && (
          <p>
            Active students still in their {review.source} class. Review each
            decision before submitting.
          </p>
        )}
        {review?.groups.map((g) => (
          <p key={g.id}>
            <Link
              to={
                (path.startsWith('/registrar') ? '/registrar' : path.startsWith('/admin/') ? '/admin' : '/staff') +
                '/students?review=' +
                g.id +
                '&destination=' +
                year._id +
                '#progression'
              }
            >
              {g.name} · {g.count} pending →
            </Link>
          </p>
        ))}
        {!review && <p>Enrollment access is required.</p>}
      </details>
    </section>
  );
}
