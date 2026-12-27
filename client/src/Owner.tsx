import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { platformOverview, type SchoolSummary } from './api';

export function Owner() {
  const [rows, setRows] = useState<SchoolSummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!rows) return;
    const lock = () => setRows(undefined);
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
          <button className="sms-action" onClick={() => setRows(undefined)}>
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
              Active schools<strong>{rows.length}</strong>
            </div>
            <div>
              Student records
              <strong>
                {rows.reduce((n, r) => n + r.students, 0).toLocaleString()}
              </strong>
            </div>
            <div>
              Staff records
              <strong>
                {rows.reduce((n, r) => n + r.staff, 0).toLocaleString()}
              </strong>
            </div>
          </div>
          <h2>School directory</h2>
          {rows.map((row) => (
            <article key={row.code}>
              <div>
                <strong>{row.name}</strong>
                <p>{row.code}</p>
              </div>
              <span>{row.students.toLocaleString()} students</span>
              <span>{row.staff.toLocaleString()} staff</span>
            </article>
          ))}
          <p>This read-only view locks after five minutes.</p>
        </section>
      )}
    </main>
  );
}
