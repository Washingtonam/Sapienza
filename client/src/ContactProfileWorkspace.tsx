import { useEffect, useState } from 'react';
import { myContactProfile, updateMyContactProfile, type ContactFields, type ContactProfile } from './api';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import './contact-workspaces.css';

const emptyContact: ContactFields = { phoneNumber: '', whatsappNumber: '', whatsappSameAsPhone: false, householdAddress: '' };

export function ContactProfileWorkspace() {
  const [profile, setProfile] = useState<ContactProfile | null>(null);
  const [draft, setDraft] = useState<ContactFields>(emptyContact);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const result = await myContactProfile();
      setProfile(result.profile);
      setDraft({
        phoneNumber: result.profile.phoneNumber ?? '',
        whatsappNumber: result.profile.whatsappSameAsPhone ? '' : result.profile.whatsappNumber ?? '',
        whatsappSameAsPhone: result.profile.whatsappSameAsPhone,
        householdAddress: result.profile.householdAddress ?? ''
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load contact details');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateMyContactProfile({
        phoneNumber: draft.phoneNumber,
        whatsappNumber: draft.whatsappNumber,
        whatsappSameAsPhone: draft.whatsappSameAsPhone,
        ...(profile?.kind === 'guardian' ? { householdAddress: draft.householdAddress ?? '' } : {})
      });
      setNotice('Your contact details were saved.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save contact details');
    } finally {
      setSaving(false);
    }
  }

  const phone = draft.phoneNumber;
  const whatsapp = draft.whatsappSameAsPhone ? phone : draft.whatsappNumber;
  const callUrl = phoneCallUrl(phone);
  const emailHref = emailUrl(profile?.email);
  const whatsappUrl = buildWhatsAppUrl(whatsapp, message || 'Hello, I would like to follow up with you.');
  const displayName = profile ? `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() : '';

  return <section className="contact-workspace">
    <header className="contact-workspace-heading"><div><small>MY ACCOUNT</small><h2>Contact details</h2><p>Keep your phone, WhatsApp, and address up to date for school follow-up.</p></div><button type="button" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button></header>
    {error && <p className="contact-error" role="alert">{error}</p>}
    {notice && <p className="contact-notice" role="status">{notice}</p>}
    {profile && <div className="contact-profile-card">
      <div><small>{profile.kind === 'guardian' ? 'PARENT / GUARDIAN' : 'STAFF PROFILE'}</small><h3>{displayName}</h3><div className="contact-actions">
        {emailHref && <a href={emailHref}>Email {profile.email}</a>}
        {callUrl && <a href={callUrl}>Call {phone}</a>}
        {whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp draft</a> : <span>WhatsApp number unavailable or invalid</span>}
      </div></div>
      <form className="contact-edit-form" onSubmit={(event) => void save(event)}>
        <label>Phone number<input type="tel" autoComplete="tel" maxLength={40} value={draft.phoneNumber} onChange={(event) => setDraft((current) => ({ ...current, phoneNumber: event.target.value }))} /></label>
        <label>WhatsApp number<input type="tel" autoComplete="tel" maxLength={40} disabled={draft.whatsappSameAsPhone} value={draft.whatsappSameAsPhone ? draft.phoneNumber : draft.whatsappNumber} onChange={(event) => setDraft((current) => ({ ...current, whatsappNumber: event.target.value }))} /></label>
        <label className="contact-checkbox"><input type="checkbox" checked={draft.whatsappSameAsPhone} onChange={(event) => setDraft((current) => ({ ...current, whatsappSameAsPhone: event.target.checked }))} />WhatsApp is the same as phone</label>
        {profile.kind === 'guardian' && <label>Household address<textarea maxLength={300} value={draft.householdAddress ?? ''} onChange={(event) => setDraft((current) => ({ ...current, householdAddress: event.target.value }))} /></label>}
        <label className="contact-message">WhatsApp draft message<textarea maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write an optional draft before opening WhatsApp" /></label>
        <button type="submit" disabled={saving || loading}>{saving ? 'Saving...' : 'Save contact details'}</button>
        <p className="contact-hint">WhatsApp opens an editable draft. Nothing is sent automatically.</p>
      </form>
    </div>}
  </section>;
}
