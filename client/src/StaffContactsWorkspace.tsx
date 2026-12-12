import { useEffect, useMemo, useState } from 'react';
import { staffContactDirectory, updateStaffContact, type StaffContactRecord } from './api';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import './contact-workspaces.css';

type ContactDraft = { phoneNumber: string; whatsappNumber: string; whatsappSameAsPhone: boolean };

function draftFrom(staff: StaffContactRecord): ContactDraft {
  return {
    phoneNumber: staff.phoneNumber ?? '',
    whatsappNumber: staff.whatsappSameAsPhone ? '' : staff.whatsappNumber ?? '',
    whatsappSameAsPhone: staff.whatsappSameAsPhone
  };
}

export function StaffContactsWorkspace() {
  const [staff, setStaff] = useState<StaffContactRecord[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<ContactDraft>({ phoneNumber: '', whatsappNumber: '', whatsappSameAsPhone: false });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await staffContactDirectory();
      setStaff(result.staff);
      setSelectedId((current) => result.staff.some((item) => item._id === current) ? current : result.staff[0]?._id ?? '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load staff contacts');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const selected = useMemo(() => staff.find((item) => item._id === selectedId), [staff, selectedId]);
  useEffect(() => {
    if (!selected) return;
    setDraft(draftFrom(selected));
    setMessage(`Hello ${selected.userId.firstName}, I would like to follow up with you. Please let me know a convenient time to talk.`);
  }, [selected]);

  async function saveContact(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateStaffContact(selected._id, {
        phoneNumber: draft.phoneNumber,
        whatsappNumber: draft.whatsappSameAsPhone ? '' : draft.whatsappNumber,
        whatsappSameAsPhone: draft.whatsappSameAsPhone
      });
      setNotice(`Contact details updated for ${selected.userId.firstName} ${selected.userId.lastName}.`);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update staff contacts');
    } finally {
      setSaving(false);
    }
  }

  const whatsappUrl = selected ? buildWhatsAppUrl(draft.whatsappSameAsPhone ? draft.phoneNumber : draft.whatsappNumber, message) : null;
  const callUrl = selected ? phoneCallUrl(draft.phoneNumber) : null;
  const emailHref = selected ? emailUrl(selected.userId.email) : null;

  return <section className="contact-workspace">
    <header className="contact-workspace-heading">
      <div><small>ADMINISTRATION</small><h2>Staff contacts</h2><p>Select an active staff member to review or update contact details and open an editable WhatsApp draft.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
    </header>
    {error && <p className="contact-error" role="alert">{error}</p>}
    {notice && <p className="contact-notice" role="status">{notice}</p>}
    <label className="contact-select">Staff member
      <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} disabled={loading || !staff.length}>
        {staff.map((item) => <option key={item._id} value={item._id}>{item.userId.firstName} {item.userId.lastName} · {item.jobTitle} · {item.employeeNumber}</option>)}
      </select>
    </label>
    {selected ? <div className="contact-profile-card">
      <div><small>{selected.jobTitle}{selected.department ? ` · ${selected.department}` : ''}</small><h3>{selected.userId.firstName} {selected.userId.lastName}</h3>
        <div className="contact-actions">
          {emailHref && <a href={emailHref}>Email {selected.userId.email}</a>}
          {callUrl && <a href={callUrl}>Call {draft.phoneNumber}</a>}
          {whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp draft</a> : <span>WhatsApp number unavailable or invalid</span>}
        </div>
      </div>
      <form className="contact-edit-form" onSubmit={(event) => void saveContact(event)}>
        <label>Phone number<input type="tel" autoComplete="tel" maxLength={40} value={draft.phoneNumber} onChange={(event) => setDraft((current) => ({ ...current, phoneNumber: event.target.value }))} /></label>
        <label>WhatsApp number<input type="tel" autoComplete="tel" maxLength={40} disabled={draft.whatsappSameAsPhone} value={draft.whatsappSameAsPhone ? draft.phoneNumber : draft.whatsappNumber} onChange={(event) => setDraft((current) => ({ ...current, whatsappNumber: event.target.value }))} /></label>
        <label className="contact-checkbox"><input type="checkbox" checked={draft.whatsappSameAsPhone} onChange={(event) => setDraft((current) => ({ ...current, whatsappSameAsPhone: event.target.checked }))} />WhatsApp is the same as phone</label>
        <label className="contact-message">WhatsApp draft message<textarea maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
        <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save contact details'}</button>
        <p className="contact-hint">The message is only placed in WhatsApp as an editable draft. Sapienza does not send or store it.</p>
      </form>
    </div> : <p className="contact-hint">{loading ? 'Loading staff directory...' : 'No active staff profiles found.'}</p>}
  </section>;
}
