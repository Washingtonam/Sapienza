import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { launchReport, type LaunchReport } from './api';
import './launch-review.css';

export function LaunchReview({ permissions }: { permissions: string[] }) {
  const [report, setReport] = useState<LaunchReport>();
  const [choice, select] = useState('');
  const [key, refresh] = useState(0);
  const [error, fail] = useState('');
  const [onlyGaps, filter] = useState(false);
  useEffect(() => {
    let live = true;
    fail('');
    setReport(undefined);
    launchReport()
      .then((data) => {
        if (live) setReport(data);
      })
      .catch(() => {
        if (live) fail('Class checks are unavailable. Try again in a moment.');
      });
    return () => {
      live = false;
    };
  }, [key]);
  const term =
    report?.terms.find((t) => t.id === choice) ??
    report?.terms.find((t) => t.current) ??
    report?.terms[0];
  const groups = term?.classes ?? [];
  const missing = groups.filter((c) => !c.teacher || !c.fees || !c.students);
  const link = (permission: string, path: string, text: string) =>
    permissions.includes(permission) ? (
      <Link state={{ setup: true }} to={path}>
        {text}
      </Link>
    ) : (
      text
    );
  return (
    <section className="launch" aria-label="Launch review">
      <header>
        <div>
          <small>BEFORE ONBOARDING</small>
          <h3>Launch review</h3>
        </div>
        <button
          type="button"
          disabled={!report && !error}
          onClick={() => refresh((n) => n + 1)}
        >
          Recheck classes
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !report ? (
        <p role="status">Checking class records…</p>
      ) : !term ? (
        <p>
          {report.issue || 'Create a term in the active session.'}{' '}
          {link('academics:manage', '/admin/academics', 'Academic setup')}
        </p>
      ) : (
        <>
          <label>
            {report.year}{' '}
            <select
              aria-label="Review term"
              value={term.id}
              onChange={(e) => {
                select(e.target.value);
                filter(false);
              }}
            >
              {report.terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {!groups.length ? (
            <p>
              {link(
                'academics:manage',
                '/admin/academics#classes',
                'Add classes',
              )}{' '}
              to start the review.
            </p>
          ) : (
            <>
              <div className="launch-stats" role="status">
                <div>
                  <b>
                    {groups.filter((c) => c.teacher).length} / {groups.length}
                  </b>
                  Classes with active teachers
                </div>
                <div>
                  <b>
                    {groups.filter((c) => c.fees).length} / {groups.length}
                  </b>
                  Classes with term fees
                </div>
                <div>
                  <b>{groups.reduce((n, c) => n + c.students, 0)}</b>Students on
                  term registers
                </div>
              </div>
              {term.outside > 0 && (
                <p className="launch-note">
                  {term.outside} active student
                  {term.outside === 1 ? ' is' : 's are'} outside the selected
                  term’s registers. Check class placements and term rollover
                  before billing.{' '}
                  {link(
                    'academics:enroll',
                    '/admin/students',
                    'Review registers',
                  )}
                </p>
              )}
              <details>
                <summary>
                  {missing.length
                    ? `Classes to review · ${missing.length} of ${groups.length}`
                    : 'All classes have a teacher, fees and students'}{' '}
                  · View classes
                </summary>
                {missing.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={onlyGaps}
                    onClick={() => filter(!onlyGaps)}
                  >
                    {onlyGaps ? 'Show all classes' : 'Show only gaps'}
                  </button>
                )}
                {(onlyGaps && missing.length ? missing : groups).map((c) => (
                  <div className="launch-row" key={c.id}>
                    <strong>{c.name}</strong>
                    <span>
                      {c.teacher
                        ? 'Teacher assigned'
                        : link(
                            'academics:manage',
                            '/admin/academics#classes',
                            'Check teacher',
                          )}
                    </span>
                    <span>
                      {c.fees
                        ? 'Fees set'
                        : link(
                            'finance:manage',
                            '/admin/finance/fees',
                            'Set fees',
                          )}
                    </span>
                    <span>
                      {c.students
                        ? c.students +
                          (c.students === 1 ? ' student' : ' students')
                        : link(
                            'academics:enroll',
                            '/admin/students',
                            'Review empty register',
                          )}
                    </span>
                  </div>
                ))}
              </details>
            </>
          )}
        </>
      )}
      <details>
        <summary>Final checks before sharing logins</summary>
        <ul>
          <li>
            Identify test accounts and linked records in{' '}
            {link('users:manage', '/admin/data-management', 'Data Management')}.
            This review never removes records.
          </li>
          <li>
            Verify {link('users:read', '/admin/users', 'staff roles')} and test
            sign-in with the school code.
          </li>
          <li>
            Compare registers with the school list. Confirm any intentionally
            empty classes.
          </li>
          <li>
            Check fee amounts, the agreed technology fee and offline payment
            approvals with the bursar. A saved fee structure alone does not
            verify amounts.
          </li>
        </ul>
      </details>
    </section>
  );
}
