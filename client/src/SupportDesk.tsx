import { useEffect, useState } from 'react';
import {
  assignedSupportTickets,
  createSupportTicket,
  mySupportTickets,
  supportAssignees,
  supportTickets,
  updateSupportTicket,
  type SessionUser,
  type SupportPerson,
  type SupportTicketRecord
} from './api';
import './support-desk.css';

type TicketDraft = { status: SupportTicketRecord['status']; assignedTo: string; note: string };
type TicketTab = 'submit' | 'mine' | 'manage' | 'assigned';

const statusNames: Record<SupportTicketRecord['status'], string> = {
  new: 'New',
  under_review: 'Under review',
  resolved: 'Resolved'
};

function nameOf(person?: SupportPerson | null) {
  return person ? `${person.firstName} ${person.lastName}` : '';
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function SupportTicketCard({
  ticket,
  canManage,
  canUpdate,
  assignees,
  draft,
  saving,
  onDraftChange,
  onUpdate
}: {
  ticket: SupportTicketRecord;
  canManage: boolean;
  canUpdate: boolean;
  assignees: SupportPerson[];
  draft: TicketDraft;
  saving: boolean;
  onDraftChange: (draft: TicketDraft) => void;
  onUpdate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return <article className="support-ticket">
    <header className="support-ticket-heading">
      <div><small>{ticket.ticketNumber} · {ticket.category}</small><h3>{ticket.subject}</h3></div>
      <span className={`support-status support-status-${ticket.status}`}>{statusNames[ticket.status]}</span>
    </header>
    <p className="support-ticket-description">{ticket.description}</p>
    <div className="support-ticket-meta">
      <span>Submitted {new Date(ticket.createdAt).toLocaleString()}</span>
      <span>{ticket.anonymous ? 'Anonymous submission' : `From ${nameOf(ticket.submitterId) || 'School community member'}`}</span>
      <span>{ticket.assignedTo ? `Assigned to ${nameOf(ticket.assignedTo)}` : 'Unassigned'}</span>
    </div>
    <button className="support-link-button" type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
      {expanded ? 'Hide activity' : `View activity (${ticket.events.length})`}
    </button>
    {expanded && <ol className="support-timeline">{ticket.events.map((event) => <li key={event._id}>
      <div><strong>{event.type === 'submitted' ? 'Ticket submitted' : event.type === 'assigned' ? 'Assignment updated' : event.type === 'status_changed' ? `Status changed to ${statusNames[event.status ?? ticket.status]}` : 'Note added'}</strong>
        <small>{new Date(event.createdAt).toLocaleString()}{event.actorId ? ` · ${nameOf(event.actorId)}` : ''}</small>
        {event.assigneeId && <small>Assigned to {nameOf(event.assigneeId)}</small>}
        {event.message && <p>{event.message}</p>}
      </div>
    </li>)}</ol>}
    {canUpdate && <form className="support-ticket-update" onSubmit={(event) => { event.preventDefault(); onUpdate(); }}>
      <label>Status<select value={draft.status} onChange={(event) => onDraftChange({ ...draft, status: event.target.value as TicketDraft['status'] })}>
        {Object.entries(statusNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      {canManage && <label>Assign to<select value={draft.assignedTo} onChange={(event) => onDraftChange({ ...draft, assignedTo: event.target.value })}>
        <option value="">Unassigned</option>{assignees.map((person) => <option key={person._id} value={person._id}>{nameOf(person)}</option>)}
      </select></label>}
      {draft.status === 'resolved' && ticket.status !== 'resolved' && <label className="support-note-field">Resolution note<textarea value={draft.note} onChange={(event) => onDraftChange({ ...draft, note: event.target.value })} minLength={1} maxLength={2000} required /></label>}
      <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save update'}</button>
    </form>}
  </article>;
}

export function SupportDesk({ user }: { user: SessionUser }) {
  const permissions = user.roles?.flatMap((role) => role.permissions) ?? [];
  const canManage = permissions.includes('support:manage');
  const canHandleAssigned = permissions.includes('support:assigned');
  const [tab, setTab] = useState<TicketTab>('submit');
  const [category, setCategory] = useState<SupportTicketRecord['category']>('complaint');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [myTickets, setMyTickets] = useState<SupportTicketRecord[]>([]);
  const [queue, setQueue] = useState<SupportTicketRecord[]>([]);
  const [assignees, setAssignees] = useState<SupportPerson[]>([]);
  const [drafts, setDrafts] = useState<Record<string, TicketDraft>>({});
  const [queueStatus, setQueueStatus] = useState<'all' | SupportTicketRecord['status']>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingTicket, setSavingTicket] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const queueRequest = canManage ? supportTickets() : canHandleAssigned ? assignedSupportTickets() : Promise.resolve({ tickets: [] });
    const assigneeRequest = canManage ? supportAssignees() : Promise.resolve({ assignees: [] });
    Promise.all([mySupportTickets(), queueRequest, assigneeRequest])
      .then(([own, handled, availableAssignees]) => {
        if (!active) return;
        setMyTickets(own.tickets);
        setQueue(handled.tickets);
        setAssignees(availableAssignees.assignees);
        setDrafts(Object.fromEntries(handled.tickets.map((ticket) => [ticket._id, {
          status: ticket.status,
          assignedTo: ticket.assignedTo?._id ?? '',
          note: ''
        }])));
      })
      .catch((loadError) => { if (active) setError(errorText(loadError, 'Unable to load support tickets')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canManage, canHandleAssigned, reloadKey]);

  async function submitTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { ticket } = await createSupportTicket({ category, subject, description, anonymous });
      setSubject('');
      setDescription('');
      setAnonymous(false);
      setMessage(`Your submission was recorded as ${ticket.ticketNumber}.`);
      setTab('mine');
      setReloadKey((key) => key + 1);
    } catch (submitError) { setError(errorText(submitError, 'Unable to submit your ticket')); }
    finally { setSaving(false); }
  }

  async function updateTicket(ticket: SupportTicketRecord) {
    const draft = drafts[ticket._id];
    if (!draft) return;
    setSavingTicket(ticket._id);
    setError('');
    setMessage('');
    try {
      await updateSupportTicket(ticket._id, {
        status: draft.status,
        ...(canManage ? { assignedTo: draft.assignedTo || null } : {}),
        ...(draft.note.trim() ? { note: draft.note.trim() } : {})
      });
      setMessage(`Ticket ${ticket.ticketNumber} was updated.`);
      setReloadKey((key) => key + 1);
    } catch (updateError) { setError(errorText(updateError, 'Unable to update ticket')); }
    finally { setSavingTicket(''); }
  }

  const visibleTickets = tab === 'mine' ? myTickets : queue;
  const filteredTickets = visibleTickets.filter((ticket) => queueStatus === 'all' || ticket.status === queueStatus);
  const tabs: Array<[TicketTab, string]> = [
    ['submit', 'New submission'],
    ['mine', `My submissions (${myTickets.length})`],
    ...(canManage ? [['manage', `Ticket queue (${queue.length})`] as [TicketTab, string]] : canHandleAssigned ? [['assigned', `Assigned to me (${queue.length})`] as [TicketTab, string]] : [])
  ];

  return <section className="support-workspace">
    <header className="support-heading"><div><small>SCHOOL COMMUNITY</small><h2>Suggestion & incident desk</h2><p>Share concerns, suggestions, or incidents and track their progress.</p></div></header>
    {error && <p className="support-message support-error" role="alert">{error}</p>}
    {message && <p className="support-message" role="status">{message}</p>}
    <nav className="support-tabs" aria-label="Support desk sections">{tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</nav>
    {tab === 'submit' && <form className="support-submit-form" onSubmit={submitTicket}>
      <label>Type<select value={category} onChange={(event) => setCategory(event.target.value as SupportTicketRecord['category'])}>
        <option value="suggestion">Suggestion</option><option value="complaint">Complaint</option><option value="incident">Incident</option>
      </select></label>
      <label>Subject<input value={subject} onChange={(event) => setSubject(event.target.value)} minLength={4} maxLength={120} required /></label>
      <label>Details<textarea value={description} onChange={(event) => setDescription(event.target.value)} minLength={10} maxLength={5000} rows={6} required /></label>
      <label className="support-anonymous"><input type="checkbox" checked={anonymous} onChange={(event) => setAnonymous(event.target.checked)} /><span>Submit anonymously <small>Your name will be hidden from the school ticket queue. You can still track this submission from your account.</small></span></label>
      <button type="submit" disabled={saving}>{saving ? 'Submitting...' : 'Submit to the school'}</button>
    </form>}
    {tab !== 'submit' && <>
      {tab !== 'mine' && <label className="support-filter">Filter by status<select value={queueStatus} onChange={(event) => setQueueStatus(event.target.value as typeof queueStatus)}>
        <option value="all">All statuses</option><option value="new">New</option><option value="under_review">Under review</option><option value="resolved">Resolved</option>
      </select></label>}
      {loading ? <p className="support-empty" aria-live="polite">Loading tickets...</p> : filteredTickets.length ? <div className="support-ticket-list">{filteredTickets.map((ticket) => <SupportTicketCard
        key={ticket._id}
        ticket={ticket}
        canManage={canManage && tab !== 'mine'}
        canUpdate={tab !== 'mine' && (canManage || canHandleAssigned)}
        assignees={assignees}
        draft={drafts[ticket._id] ?? { status: ticket.status, assignedTo: ticket.assignedTo?._id ?? '', note: '' }}
        saving={savingTicket === ticket._id}
        onDraftChange={(draft) => setDrafts((current) => ({ ...current, [ticket._id]: draft }))}
        onUpdate={() => void updateTicket(ticket)}
      />)}</div> : <p className="support-empty">{tab === 'mine' ? 'You have not submitted any tickets yet.' : 'No tickets match this view.'}</p>}
    </>}
  </section>;
}
