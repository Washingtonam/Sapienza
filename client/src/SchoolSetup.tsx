import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  setupProgress,
  saveSetupProfile,
  type SetupProfile,
  type SetupProgress,
} from './api';
import './school-setup.css';

const steps = [
  [
    'account',
    'School account',
    'Your school has a unique sign-in code.',
    '',
    '',
  ],
  [
    'profile',
    'School profile',
    'Confirm your name, motto, school type and contact details.',
    '',
    'content:manage',
  ],
  [
    'calendar',
    'Session and terms',
    'Add a session, edit its status to Active and add at least one term.',
    '/admin/academics',
    'academics:manage',
  ],
  [
    'classes',
    'Classes and arms',
    'Select the active session and add a class, such as Primary 1A.',
    '/admin/academics#classes',
    'academics:manage',
  ],
  [
    'subjects',
    'Subjects',
    'Add a subject with a unique code, such as Mathematics (MTH).',
    '/admin/academics#subjects',
    'academics:manage',
  ],
  [
    'staff',
    'Teachers',
    'Create a staff account with the Teacher role.',
    '/admin/users#add-staff',
    'users:read',
  ],
  [
    'fees',
    'School fees',
    'Set up a fee structure for a class in the active session.',
    '/admin/finance/fees',
    'finance:manage',
  ],
  [
    'students',
    'Student enrolment',
    'Enrol your first student in an active session class and term.',
    '/admin/students',
    'academics:enroll',
  ],
] as const;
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
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, reload] = useState(0);
  useEffect(() => { if (!compact && data) document.querySelector('.school-guide')?.scrollIntoView({block:'start'}); }, [compact,data]);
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
