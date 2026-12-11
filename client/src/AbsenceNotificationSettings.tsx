import { useEffect, useState } from 'react';
import { absenceNotificationDeliveries, absenceNotificationSettings, saveAbsenceNotificationSettings, type AbsenceNotificationDelivery, type AbsenceNotificationPolicy } from './api';

const defaultPolicy: AbsenceNotificationPolicy = { enabled: false, channels: { inApp: true, email: false, sms: false } };

export function AbsenceNotificationSettings() {
  const [policy, setPolicy] = useState(defaultPolicy);
  const [deliveries, setDeliveries] = useState<AbsenceNotificationDelivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([absenceNotificationSettings(), absenceNotificationDeliveries()])
      .then(([settings, history]) => {
        if (!active) return;
        setPolicy(settings.policy);
        setDeliveries(history.deliveries);
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load notification settings'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { policy: saved } = await saveAbsenceNotificationSettings(policy);
      setPolicy(saved);
      setNotice('Absence notification settings saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save notification settings');
    } finally {
      setSaving(false);
    }
  }

  function setChannel(channel: keyof AbsenceNotificationPolicy['channels'], checked: boolean) {
    setPolicy((current) => ({ ...current, channels: { ...current.channels, [channel]: checked } }));
  }

  return <section className="registrar-workspace">
    <div className="registrar-heading"><div><small>ATTENDANCE FOLLOW-UP</small><h2>Absence notifications</h2></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="registrar-notice" role="status">{notice}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading notification settings...</p> : <>
      <form className="registrar-publish-form" onSubmit={save}>
        <p>Notifications are created when a class roll call records a student with at least two consecutive absences. A streak generates one attempt per recipient and channel.</p>
        <label><input type="checkbox" checked={policy.enabled} onChange={(event) => setPolicy((current) => ({ ...current, enabled: event.target.checked }))} /> Enable absence notifications</label>
        <label><input type="checkbox" checked={policy.channels.inApp} onChange={(event) => setChannel('inApp', event.target.checked)} /> In-app notifications</label>
        <label><input type="checkbox" checked={policy.channels.email} onChange={(event) => setChannel('email', event.target.checked)} /> Email webhook (requires server credentials)</label>
        <label><input type="checkbox" checked={policy.channels.sms} onChange={(event) => setChannel('sms', event.target.checked)} /> SMS webhook (requires server credentials)</label>
        <button className="primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save notification settings'}</button>
      </form>
      <div className="registrar-table-wrap"><h3>Recent notification attempts</h3><table className="registrar-table"><thead><tr><th>Time</th><th>Channel</th><th>Outcome</th><th>Status</th></tr></thead><tbody>{deliveries.map((delivery, index) => <tr key={`${delivery.createdAt}-${delivery.channel}-${index}`}><td>{new Date(delivery.createdAt).toLocaleString()}</td><td>{delivery.channel.replace('_', ' ')}</td><td>{delivery.outcome ?? 'Pending'}</td><td>{delivery.status}</td></tr>)}</tbody></table>{deliveries.length === 0 && <p className="muted">No notification attempts have been recorded.</p>}</div>
    </>}
  </section>;
}
