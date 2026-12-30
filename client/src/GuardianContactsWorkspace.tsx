import { checkColumns } from './roster-checks';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  createGuardianRelationship,
  guardianOptions,
  guardianRelationships,
  updateGuardianRelationship,
  type GuardianOptionStudent,
  type GuardianOptionUser,
  type GuardianRelationshipRecord,
  type SessionUser
} from './api';
import { downloadCsv, parseCsv } from './csv-utils';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import './guardian-contacts.css';

type ContactDraft = { relationship: string; phoneNumber: string; isPrimaryContact: boolean };
type GuardianImportRow = {
  rowNumber: number;
  studentAdmissionNumber: string;
  guardianEmail: string;
  relationship: string;
  phoneNumber: string;
  isPrimaryContact: boolean;
  studentId: string;
  guardianId: string;
  issues: string[];
};

function studentName(student: GuardianOptionStudent) {
  return `${student.userId.firstName} ${student.userId.lastName}`;
}

export function GuardianContactsWorkspace({ user }: { user: SessionUser }) {
  const location = useLocation();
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
  const [bulkImporting, setBulkImporting] = useState(false);
  const [guardianImportPreview, setGuardianImportPreview] = useState<GuardianImportRow[] | null>(null);
  const [guardianImportReport, setGuardianImportReport] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const canReadStudentProfiles = !user.officeMode && user.roles?.some((role) =>
    ['admin', 'super_admin'].includes(role.name) && role.permissions.includes('academics:read')
  ) === true;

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

  useEffect(() => {
    if (location.hash !== '#guardian-import') return;
    const timer = window.setTimeout(() => document.getElementById('guardian-import')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    return () => window.clearTimeout(timer);
  }, [location.hash]);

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

  async function importRelationships(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBulkImporting(true);
    setError('');
    setNotice('');
    setGuardianImportPreview(null);
    setGuardianImportReport([]);
    try {
      if (!file.name.toLowerCase().endsWith('.csv')) throw new Error('Choose a CSV file for student-family links.');
      const lines: number[] = [];
      const rows = parseCsv(await file.text(), lines);
      const headers = rows.shift()?.map((header) => header.trim().toLowerCase().replace(/[\s_-]/g, '')) ?? [];
      checkColumns(headers, rows);
      const requiredHeaders = ['studentadmissionnumber', 'guardianemail', 'relationship'];
      const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
      if (missingHeaders.length) throw new Error(`Missing required CSV columns: ${missingHeaders.join(', ')}`);
      if (!rows.length) throw new Error('The CSV has no guardian contact rows');
      if (rows.length > 250) throw new Error('Import up to 250 guardian links at a time');
      const linkedPairs = new Set(relationships.map((record) => `${record.studentId._id}:${record.guardianId._id}`));
      const preview = rows.map((values, index): GuardianImportRow => {
        const row = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? '']));
        const studentAdmissionNumber = (row.studentadmissionnumber ?? '').trim();
        const guardianEmail = (row.guardianemail ?? '').trim();
        const student = students.find((item) => item.admissionNumber.toLowerCase() === studentAdmissionNumber.toLowerCase());
        const guardian = guardians.find((item) => item.email.toLowerCase() === guardianEmail.toLowerCase());
        const issues: string[] = [];
        if (!student) issues.push('Student admission number not found.');
        if (!guardian) issues.push('Active parent account email not found.');
        if (!row.relationship?.trim()) issues.push('Relationship is required.');
        if (student && guardian) {
          const pair = `${student._id}:${guardian._id}`;
          if (linkedPairs.has(pair)) issues.push('This guardian is already linked to that student.');
          else linkedPairs.add(pair);
        }
        const primaryValue = (row.isprimarycontact ?? '').trim().toLowerCase();
        return {
          rowNumber: lines[index + 1],
          studentAdmissionNumber,
          guardianEmail,
          relationship: (row.relationship ?? '').trim(),
          phoneNumber: row.phonenumber ?? '',
          isPrimaryContact: ['true', 'yes', '1'].includes(primaryValue),
          studentId: student?._id ?? '',
          guardianId: guardian?._id ?? '',
          issues
        };
      });
      setGuardianImportPreview(preview);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to prepare guardian link import');
    } finally {
      setBulkImporting(false);
    }
  }

  async function commitGuardianImport() {
    if (!guardianImportPreview) return;
    const validRows = guardianImportPreview.filter((row) => row.issues.length === 0);
    if (!validRows.length) return;
    setBulkImporting(true);
    setError('');
    setNotice('');
    setGuardianImportReport([]);
    const failures = guardianImportPreview.flatMap((row) => row.issues.map((issue) => `Row ${row.rowNumber}: ${issue}`));
    let linkedCount = 0;
    try {
      for (const row of validRows) {
        try {
          await createGuardianRelationship({
            studentId: row.studentId,
            guardianId: row.guardianId,
            relationship: row.relationship,
            ...(row.phoneNumber ? { phoneNumber: row.phoneNumber } : {}),
            isPrimaryContact: row.isPrimaryContact
          });
          linkedCount += 1;
        } catch (importError) {
          failures.push(`Row ${row.rowNumber}: ${importError instanceof Error ? importError.message : 'Unable to link guardian'}`);
        }
      }
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setGuardianImportReport(failures);
      setNotice(`${linkedCount} guardian link${linkedCount === 1 ? '' : 's'} created.${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
      setGuardianImportPreview(null);
      setRefreshKey((key) => key + 1);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import guardian contacts');
    } finally {
      setBulkImporting(false);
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
    {guardianImportReport.length > 0 && <section className="guardian-import-report" aria-label="Guardian import issues"><h4>Rows needing attention</h4><ul>{guardianImportReport.map((item) => <li key={item}>{item}</li>)}</ul></section>}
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
    <section className="guardian-contact-list guardian-contact-import" id="guardian-import">
      <header><small>BULK ONBOARDING</small><h3>Import student-family links</h3></header>
      <p className="guardian-contacts-hint">Use the student's admission number and the email of an existing parent account. Download the parent-account roster from Users &amp; roles to create accounts first.</p>
      <div className="guardian-import-actions"><button type="button" onClick={() => downloadCsv('student-guardian-template.csv', [['studentAdmissionNumber', 'guardianEmail', 'relationship', 'phoneNumber', 'isPrimaryContact']])}>Download guardian-link template</button><label>Choose completed CSV<input type="file" accept=".csv,text/csv" onChange={(event) => void importRelationships(event)} disabled={bulkImporting || loading || !students.length || !guardians.length} /></label></div>
      {guardianImportPreview && <section className="guardian-import-preview" aria-label="Guardian link import preview">
        <header><div><small>IMPORT PREVIEW</small><h4>{guardianImportPreview.filter((row) => row.issues.length === 0).length} ready · {guardianImportPreview.filter((row) => row.issues.length > 0).length} need attention</h4></div><p>Existing links and invalid rows will be skipped. Review the rows before creating links.</p></header>
        <div className="guardian-import-preview-table"><table><thead><tr><th>Row</th><th>Student admission number</th><th>Guardian email</th><th>Relationship</th><th>Validation</th></tr></thead><tbody>{guardianImportPreview.map((row) => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{row.studentAdmissionNumber || '—'}</td><td>{row.guardianEmail || '—'}</td><td>{row.relationship || '—'}</td><td>{row.issues.length ? row.issues.join(' ') : 'Ready to link'}</td></tr>)}</tbody></table></div>
        <footer><button type="button" onClick={() => setGuardianImportPreview(null)} disabled={bulkImporting}>Cancel</button><button type="button" onClick={() => void commitGuardianImport()} disabled={bulkImporting || guardianImportPreview.every((row) => row.issues.length > 0)}>{bulkImporting ? 'Creating links...' : `Create ${guardianImportPreview.filter((row) => row.issues.length === 0).length} valid link${guardianImportPreview.filter((row) => row.issues.length === 0).length === 1 ? '' : 's'}`}</button></footer>
      </section>}
    </section>
    <section className="guardian-contact-list">
      <header><small>ACTIVE STUDENTS</small><h3>Linked contacts</h3></header>
      {loading && !relationships.length ? <p className="guardian-contacts-hint" aria-live="polite">Loading guardian records...</p> : relationships.length ? relationships.map((record) => {
        const draft = drafts[record._id] ?? { relationship: record.relationship, phoneNumber: record.phoneNumber ?? '', isPrimaryContact: record.isPrimaryContact };
        const name = `${record.guardianId.firstName} ${record.guardianId.lastName}`;
        const guardianPhone = record.guardianId.phoneNumber ?? record.phoneNumber;
        const message = messageDrafts[record.guardianId._id] ?? `Hello ${record.guardianId.firstName}, I would like to follow up with you. Please let me know a convenient time to talk.`;
        const whatsappUrl = buildWhatsAppUrl(record.guardianId.whatsappNumber ?? guardianPhone, message);
        const callUrl = phoneCallUrl(guardianPhone);
        const mailtoUrl = emailUrl(record.guardianId.email);
        return <article className="guardian-contact-card" key={record._id}>
          <div className="guardian-contact-person">
            <small>{record.studentId.admissionNumber}{record.studentId.classId ? ` · ${record.studentId.classId.name}` : ''}</small>
            <h4>{record.studentId.userId.firstName} {record.studentId.userId.lastName}</h4>
            {canReadStudentProfiles && <Link to={`/admin/student-profiles?studentId=${encodeURIComponent(record.studentId._id)}`}>Open student profile</Link>}
            <strong>{name}{record.isPrimaryContact ? ' · Primary contact' : ''}</strong>
            <div className="guardian-contact-actions">
              {mailtoUrl && <a href={mailtoUrl}>Email {record.guardianId.email}</a>}
              {callUrl && <a href={callUrl}>Call {guardianPhone}</a>}
              {whatsappUrl ? <a href={whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp draft</a> : <span>WhatsApp number unavailable or invalid</span>}
            </div>
            {record.guardianId.householdAddress && <p><strong>Household address</strong><br />{record.guardianId.householdAddress}</p>}
            <label className="guardian-message-draft">WhatsApp draft<textarea value={message} maxLength={1000} onChange={(event) => setMessageDrafts((current) => ({ ...current, [record.guardianId._id]: event.target.value }))} /></label>
            <small>Opening WhatsApp creates an editable draft; it does not send the message.</small>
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
