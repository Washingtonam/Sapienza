import { FinancialDashboard } from './FinancialDashboard';
import { Agreements } from './Agreements';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ownerRequest,
  manageSchool,
  platformOverview,
  type SchoolSummary,
} from './api';

type Mode = 'setup' | 'login' | 'recover' | 'unavailable' | 'loading';
type Session = {
  token: string;
  email: string;
  expiresAt: string;
  recoveryCode?: string;
};
type Accounts = {
  more: boolean;
  users: { name: string; email: string; status: string; roles: string[] }[];
};

function AccountList({ code, token }: { code: string; token: string }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Accounts>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setData(undefined);
    setError('');
    ownerRequest<Accounts>('accounts', { code, page }, token)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [code, page, token]);
  return (
    <section className="owner-users">
      <h3>School accounts · {code}</h3>
      {error ||
        (!data
          ? 'Loading…'
          : !data.users.length
            ? 'No accounts found.'
            : data.users.map((u) => (
                <div key={u.email}>
                  <strong>{u.name}</strong>
                  <span>{u.email}</span>
                  <span>
                    {u.roles.join(', ')} · {u.status}
                  </span>
                </div>
              )))}
      {page > 0 && <button onClick={() => setPage(page - 1)}>Previous</button>}
      {data?.more && <button onClick={() => setPage(page + 1)}>Next</button>}
    </section>
  );
}

export function Owner() {
  const [mode, setMode] = useState<Mode>('loading');
  const [session, setSession] = useState<Session>();
  const [dashboard, setDashboard] = useState(false);
  const [financial, setFinancial] = useState<SchoolSummary | 'bank'>();
  const [accounts, setAccounts] = useState('');
  useEffect(() => {
    ownerRequest<{ mode: Mode }>('access')
      .then((d) => setMode(d.mode))
      .catch(() => setError('Unable to connect. Refresh to retry.'));
  }, []);

  const [rows, setRows] = useState<SchoolSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [edit, setEdit] = useState<SchoolSummary | 'new'>();
  const [message, setMessage] = useState('');
  function lock() {
    setDashboard(false);
    setFinancial(undefined);
    if (session)
      void ownerRequest('logout', {}, session.token).catch(() => undefined);
    setAccounts('');
    setSession(undefined);
    setMode('login');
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
    if (!session) return;
    const key = session.token;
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
    if (!session) return;
    const timer = window.setTimeout(
      lock,
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    window.addEventListener('pagehide', lock);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', lock);
    };
  }, [session]);

  async function open(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setError('');
    setBusy(true);
    try {
      const result = await ownerRequest<Session>(
        'access/' + mode,
        Object.fromEntries(fields),
      );
      form.reset();
      setMode('login');
      setSession(result);
      if (!result.recoveryCode) setRows(await platformOverview(result.token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign in');
    } finally {
      setBusy(false);
    }
  }
  async function continueSetup() {
    if (!session) return;
    setBusy(true);
    setError('');
    try {
      const rows = await platformOverview(session.token);
      if (Date.parse(session.expiresAt) <= Date.now()) return;
      setRows(rows);
      setSession({ ...session, recoveryCode: undefined });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load schools');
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
        {session ? (
          <button className="sms-action" onClick={lock}>
            Sign out
          </button>
        ) : (
          <Link to="/">Home</Link>
        )}
      </header>
      {!rows ? (
        <div className="auth-page">
          <form
            className="login-panel"
            onSubmit={(e) => {
              if (session?.recoveryCode) {
                e.preventDefault();
                void continueSetup();
              } else void open(e);
            }}
          >
            <small>Marthington SMS · Super Admin</small>
            {session?.recoveryCode ? (
              <>
                <h2>Save your recovery code</h2>
                <p>
                  Keep this code in your password manager. You will need it to
                  reset your password. It is shown only once.
                </p>
                <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>
                  {session.recoveryCode}
                </code>
                <button disabled={busy} className="primary">
                  I saved it. Open dashboard
                </button>
              </>
            ) : mode === 'loading' ? (
              <p>Checking access…</p>
            ) : mode === 'unavailable' ? (
              <p>
                Set SMS_OWNER_KEY on Render to a unique secret of at least 12
                characters and redeploy. Then refresh to finish setup.
              </p>
            ) : (
              <>
                <h2>
                  {mode === 'setup'
                    ? 'Create Super Admin'
                    : mode === 'recover'
                      ? 'Reset password'
                      : 'Sign in'}
                </h2>
                {mode === 'setup' && (
                  <p>
                    One account manages all schools. Use the value saved on
                    Render once to verify ownership.
                  </p>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="username"
                    required
                  />
                </label>
                {mode !== 'login' && (
                  <label>
                    {mode === 'setup'
                      ? 'Render setup value (SMS_OWNER_KEY)'
                      : 'Recovery code'}
                    <input
                      type="password"
                      name="proof"
                      autoComplete="off"
                      required
                    />
                  </label>
                )}
                <label>
                  {mode === 'login' ? 'Password' : 'New password'}
                  <input
                    type="password"
                    name="password"
                    minLength={12}
                    required
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                  />
                </label>
                {mode !== 'login' && (
                  <p>
                    Use at least 12 characters. Choose a different password from
                    your setup value.
                  </p>
                )}
                <button className="primary" disabled={busy}>
                  {busy
                    ? 'Please wait…'
                    : mode === 'setup'
                      ? 'Create account'
                      : mode === 'recover'
                        ? 'Reset password'
                        : 'Sign in'}
                </button>
                {mode !== 'setup' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.currentTarget.form?.reset();
                      setError('');
                      setMode(mode === 'login' ? 'recover' : 'login');
                    }}
                  >
                    {mode === 'login' ? 'Forgot password?' : 'Back to sign in'}
                  </button>
                )}
                <Link to="/login">School sign in</Link>
              </>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
          </form>
        </div>
      ) : dashboard && session ? (
        <FinancialDashboard token={session.token} schools={rows} back={() => setDashboard(false)} />
      ) : financial && session ? (
        <Agreements
          token={session.token}
          school={financial === 'bank' ? undefined : financial}
          back={() => setFinancial(undefined)}
        />
      ) : (
        <section className="owner-summary">
          <small>Super Admin · {session?.email}</small>
          <div className="owner-toolbar">
            <h1>School overview</h1>
            {!edit && <button className="sms-action" onClick={() => setDashboard(true)}>Financial dashboard</button>}
          </div>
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
              <button onClick={() => setFinancial('bank')}>
                Receiving bank account
              </button>
            )}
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
                <div>
                  {row.active !== false && (
                    <button
                      onClick={() =>
                        setAccounts(accounts === row.code ? '' : row.code)
                      }
                    >
                      {accounts === row.code
                        ? 'Hide accounts'
                        : 'View accounts'}
                    </button>
                  )}
                  {row.active !== false && (
                    <button onClick={() => setFinancial(row)}>
                      Financial agreement
                    </button>
                  )}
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
                </div>
                {accounts === row.code && row.active !== false && session && (
                  <AccountList token={session.token} code={row.code} />
                )}
              </article>
            ))
          )}
          <p>Your session expires 30 minutes after sign-in.</p>
        </section>
      )}
    </main>
  );
}
