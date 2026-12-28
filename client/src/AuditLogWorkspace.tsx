import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { auditLogs, type AuditLogRecord } from './api';
import './audit-log.css';

const empty = { search: '', action: '', from: '', until: '' };
function boundary(day: string, next = false) {
  if (!day) return '';
  const date = new Date(day + 'T00:00:00');
  if (next) date.setDate(date.getDate() + 1);
  return date.toISOString();
}
function actorName(actor: AuditLogRecord['actorId']) {
  if (!actor) return 'System';
  return typeof actor === 'string'
    ? 'Former account'
    : actor.firstName + ' ' + actor.lastName;
}
export function AuditLogWorkspace() {
  const [params, setParams] = useSearchParams();
  const account = params.get('account') || '';
  const [draft, edit] = useState(empty);
  const [filter, apply] = useState(empty);
  const [pages, page] = useState(['']);
  const [logs, show] = useState<AuditLogRecord[]>([]);
  const [next, setNext] = useState('');
  const [error, fail] = useState('');
  const [loading, wait] = useState(true);
  const [key, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    wait(true);
    fail('');
    auditLogs({
      search: filter.search.trim(),
      action: filter.action,
      from: boundary(filter.from),
      until: boundary(filter.until, true),
      entityType: account ? 'User' : '',
      entityId: account,
      cursor: pages[pages.length - 1],
    })
      .then((data) => {
        if (active) {
          show(data.logs);
          setNext(data.nextCursor || '');
        }
      })
      .catch((e) => {
        if (active) {
          fail(e.message || 'Unable to load activity');
          show([]);
          setNext('');
        }
      })
      .finally(() => {
        if (active) wait(false);
      });
    const timer =
      pages.length === 1
        ? window.setTimeout(() => refresh((k) => k + 1), 30000)
        : undefined;
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [filter, account, pages, key]);
  function navigate(list: string[]) {
    show([]);
    setNext('');
    page(list);
  }
  return (
    <section className="audit-log-workspace">
      <header className="audit-log-heading">
        <div>
          <small>ADMINISTRATION</small>
          <h2>Audit trail</h2>
          <p>Review recorded school activity and who made each change.</p>
        </div>
        <button disabled={loading} onClick={() => refresh((k) => k + 1)}>
          Refresh
        </button>
      </header>
      {account && (
        <div>
          Changes to account{' '}
          <Link to={'/admin/users/' + encodeURIComponent(account)}>
            {account}
          </Link>{' '}
          ·{' '}
          <button
            onClick={() => {
              setParams({});
              navigate(['']);
            }}
          >
            Show all records
          </button>
        </div>
      )}
      <form
        className="audit-filters"
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
          navigate(['']);
        }}
      >
        <label>
          Search activity
          <input
            type="search"
            maxLength={100}
            placeholder="Name, action, type or ID"
            value={draft.search}
            onChange={(e) => edit({ ...draft, search: e.target.value })}
          />
        </label>
        <label>
          Action
          <select
            value={draft.action}
            onChange={(e) => edit({ ...draft, action: e.target.value })}
          >
            <option value="">All actions</option>
            <option value="user.roles_updated">Role changes</option>
            <option value="user.status_updated">Status changes</option>
            <option value="user.password_reset">Password resets</option>
            <option value="user.profile_updated">Profile changes</option>
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            max={draft.until || '9999-12-31'}
            value={draft.from}
            onChange={(e) => edit({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          Through
          <input
            type="date"
            min={draft.from}
            max="9999-12-30"
            value={draft.until}
            onChange={(e) => edit({ ...draft, until: e.target.value })}
          />
        </label>
        <button className="primary">Apply filters</button>
        <button
          type="button"
          onClick={() => {
            edit(empty);
            apply(empty);
            navigate(['']);
          }}
        >
          Clear filters
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <nav className="audit-pages" aria-label="Activity pages">
        <span role="status">
          {loading
            ? 'Loading…'
            : 'Page ' + pages.length + ' · ' + logs.length + ' records'}{' '}
          {pages.length === 1 ? '· Refreshes every 30 seconds' : ''}
        </span>
        <button
          disabled={loading || pages.length === 1}
          onClick={() => navigate(pages.slice(0, -1))}
        >
          Newer
        </button>
        <button
          disabled={loading || !next}
          onClick={() => navigate([...pages, next])}
        >
          Older
        </button>
      </nav>
      <div className="audit-log-table-wrap">
        <table className="audit-log-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>Action</th>
              <th>Record</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log._id}>
                <td>{new Date(log.createdAt).toLocaleString()}</td>
                <td>{actorName(log.actorId)}</td>
                <td>
                  <code>{log.action}</code>
                  {(log.previous || log.current) && (
                    <p>
                      {log.previous || 'Unknown'} → {log.current || 'Unknown'}
                    </p>
                  )}
                </td>
                <td>
                  {log.entityType}
                  <small>{log.entityId}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !error && !logs.length && (
          <p>No recorded activity matches these filters.</p>
        )}
      </div>
    </section>
  );
}
