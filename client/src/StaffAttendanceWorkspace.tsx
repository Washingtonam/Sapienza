import { useEffect, useState } from 'react';
import { myStaffClock, recentStaffAttendance, saveStaffClockSettings, staffClockIn, staffClockOut, staffClockSettings, type StaffClockRecord, type StaffClockSettings } from './api';
import './staff-attendance.css';
import './staff-clock-dashboard.css';

function messageOf(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }
function localTime(value: string) { return new Date(value).toLocaleString(); }
function duration(record: StaffClockRecord, now = Date.now()) {
  const end = record.clockOutAt ? new Date(record.clockOutAt).getTime() : now;
  const minutes = Math.max(0, Math.floor((end - new Date(record.clockInAt).getTime()) / 60000));
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function MyStaffClockWorkspace({ compact = false }: { compact?: boolean } = {}) {
  const [activeShift, setActiveShift] = useState<StaffClockRecord | null>(null);
  const [history, setHistory] = useState<StaffClockRecord[]>([]);
  const [settings, setSettings] = useState<StaffClockSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([myStaffClock(), staffClockSettings()]).then(([result, clockSettings]) => {
      if (!active) return;
      setActiveShift(result.activeShift);
      setHistory(result.recentShifts);
      setSettings(clockSettings.settings);
    }).catch((loadError) => { if (active) setError(messageOf(loadError, 'Unable to load your time log')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);

  async function punch() {
    setSaving(true); setError(''); setMessage('');
    try {
      const { record } = activeShift ? await staffClockOut() : await staffClockIn();
      setMessage(activeShift ? `Clocked out at ${localTime(record.clockOutAt!)}.` : `Clocked in at ${localTime(record.clockInAt)}.`);
      setReloadKey((key) => key + 1);
    } catch (punchError) { setError(messageOf(punchError, 'Unable to update your time log')); }
    finally { setSaving(false); }
  }

  return <section className={`staff-clock-workspace${compact ? ' staff-clock-compact' : ''}`} aria-label="Staff time clock">
    {!compact && <header className="staff-clock-heading"><div><small>STAFF OPERATIONS</small><h2>My time clock</h2><p>Clock in when you arrive and clock out when you finish. Times are recorded by the server.</p></div></header>}
    {error && <p className="staff-clock-message staff-clock-error" role="alert">{error}</p>}
    {message && <p className="staff-clock-message" role="status">{message}</p>}
    {loading ? <p className="staff-clock-message" aria-live="polite">Loading your shift...</p> : <section className={`staff-clock-panel${activeShift ? ' is-active' : ''}`}>
      <div><small>{activeShift ? 'CURRENT SHIFT · CLOCKED IN' : settings?.enabled ? 'NO ACTIVE SHIFT' : 'CLOCK-IN PAUSED'}</small><strong>{activeShift ? localTime(activeShift.clockInAt) : settings?.enabled ? 'Ready to start your shift' : 'Clock-in is paused by the school'}</strong>{activeShift && <span>Elapsed: {duration(activeShift, now)}</span>}{settings && <span>Automatic clock-out: {settings.autoClockOutTime} · {settings.timeZone}</span>}</div>
      {settings && <button type="button" onClick={() => void punch()} disabled={saving || (!settings.enabled && !activeShift)}>{saving ? 'Saving...' : activeShift ? 'Clock out' : 'Clock in'}</button>}
    </section>}
    {!compact && <section className="staff-clock-history"><header><small>PERSONAL TIME LOG</small><h3>Recent shifts</h3></header>{history.length ? <div className="staff-clock-table-wrap"><table className="staff-clock-table"><thead><tr><th>Clock in</th><th>Clock out</th><th>Duration</th><th>Status</th></tr></thead><tbody>{history.map((record) => <tr key={record._id}><td>{localTime(record.clockInAt)}</td><td>{record.clockOutAt ? localTime(record.clockOutAt) : '—'}</td><td>{duration(record, now)}</td><td>{record.clockOutAt ? 'Closed' : 'Active'}</td></tr>)}</tbody></table></div> : <p className="staff-clock-message">No shifts recorded yet.</p>}</section>}
  </section>;
}

export function StaffClockSettingsWorkspace() {
  const [settings, setSettings] = useState<StaffClockSettings>({ enabled: true, autoClockOutTime: '18:00', timeZone: 'Africa/Lagos' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    staffClockSettings().then(({ settings: saved }) => { if (active) setSettings(saved); })
      .catch((loadError) => { if (active) setError(messageOf(loadError, 'Unable to load staff clock settings')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await saveStaffClockSettings(settings);
      setSettings(result.settings);
      setNotice(result.settings.enabled ? 'Staff clock-in is active and the settings have been saved.' : 'Staff clock-in is paused. Existing shifts can still be clocked out.');
    } catch (saveError) { setError(messageOf(saveError, 'Unable to save staff clock settings')); }
    finally { setSaving(false); }
  }

  return <section className="staff-clock-workspace">
    <header className="staff-clock-heading"><div><small>ADMINISTRATIVE SETTINGS</small><h2>Staff clock-in</h2><p>Enable or pause staff clock-in and set the daily automatic clock-out cutoff.</p></div></header>
    {error && <p className="staff-clock-message staff-clock-error" role="alert">{error}</p>}
    {notice && <p className="staff-clock-message" role="status">{notice}</p>}
    {loading ? <p className="staff-clock-message" aria-live="polite">Loading staff clock settings...</p> : <form className="staff-clock-settings-form" onSubmit={(event) => void submit(event)}>
      <label className="staff-clock-settings-toggle"><input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings((current) => ({ ...current, enabled: event.target.checked }))} /><span>Staff clock-in is enabled</span></label>
      <label>Automatic clock-out time<input type="time" value={settings.autoClockOutTime} onChange={(event) => setSettings((current) => ({ ...current, autoClockOutTime: event.target.value }))} required /></label>
      <label>School timezone<input value={settings.timeZone} onChange={(event) => setSettings((current) => ({ ...current, timeZone: event.target.value }))} placeholder="Africa/Lagos" required /></label>
      <p className="staff-clock-message">Any shift still active at the configured time is automatically closed using the school timezone. Staff can still clock out manually if the feature is paused.</p>
      <button type="submit" disabled={saving}>{saving ? 'Saving...' : settings.enabled ? 'Save and activate' : 'Save clock settings'}</button>
    </form>}
  </section>;
}

export function StaffAttendanceWorkspace() {
  const [hours, setHours] = useState(24);
  const [records, setRecords] = useState<StaffClockRecord[]>([]);
  const [currentlyClockedIn, setCurrentlyClockedIn] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    recentStaffAttendance(hours).then((result) => {
      if (!active) return;
      setRecords(result.records);
      setCurrentlyClockedIn(result.currentlyClockedIn);
    }).catch((loadError) => { if (active) setError(messageOf(loadError, 'Unable to load staff attendance')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hours, reloadKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      setReloadKey((key) => key + 1);
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  return <section className="staff-clock-workspace">
    <header className="staff-clock-heading"><div><small>ADMINISTRATIVE COMMAND CENTER</small><h2>Staff clock-in log</h2><p>Active clock-ins and staff shifts started within the selected period.</p></div><button type="button" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>Refresh</button></header>
    {error && <p className="staff-clock-message staff-clock-error" role="alert">{error}</p>}
    <div className="staff-clock-controls"><label>Recent shifts<select value={hours} onChange={(event) => setHours(Number(event.target.value))}><option value={8}>Last 8 hours</option><option value={24}>Last 24 hours</option><option value={48}>Last 48 hours</option><option value={168}>Last 7 days</option></select></label></div>
    <div className="staff-clock-metric"><small>CURRENTLY CLOCKED IN</small><strong>{loading ? '—' : currentlyClockedIn}</strong></div>
    {loading ? <p className="staff-clock-message" aria-live="polite">Loading staff time log...</p> : <div className="staff-clock-table-wrap"><table className="staff-clock-table"><thead><tr><th>Staff member</th><th>Employee number</th><th>Clock in</th><th>Clock out</th><th>Duration</th><th>Status</th></tr></thead><tbody>{records.map((record) => {
      const person = typeof record.userId === 'string' ? null : record.userId;
      const staff = typeof record.staffId === 'string' ? null : record.staffId;
      return <tr key={record._id}><td><strong>{person ? `${person.firstName} ${person.lastName}` : 'Staff account'}</strong><small>{person?.email ?? ''}</small></td><td>{staff?.employeeNumber ?? '—'}</td><td>{localTime(record.clockInAt)}</td><td>{record.clockOutAt ? localTime(record.clockOutAt) : '—'}</td><td>{duration(record, now)}</td><td><span className={record.clockOutAt ? 'staff-clock-closed' : 'staff-clock-active'}>{record.clockOutAt ? 'Clocked out' : 'Clocked in'}</span></td></tr>;
    })}</tbody></table>{!records.length && <p className="staff-clock-message">No staff shifts were recorded in this period.</p>}</div>}
  </section>;
}
