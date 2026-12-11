import { useEffect, useState } from 'react';
import {
  createGuardianRelationship,
  guardianOptions,
  guardianRelationships,
  updateGuardianRelationship,
  type GuardianOptionStudent,
  type GuardianOptionUser,
  type GuardianRelationshipRecord
} from './api';
import './guardian-contacts.css';

type ContactDraft = { relationship: string; phoneNumber: string; isPrimaryContact: boolean };

function studentName(student: GuardianOptionStudent) {
  return `${student.userId.firstName} ${student.userId.lastName}`;
}

export function GuardianContactsWorkspace() {
  const [relationships, setRelationships] = useState<GuardianRelationshipRecord[]>([]);
  const [students, setStudents] = useState<GuardianOptionStudent[]>([]);
  const [guardians, setGuardians] = useState<GuardianOptionUser[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ContactDraft>>({});
  const [studentId, setStudentId] = useState('');
  const [guardianId, setGuardianId] = useState('');
  const [relationship, setRelationship] = useState('Parent');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isPrimaryContact, setIsPrimaryContact] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([guardianRelationships(), guardianOptions()])
      .then(([relationshipData, options]) => {
        if (!active) return;
        setRelationships(relationshipData.relationships);
        setDrafts(Object.fromEntries(relationshipData.relationships.map((record) => [record._id, {
          relationship: record.relationship,
          phoneNumber: record.phoneNumber ?? '',
          isPrimaryContact: record.isPrimaryContact
        }])));
        setStudents(options.students);
        setGuardians(options.guardians);
        setStudentId((current) => options.students.some((student) => student._id === current) ? current : options.students[0]?._id ?? '');
        setGuardianId((current) => options.guardians.some((guardian) => guardian._id === current) ? current : options.guardians[0]?._id ?? '');
      })
      .catch((requestError) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load guardian contacts'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  async function addRelationship(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createGuardianRelationship({
        studentId,
        guardianId,
        relationship,
        ...(phoneNumber.trim() ? { phoneNumber: phoneNumber.trim() } : {}),
        isPrimaryContact
      });
      setNotice('Guardian contact added.');
      setRelationship('Parent');
      setPhoneNumber('');
      setIsPrimaryContact(false);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to add this guardian contact');
    } finally {
      setSaving(false);
    }
  }

  async function saveRelationship(record: GuardianRelationshipRecord) {
    const draft = drafts[record._id];
    if (!draft) return;
    setSavingId(record._id);
    setError('');
    setNotice('');
    try {
      await updateGuardianRelationship(record._id, {
        relationship: draft.relationship,
        phoneNumber: draft.phoneNumber.trim() || null,
        isPrimaryContact: draft.isPrimaryContact
      });
      setNotice(`Contact updated for ${record.guardianId.firstName} ${record.guardianId.lastName}.`);
      setRefreshKey((key) => key + 1);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update this guardian contact');
    } finally {
      setSavingId('');
    }
  }

  const isAlreadyLinked = (candidateId: string) => relationships.some((record) =>
    record.studentId._id === studentId && record.guardianId._id === candidateId
  );

  return <section className="guardian-contacts-workspace">
    <header className="guardian-contacts-heading">
      <div><small>STUDENT RECORDS</small><h2>Guardian contacts</h2><p>Maintain guardian relationships and phone numbers for school follow-up.</p></div>
      <button type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
    </header>
    {error && <p className="guardian-contacts-error" role="alert">{error}</p>}
    {notice && <p className="guardian-contacts-notice" role="status">{notice}</p>}
    <form className="guardian-contact-create" onSubmit={(event) => void addRelationship(event)}>
      <header><small>LINK A PARENT ACCOUNT</small><h3>Add guardian contact</h3></header>
      <label>Student<select value={studentId} onChange={(event) => setStudentId(event.target.value)} required disabled={!students.length}><option value="">Select student</option>{students.map((student) => <option key={student._id} value={student._id}>{studentName(student)} · {student.admissionNumber}{student.classId ? ` · ${student.classId.name}` : ''}</option>)}</select></label>
      <label>Parent account<select value={guardianId} onChange={(event) => setGuardianId(event.target.value)} required disabled={!guardians.length}><option value="">Select parent account</option>{guardians.map((guardian) => <option key={guardian._id} value={guardian._id} disabled={isAlreadyLinked(guardian._id)}>{guardian.firstName} {guardian.lastName} · {guardian.email}{isAlreadyLinked(guardian._id) ? ' · Already linked' : ''}</option>)}</select></label>
      <label>Relationship<input value={relationship} onChange={(event) => setRelationship(event.target.value)} minLength={1} maxLength={80} required /></label>
      <label>Phone number<input type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} maxLength={40} autoComplete="tel" /></label>
      <label className="guardian-primary-checkbox"><input type="checkbox" checked={isPrimaryContact} onChange={(event) => setIsPrimaryContact(event.target.checked)} />Mark as primary contact</label>
      <button type="submit" disabled={saving || !studentId || !guardianId}>{saving ? 'Saving...' : 'Add guardian'}</button>
      {!guardians.length && <p className="guardian-contacts-hint">No active parent accounts are available. An administrator must provision a parent account before it can be linked.</p>}
    </form>
    <section className="guardian-contact-list">
      <header><small>ACTIVE STUDENTS</small><h3>Linked contacts</h3></header>
      {loading && !relationships.length ? <p className="guardian-contacts-hint" aria-live="polite">Loading guardian records...</p> : relationships.length ? relationships.map((record) => {
        const draft = drafts[record._id] ?? { relationship: record.relationship, phoneNumber: record.phoneNumber ?? '', isPrimaryContact: record.isPrimaryContact };
        const name = `${record.guardianId.firstName} ${record.guardianId.lastName}`;
        return <article className="guardian-contact-card" key={record._id}>
          <div className="guardian-contact-person">
            <small>{record.studentId.admissionNumber}{record.studentId.classId ? ` · ${record.studentId.classId.name}` : ''}</small>
            <h4>{record.studentId.userId.firstName} {record.studentId.userId.lastName}</h4>
            <strong>{name}{record.isPrimaryContact ? ' · Primary contact' : ''}</strong>
            <a href={`mailto:${record.guardianId.email}`}>{record.guardianId.email}</a>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); void saveRelationship(record); }}>
            <label>Relationship<input value={draft.relationship} onChange={(event) => setDrafts((current) => ({ ...current, [record._id]: { ...draft, relationship: event.target.value } }))} maxLength={80} required /></label>
            <label>Phone number<input type="tel" value={draft.phoneNumber} onChange={(event) => setDrafts((current) => ({ ...current, [record._id]: { ...draft, phoneNumber: event.target.value } }))} maxLength={40} autoComplete="tel" /></label>
            <label className="guardian-primary-checkbox"><input type="checkbox" checked={draft.isPrimaryContact} onChange={(event) => setDrafts((current) => ({ ...current, [record._id]: { ...draft, isPrimaryContact: event.target.checked } }))} />Primary contact</label>
            <button type="submit" disabled={savingId === record._id || (draft.relationship === record.relationship && draft.phoneNumber === (record.phoneNumber ?? '') && draft.isPrimaryContact === record.isPrimaryContact)}>{savingId === record._id ? 'Saving...' : 'Save contact'}</button>
          </form>
        </article>;
      }) : <p className="guardian-contacts-hint">No guardian relationships have been linked to active students.</p>}
    </section>
  </section>;
}
