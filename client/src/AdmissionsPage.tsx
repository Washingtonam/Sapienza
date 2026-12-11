import { useEffect, useMemo, useState } from 'react';
import {
  admissionsInquiries,
  submitAdmissionsInquiry,
  updateAdmissionsInquiry,
  type AdmissionsInquiryRecord
} from './api';
import './admissions.css';

type InquiryDraft = { status: AdmissionsInquiryRecord['status']; note: string };

const statusLabels: Record<AdmissionsInquiryRecord['status'], string> = {
  new: 'New',
  contacted: 'Contacted',
  closed: 'Closed'
};

function actorName(actor: AdmissionsInquiryRecord['events'][number]['actorId']) {
  if (!actor) return '';
  return typeof actor === 'string' ? 'Staff member' : `${actor.firstName} ${actor.lastName}`;
}

export function PublicAdmissionsPage() {
  const [draft, setDraft] = useState({ parentName: '', email: '', phone: '', yearOfEntry: '', message: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setSent(false);
    if (!draft.email.trim() && !draft.phone.trim()) {
      setError('Please provide an email address or phone number so the admissions team can reply.');
      return;
    }
    setSubmitting(true);
    try {
      await submitAdmissionsInquiry({
        parentName: draft.parentName,
        ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
        ...(draft.phone.trim() ? { phone: draft.phone.trim() } : {}),
        ...(draft.yearOfEntry.trim() ? { yearOfEntry: draft.yearOfEntry.trim() } : {}),
        message: draft.message
      });
      setDraft({ parentName: '', email: '', phone: '', yearOfEntry: '', message: '' });
      setSent(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to send your inquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="admissions admissions-page">
    <small>ADMISSIONS</small>
    <h2>Begin your Sapienza journey.</h2>
    <p>Ask our admissions team about the application process, school programmes, or entry planning. A team member can follow up using the contact detail you provide.</p>
    <form className="admissions-inquiry-form" onSubmit={(event) => void submit(event)}>
      <label>Parent or guardian name<input value={draft.parentName} onChange={(event) => setDraft((current) => ({ ...current, parentName: event.target.value }))} autoComplete="name" minLength={2} maxLength={120} required /></label>
      <div className="admissions-contact-fields">
        <label>Email address<input type="email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} autoComplete="email" maxLength={254} /></label>
        <label>Phone number<input type="tel" value={draft.phone} onChange={(event) => setDraft((current) => ({ ...current, phone: event.target.value }))} autoComplete="tel" maxLength={40} /></label>
      </div>
      <small className="admissions-form-hint">Provide at least one contact method. No child's name or sensitive records are needed for an initial inquiry.</small>
      <label>Intended year or class of entry<input value={draft.yearOfEntry} onChange={(event) => setDraft((current) => ({ ...current, yearOfEntry: event.target.value }))} maxLength={80} placeholder="Optional" /></label>
      <label>How can we help?<textarea value={draft.message} onChange={(event) => setDraft((current) => ({ ...current, message: event.target.value }))} minLength={10} maxLength={2000} rows={5} required /></label>
      {error && <p className="admissions-form-error" role="alert">{error}</p>}
      {sent && <p className="admissions-form-success" role="status">Your inquiry has been sent to the admissions team.</p>}
      <button type="submit" disabled={submitting}>{submitting ? 'Sending...' : 'Send inquiry'}</button>
    </form>
  </section>;
}

export function AdmissionsInquiryWorkspace() {
  const [inquiries, setInquiries] = useState<AdmissionsInquiryRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, InquiryDraft>>({});
  const [filter, setFilter] = useState<'all' | AdmissionsInquiryRecord['status']>('new');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    admissionsInquiries()
      .then(({ inquiries: nextInquiries }) => {
        if (!active) return;
        setInquiries(nextInquiries);
        setDrafts(Object.fromEntries(nextInquiries.map((inquiry) => [inquiry._id, { status: inquiry.status, note: '' }])));
      })
      .catch((requestError) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load admissions inquiries'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  const visibleInquiries = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return inquiries.filter((inquiry) => (filter === 'all' || inquiry.status === filter)
      && (!term || `${inquiry.parentName} ${inquiry.email ?? ''} ${inquiry.phone ?? ''} ${inquiry.yearOfEntry ?? ''} ${inquiry.message}`.toLocaleLowerCase().includes(term)));
  }, [filter, inquiries, search]);

  async function saveInquiry(inquiry: AdmissionsInquiryRecord) {
    const draft = drafts[inquiry._id];
    if (!draft) return;
    setSavingId(inquiry._id);
    setError('');
    try {
      await updateAdmissionsInquiry(inquiry._id, {
        ...(draft.status !== inquiry.status ? { status: draft.status } : {}),
        ...(draft.note.trim() ? { note: draft.note.trim() } : {})
      });
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update this inquiry');
    } finally {
      setSavingId('');
    }
  }

  return <section className="admissions-workspace">
    <header className="admissions-workspace-heading">
      <div><small>SECRETARY WORKSPACE</small><h2>Admissions inquiries</h2><p>Review prospective families’ questions and record follow-up activity.</p></div>
      <button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
    </header>
    {error && <p className="admissions-form-error" role="alert">{error}</p>}
    <div className="admissions-workspace-controls">
      <div className="admissions-tabs" aria-label="Filter inquiries">{(['new', 'contacted', 'closed', 'all'] as const).map((value) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'all' ? 'All' : statusLabels[value]}</button>)}</div>
      <label>Search inquiries<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, contact, entry year, or message" /></label>
    </div>
    {loading && inquiries.length === 0 ? <p className="admissions-workspace-message" aria-live="polite">Loading admissions inquiries...</p> : <div className="admissions-inquiry-list">
      {visibleInquiries.map((inquiry) => {
        const draft = drafts[inquiry._id] ?? { status: inquiry.status, note: '' };
        const requiresNote = draft.status === 'closed' && inquiry.status !== 'closed';
        return <article className="admissions-inquiry-card" key={inquiry._id}>
          <header><div><small>Received {new Date(inquiry.createdAt).toLocaleString()}</small><h3>{inquiry.parentName}</h3></div><span className={`admissions-status admissions-status-${inquiry.status}`}>{statusLabels[inquiry.status]}</span></header>
          <div className="admissions-inquiry-contact">
            {inquiry.email && <a href={`mailto:${inquiry.email}`}>{inquiry.email}</a>}
            {inquiry.phone && <a href={`tel:${inquiry.phone}`}>{inquiry.phone}</a>}
            {inquiry.yearOfEntry && <span>Entry interest: {inquiry.yearOfEntry}</span>}
          </div>
          <p className="admissions-inquiry-message">{inquiry.message}</p>
          <details className="admissions-inquiry-history"><summary>Follow-up history ({inquiry.events.length})</summary><ol>{inquiry.events.map((event) => <li key={event._id}>
            <strong>{event.type === 'submitted' ? 'Inquiry received' : event.type === 'status_changed' ? `Status changed to ${statusLabels[event.status ?? inquiry.status]}` : 'Note added'}</strong>
            <small>{new Date(event.createdAt).toLocaleString()}{actorName(event.actorId) ? ` · ${actorName(event.actorId)}` : ''}</small>
            {event.note && <p>{event.note}</p>}
          </li>)}</ol></details>
          <form className="admissions-inquiry-update" onSubmit={(event) => { event.preventDefault(); void saveInquiry(inquiry); }}>
            <label>Status<select value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [inquiry._id]: { ...draft, status: event.target.value as InquiryDraft['status'] } }))}>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <label>Follow-up note{requiresNote && <span aria-hidden="true"> (required to close)</span>}<textarea value={draft.note} onChange={(event) => setDrafts((current) => ({ ...current, [inquiry._id]: { ...draft, note: event.target.value } }))} maxLength={2000} required={requiresNote} rows={2} /></label>
            <button type="submit" disabled={savingId === inquiry._id || (draft.status === inquiry.status && !draft.note.trim())}>{savingId === inquiry._id ? 'Saving...' : 'Save update'}</button>
          </form>
        </article>;
      })}
      {!visibleInquiries.length && <p className="admissions-workspace-message">{inquiries.length ? 'No inquiries match this filter.' : 'No admissions inquiries have been received yet.'}</p>}
    </div>}
  </section>;
}
