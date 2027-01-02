import { LaunchReview } from './LaunchReview';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  setupProgress,
  saveSetupProfile,
  type SetupProfile,
  type SetupProgress,
} from './api';
import './school-setup.css';

import { steps } from './setup-steps';
const fields = [
  ['schoolName', 'School name', 120],
  ['tagline', 'Motto or tagline', 150],
  ['schoolType', 'School type', 100],
  ['contactEmail', 'School email', 254],
  ['contactPhone', 'Phone number', 30],
  ['address', 'Address', 240],
] as const;

export function SchoolSetup({
  compact = false,
  permissions,
  onSave,
}: {
  compact?: boolean;
  permissions: string[];
  onSave?: (profile: SetupProfile) => void;
}) {
  const [data, setData] = useState<SetupProgress>();
  const [expanded, expand] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, reload] = useState(0);
  useEffect(() => {
    if (!compact && data)
      document
        .querySelector('.school-guide')
        ?.scrollIntoView({ block: 'start' });
  }, [compact, data]);
  useEffect(() => {
    let live = true;
    setError('');
    setupProgress()
      .then((result) => {
        if (live) setData(result);
      })
      .catch(() => {
        if (live) setError('Unable to load school setup.');
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const profile = Object.fromEntries(
      new FormData(e.currentTarget),
    ) as SetupProfile;
    setSaving(true);
    setError('');
    try {
      await saveSetupProfile(profile);
      onSave?.(profile);
      setEditing(false);
      setNotice('Profile saved.');
      reload((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }
  if (!data || (error && !editing))
    return error ? (
      <p role="alert">
        {error} <button onClick={() => reload((n) => n + 1)}>Retry</button>
      </p>
    ) : compact ? null : (
      <p>Loading school setup…</p>
    );
  const next = steps.find(([id]) => !data.done[id]);
  const count = steps.filter(([id]) => data.done[id]).length;
  const percent = Math.round((100 * count) / steps.length);
  if (compact && !next) return null;
  return (
    <section className={'school-guide' + (compact ? ' guide-mini' : '')}>
      {compact && <button type="button" className="dash-disclosure" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        School setup · {count}/{steps.length} <span>{percent}% {expanded?'▴':'▾'}</span>
      </button>}
      <div className="guide-top">
        <div>
          <small>
            {next ? 'School setup' : 'Setup complete'} · {count} of{' '}
            {steps.length}
          </small>
          <h2>
            {compact
              ? 'Next up · ' + next?.[1]
              : data.profile.schoolName || 'Welcome to Marthington SMS'}
          </h2>
          {!compact && (
            <p>
              School code <b>{data.code}</b> ·{' '}
              {data.year || 'No active session'}
            </p>
          )}
          <div className="guide-meter">
            <progress
              aria-label="School setup progress"
              value={count}
              max={steps.length}
            />
            <strong>{percent}%</strong>
          </div>
        </div>
        {compact ? (
          <Link to="/admin/setup">Continue setup →</Link>
        ) : (
          <Link to="/admin">Dashboard</Link>
        )}
      </div>
      {!compact && (
        <>
          <p role="status">
            {notice}{' '}
            {next
              ? 'Progress updates from saved records. You can leave and resume at any time.'
              : 'All eight steps are complete. You can review them below.'}
          </p>
          {permissions.includes('academics:manage') && <p><Link state={{setup:true}} to="/admin/academics#wizard">Set up a new session with the academic wizard →</Link></p>}
          <LaunchReview permissions={permissions} />
          {next && (
            <div className="guide-resume">
              <div>
                <small>
                  STEP {steps.indexOf(next) + 1} OF {steps.length}
                </small>
                <strong>{next[1]}</strong>
                <p>{next[2]}</p>
              </div>
              {next[4] && !permissions.includes(next[4]) ? (
                <small>Ask the school owner</small>
              ) : next[0] === 'profile' ? (
                <button
                  onClick={() => {
                    setEditing(true);
                    requestAnimationFrame(() =>
                      document
                        .querySelector<HTMLInputElement>(
                          '.school-guide input[name=schoolName]',
                        )
                        ?.focus(),
                    );
                  }}
                >
                  Set up profile
                </button>
              ) : next[3] ? (
                <Link state={{ setup: true }} to={next[3]}>
                  Start this step →
                </Link>
              ) : null}
            </div>
          )}
          {steps.map(([id, label, hint, path, permission], index) => {
            const done = data.done[id];
            const action = done
              ? 'Review'
              : next?.[0] === id
                ? 'Continue'
                : 'Open';
            return (
              <div
                key={id}
                className={
                  'guide-step' + (next?.[0] === id ? ' guide-next' : '')
                }
              >
                <div className="guide-row">
                  <span
                    aria-label={done ? 'Complete' : 'Step ' + (index + 1)}
                    className={done ? 'guide-done' : ''}
                  >
                    {done ? '✓' : index + 1}
                  </span>
                  <div>
                    <strong>{label}</strong>
                    <p>{hint}</p>
                    {id==='staff' && permissions.includes('users:read') && permissions.includes('users:manage') && <Link state={{setup:true}} to="/admin/users#staff-import">Import staff roster</Link>}
                    {id==='students' && permissions.includes('academics:enroll') && <Link state={{setup:true}} to="/admin/students?action=spreadsheet">Import student roster</Link>}
                  </div>
                  {permission && !permissions.includes(permission) ? (
                    <small>Ask school owner</small>
                  ) : id === 'profile' ? (
                    <button
                      disabled={saving}
                      onClick={() => {
                        setEditing(!editing);
                        setError('');
                        setNotice('');
                      }}
                    >
                      {editing ? 'Cancel' : action}
                    </button>
                  ) : path ? (
                    <Link
                      state={{ setup: true }}
                      to={path}
                      aria-label={action + ' ' + label}
                    >
                      {action} →
                    </Link>
                  ) : null}
                </div>
                {id === 'profile' && editing && (
                  <form onSubmit={save}>
                    {fields.map(([key, label, max]) => (
                      <label key={key}>
                        {label}
                        <input
                          required
                          type={
                            key === 'contactEmail'
                              ? 'email'
                              : key === 'contactPhone'
                                ? 'tel'
                                : 'text'
                          }
                          name={key}
                          maxLength={max}
                          defaultValue={data.profile[key]}
                          placeholder={
                            key === 'schoolType'
                              ? 'e.g. Nursery and primary'
                              : undefined
                          }
                        />
                      </label>
                    ))}
                    {error && <p role="alert">{error}</p>}
                    <button disabled={saving}>
                      {saving ? 'Saving…' : 'Save profile'}
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
