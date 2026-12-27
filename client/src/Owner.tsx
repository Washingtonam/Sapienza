import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { manageSchool, platformOverview, type SchoolSummary } from './api';

export function Owner() {
  const [rows, setRows] = useState<SchoolSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<SchoolSummary | 'new'>();
  const [message, setMessage] = useState('');
  function lock() {
    setRows(undefined);
    setEdit(undefined);
    setError('');
    setMessage('');
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const key = String(fields.get('key')).trim();
    fields.delete('key');
    const create = edit === 'new';
    const code = create ? String(fields.get('code')).toUpperCase() : edit.code;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await manageSchool(
        key,
        create ? 'schools' : 'status',
        create ? Object.fromEntries(fields) : { code, active: !edit.active },
      );
      if (!form.isConnected) return;
      form.reset();
      setEdit(undefined);
      setMessage(
        create
          ? code +
              ' is ready. Share the school code, email and temporary password privately. All schools now need a code to sign in.'
          : code + (edit.active ? ' suspended.' : ' reactivated.'),
      );
      try {
        const updated = await platformOverview(key);
        setRows((current) => (current ? updated : undefined));
      } catch {
        setError(
          'Changes saved. Reopen the dashboard to refresh the directory.',
        );
      }
    } catch (e) {
      if (form.isConnected)
        setError(e instanceof Error ? e.message : 'Unable to save changes');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!rows) return;

    const timer = window.setTimeout(lock, 300000);
    window.addEventListener('pagehide', lock);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', lock);
    };
  }, [rows]);

  async function open(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const key = String(new FormData(form).get('key')).trim();
    form.reset();
    setError('');
    setBusy(true);
    try {
      setRows(await platformOverview(key));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Overview unavailable');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sms">
      <header>
        <Link to="/" className="sms-brand">
          <b>M</b> Marthington SMS
        </Link>
        {rows ? (
          <button className="sms-action" onClick={lock}>
            Lock dashboard
          </button>
        ) : (
          <Link to="/">Home</Link>
        )}
      </header>
      {!rows ? (
        <div className="auth-page">
          <form className="login-panel" onSubmit={open}>
            <small>Platform owner</small>
            <h2>School overview</h2>
            <label>
              Owner access key
              <input type="password" name="key" required autoComplete="off" />
            </label>
            <p>
              For school accounts, <Link to="/login">sign in here</Link>.
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              {busy ? 'Loading…' : 'View dashboard'}
            </button>
          </form>
        </div>
      ) : (
        <section className="owner-summary">
          <small>Platform owner</small>
          <h1>School overview</h1>
          <div className="sms-features">
            <div>
              Active schools
              <strong>{rows.filter((r) => r.active !== false).length}</strong>
            </div>
            <div>
              Students in active schools
              <strong>
                {rows.reduce((n, r) => n + r.students, 0).toLocaleString()}
              </strong>
            </div>
            <div>
              Staff in active schools
              <strong>
                {rows.reduce((n, r) => n + r.staff, 0).toLocaleString()}
              </strong>
            </div>
          </div>
          <div className="owner-toolbar">
            <h2>School directory</h2>
            {!edit && (
              <button
                className="sms-action"
                onClick={() => {
                  setEdit('new');
                  setMessage('');
                  setError('');
                }}
              >
                Register school
              </button>
            )}
          </div>
          {message && <p role="status">{message}</p>}
          {error && <p role="alert">{error}</p>}
          {edit ? (
            <form className="school-editor" onSubmit={save}>
              {edit === 'new' ? (
                <>
                  <h3>Register a school</h3>
                  <label>
                    School name
                    <input name="name" minLength={2} maxLength={120} required />
                  </label>
                  <label>
                    School code
                    <input
                      name="code"
                      placeholder="e.g. GREEN01"
                      pattern="[A-Za-z0-9]{3,16}"
                      title="3 to 16 letters or numbers"
                      required
                    />
                  </label>
                  <h3>First school administrator</h3>
                  <label>
                    First name
                    <input name="firstName" maxLength={60} required />
                  </label>
                  <label>
                    Last name
                    <input name="lastName" maxLength={60} required />
                  </label>
                  <label>
                    Email
                    <input name="email" type="email" required />
                  </label>
                  <label>
                    Temporary password
                    <input
                      type="password"
                      name="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={72}
                      placeholder="At least 12 characters"
                      required
                    />
                  </label>
                  <p>
                    Save the temporary password securely. The administrator must
                    change it on first sign-in. Once a second school is
                    registered, everyone must enter a school code, including
                    STP001 for the original school.
                  </p>
                </>
              ) : (
                <>
                  <h3>
                    {edit.active ? 'Suspend' : 'Reactivate'} {edit.name} (
                    {edit.code})?
                  </h3>
                  <p>
                    {edit.active
                      ? 'This signs everyone out and blocks access. School records are preserved.'
                      : 'Staff and students can sign in again with their existing credentials.'}
                  </p>
                </>
              )}
              <label>
                Confirm owner access key
                <input type="password" name="key" autoComplete="off" required />
              </label>
              <div>
                <button className="sms-action" disabled={busy}>
                  {busy
                    ? 'Saving…'
                    : edit === 'new'
                      ? 'Create school and administrator'
                      : edit.active
                        ? 'Confirm suspension'
                        : 'Confirm reactivation'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setEdit(undefined);
                    setError('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            rows.map((row) => (
              <article key={row.code}>
                <div>
                  <strong>{row.name}</strong>
                  <p>
                    {row.code} · {row.active === false ? 'Suspended' : 'Active'}
                  </p>
                </div>
                <span>
                  {row.active === false
                    ? 'Access paused'
                    : row.students.toLocaleString() +
                      ' students · ' +
                      row.staff.toLocaleString() +
                      ' staff'}
                </span>
                {row.managed && (
                  <button
                    onClick={() => {
                      setEdit(row);
                      setError('');
                      setMessage('');
                    }}
                  >
                    {row.active ? 'Suspend' : 'Reactivate'}
                  </button>
                )}
              </article>
            ))
          )}
          <p>This dashboard locks after five minutes.</p>
        </section>
      )}
    </main>
  );
}
