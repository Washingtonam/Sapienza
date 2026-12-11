import { useEffect, useMemo, useState } from 'react';
import { auditLogs, type AuditLogRecord } from './api';
import './audit-log.css';

function actorName(actor: AuditLogRecord['actorId']) {
  if (!actor) return 'System';
  return typeof actor === 'string' ? 'Staff account' : `${actor.firstName} ${actor.lastName}`;
}

export function AuditLogWorkspace() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    auditLogs()
      .then(({ logs: nextLogs }) => { if (active) setLogs(nextLogs); })
      .catch((requestError) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load the audit trail'); })
      .finally(() => { if (active) setLoading(false); });
    const timer = window.setInterval(() => setRefreshKey((key) => key + 1), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [refreshKey]);

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return logs;
    return logs.filter((log) => `${log.action} ${log.entityType} ${log.entityId ?? ''} ${actorName(log.actorId)}`.toLocaleLowerCase().includes(term));
  }, [logs, search]);

  return <section className="audit-log-workspace">
    <header className="audit-log-heading">
      <div><small>ADMINISTRATION</small><h2>Audit trail</h2><p>Recent account and school activity, with who performed each action and when.</p></div>
      <button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
    </header>
    <label className="audit-log-search">Search recent activity
      <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Action, staff member, record type, or ID" />
    </label>
    {error && <p className="audit-log-error" role="alert">{error}</p>}
    {loading && logs.length === 0 ? <p className="audit-log-message" aria-live="polite">Loading audit records...</p> : <>
      <p className="audit-log-caption">Showing {filteredLogs.length} of {logs.length} latest records. This list refreshes every 30 seconds.</p>
      <div className="audit-log-table-wrap">
        <table className="audit-log-table">
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th></tr></thead>
          <tbody>{filteredLogs.map((log) => <tr key={log._id}>
            <td><time dateTime={log.createdAt}>{new Date(log.createdAt).toLocaleString()}</time></td>
            <td>{actorName(log.actorId)}</td>
            <td><code>{log.action}</code></td>
            <td>{log.entityType}{log.entityId && <small>{log.entityId}</small>}</td>
          </tr>)}</tbody>
        </table>
        {!filteredLogs.length && <p className="audit-log-message">{logs.length ? 'No recent records match your search.' : 'No audit records have been recorded yet.'}</p>}
      </div>
    </>}
  </section>;
}
