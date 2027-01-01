import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createStudentConductRecord,
  createStudentHealthRecord,
  myWelfareRecords,
  studentConductRecords,
  studentHealthRecords,
  welfareStudents,
  type MyWelfareRecords,
  type SessionUser,
  type StudentConductRecord,
  type StudentHealthRecord,
  type WelfareStudent
} from './api';
import './student-welfare.css';

type View = 'health' | 'conduct' | 'family';
type HealthDraft = { studentId: string; visitReason: string; medication: string; allergyNote: string; guardianSummary: string; internalNotes: string };
type ConductDraft = { studentId: string; recordType: StudentConductRecord['recordType']; category: string; description: string; actionTaken: string; guardianSummary: string; internalNotes: string };

const emptyHealthDraft: HealthDraft = { studentId: '', visitReason: '', medication: '', allergyNote: '', guardianSummary: '', internalNotes: '' };
const emptyConductDraft: ConductDraft = { studentId: '', recordType: 'discipline', category: '', description: '', actionTaken: '', guardianSummary: '', internalNotes: '' };
function errorText(error: unknown, fallback: string) { return error instanceof Error ? error.message : fallback; }
function studentName(student?: WelfareStudent | null) { return student ? `${student.userId.firstName} ${student.userId.lastName}` : 'Student'; }

function FamilyWelfare({ records, studentView }: { studentView?: boolean; records: MyWelfareRecords }) {
  return <section className="welfare-family">
    <header className="welfare-heading"><div><small>{studentView ? 'STUDENT PORTAL' : 'PARENT PORTAL'}</small><h2>Student health &amp; welfare</h2><p>{studentView ? 'Your health updates, conduct and commendations.' : 'Health updates, discipline records and commendations for linked children.'}</p></div></header>
    {!records.students.length ? <p className="welfare-empty">No student profiles are linked to this account. Contact the school office if this is unexpected.</p> : records.students.map((student) => {
      const health = records.healthRecords.filter((record) => record.studentId._id === student._id);
      const conduct = records.conductRecords.filter((record) => record.studentId._id === student._id);
      return <section className="welfare-child" key={student._id}>
        <header><small>{student.admissionNumber}{student.classId ? ` · ${student.classId.name}` : ''}</small><h3>{studentName(student)}</h3></header>
        <div className="welfare-record-columns">
          <section><h4>Health updates</h4>{health.map((record) => <article className="welfare-record-card" key={record._id}>
            <small>{new Date(record.visitedAt).toLocaleString()}</small><p>{record.guardianSummary}</p>
            {record.medication && <p><strong>Medication given:</strong> {record.medication}</p>}
            {record.allergyNote && <p><strong>Allergy / care note:</strong> {record.allergyNote}</p>}
          </article>)}{!health.length && <p className="welfare-empty">No health updates recorded.</p>}</section>
          <section><h4>Discipline &amp; commendations</h4>{conduct.map((record) => <article className={`welfare-record-card welfare-${record.recordType}`} key={record._id}>
            <small>{record.recordType === 'commendation' ? 'COMMENDATION' : 'DISCIPLINE'} · {record.category} · {new Date(record.occurredAt).toLocaleDateString()}</small><p>{record.guardianSummary}</p>
          </article>)}{!conduct.length && <p className="welfare-empty">No conduct or commendation records.</p>}</section>
        </div>
      </section>;
    })}
  </section>;
}

export function StudentWelfareWorkspace({ view, user, student }: { student?: boolean; view: View; user?: SessionUser }) {
  const permissions = user?.roles?.flatMap((role) => role.permissions) ?? [];
  const canManageHealth = permissions.includes('welfare:health:manage');
  const canReadHealth = permissions.includes('welfare:health:read') || canManageHealth;
  const canManageConduct = permissions.includes('welfare:conduct:manage');
  const canReadConduct = permissions.includes('welfare:conduct:read') || canManageConduct;
  const canReadStudentProfiles = !user?.officeMode && permissions.includes('academics:read')
    && user?.roles?.some((role) => ['admin', 'super_admin'].includes(role.name)) === true;
  const [students, setStudents] = useState<WelfareStudent[]>([]);
  const [healthRecords, setHealthRecords] = useState<StudentHealthRecord[]>([]);
  const [conductRecords, setConductRecords] = useState<StudentConductRecord[]>([]);
  const [familyRecords, setFamilyRecords] = useState<MyWelfareRecords | null>(null);
  const [healthDraft, setHealthDraft] = useState<HealthDraft>(emptyHealthDraft);
  const [conductDraft, setConductDraft] = useState<ConductDraft>(emptyConductDraft);
  const [conductFilter, setConductFilter] = useState<'all' | StudentConductRecord['recordType']>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    async function load() {
      if (view === 'family') {
        const result = await myWelfareRecords();
        if (active) setFamilyRecords(result);
      } else if (view === 'health') {
        const [recordData, studentData] = await Promise.all([
          studentHealthRecords(),
          canManageHealth ? welfareStudents('health') : Promise.resolve({ students: [] as WelfareStudent[] })
        ]);
        if (!active) return;
        setHealthRecords(recordData.records);
        setStudents(studentData.students);
        setHealthDraft((current) => ({ ...current, studentId: current.studentId || studentData.students[0]?._id || '' }));
      } else {
        const [recordData, studentData] = await Promise.all([
          studentConductRecords(),
          canManageConduct ? welfareStudents('conduct') : Promise.resolve({ students: [] as WelfareStudent[] })
        ]);
        if (!active) return;
        setConductRecords(recordData.records);
        setStudents(studentData.students);
        setConductDraft((current) => ({ ...current, studentId: current.studentId || studentData.students[0]?._id || '' }));
      }
    }
    load().catch((loadError) => { if (active) setError(errorText(loadError, 'Unable to load student welfare records')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view, canManageHealth, canManageConduct, reloadKey]);

  async function submitHealth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      await createStudentHealthRecord({
        studentId: healthDraft.studentId,
        visitReason: healthDraft.visitReason,
        guardianSummary: healthDraft.guardianSummary,
        ...(healthDraft.medication.trim() ? { medication: healthDraft.medication.trim() } : {}),
        ...(healthDraft.allergyNote.trim() ? { allergyNote: healthDraft.allergyNote.trim() } : {}),
        ...(healthDraft.internalNotes.trim() ? { internalNotes: healthDraft.internalNotes.trim() } : {})
      });
      setHealthDraft((current) => ({ ...emptyHealthDraft, studentId: current.studentId }));
      setMessage('Health visit recorded and audit logged.');
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to save health record')); }
    finally { setSaving(false); }
  }

  async function submitConduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      await createStudentConductRecord({
        studentId: conductDraft.studentId,
        recordType: conductDraft.recordType,
        category: conductDraft.category,
        description: conductDraft.description,
        guardianSummary: conductDraft.guardianSummary,
        ...(conductDraft.actionTaken.trim() ? { actionTaken: conductDraft.actionTaken.trim() } : {}),
        ...(conductDraft.internalNotes.trim() ? { internalNotes: conductDraft.internalNotes.trim() } : {})
      });
      setConductDraft((current) => ({ ...emptyConductDraft, studentId: current.studentId }));
      setMessage('Student welfare record saved and audit logged.');
      setReloadKey((key) => key + 1);
    } catch (saveError) { setError(errorText(saveError, 'Unable to save student conduct record')); }
    finally { setSaving(false); }
  }

  if (view === 'family') {
    if (loading) return <p className="welfare-empty" aria-live="polite">Loading linked student records...</p>;
    if (error) return <p className="welfare-error" role="alert">{error}</p>;
    return familyRecords ? <FamilyWelfare studentView={student} records={familyRecords} /> : null;
  }
  if (view === 'health' && !canReadHealth) return <p className="welfare-error" role="alert">You do not have permission to view health records.</p>;
  if (view === 'conduct' && !canReadConduct) return <p className="welfare-error" role="alert">You do not have permission to view conduct records.</p>;

  const filteredConduct = conductRecords.filter((record) => conductFilter === 'all' || record.recordType === conductFilter);
  return <section className="welfare-workspace">
    <header className="welfare-heading"><div><small>{view === 'health' ? 'SCHOOL NURSE / ADMINISTRATION' : 'STUDENT WELFARE'}</small><h2>{view === 'health' ? 'Student health log' : 'Discipline & commendations'}</h2><p>{view === 'health' ? 'Authorized health staff record clinic visits; administrators can review the protected log.' : 'Record behavior incidents and positive recognition for students in your authorized scope.'}</p></div></header>
    {error && <p className="welfare-error" role="alert">{error}</p>}
    {message && <p className="welfare-message" role="status">{message}</p>}
    {loading ? <p className="welfare-empty" aria-live="polite">Loading welfare records...</p> : view === 'health' ? <>
      {canManageHealth && <form className="welfare-form" onSubmit={submitHealth}>
        <h3>Record clinic visit</h3>
        <label>Student<select value={healthDraft.studentId} onChange={(event) => setHealthDraft({ ...healthDraft, studentId: event.target.value })} required><option value="">Select student</option>{students.map((student) => <option key={student._id} value={student._id}>{studentName(student)} · {student.admissionNumber}</option>)}</select></label>
        <label>Reason for visit<textarea value={healthDraft.visitReason} onChange={(event) => setHealthDraft({ ...healthDraft, visitReason: event.target.value })} minLength={3} maxLength={1000} rows={2} required /></label>
        <label>Medication given (optional)<textarea value={healthDraft.medication} onChange={(event) => setHealthDraft({ ...healthDraft, medication: event.target.value })} maxLength={1000} rows={2} /></label>
        <label>Allergy / care note (optional)<textarea value={healthDraft.allergyNote} onChange={(event) => setHealthDraft({ ...healthDraft, allergyNote: event.target.value })} maxLength={1000} rows={2} /></label>
        <label>Update for parent / guardian<textarea value={healthDraft.guardianSummary} onChange={(event) => setHealthDraft({ ...healthDraft, guardianSummary: event.target.value })} minLength={3} maxLength={2000} rows={3} required /></label>
        <label>Restricted clinical note (optional)<textarea value={healthDraft.internalNotes} onChange={(event) => setHealthDraft({ ...healthDraft, internalNotes: event.target.value })} maxLength={3000} rows={3} /></label>
        <button type="submit" disabled={saving || !students.length}>{saving ? 'Saving...' : 'Record visit'}</button>
      </form>}
      <div className="welfare-record-list">{healthRecords.map((record) => <article className="welfare-record-card" key={record._id}>
        <header><div><small>{record.studentId.classId?.name ?? 'Class not set'} · {record.studentId.admissionNumber}</small><h3>{studentName(record.studentId)}</h3>{canReadStudentProfiles && <Link to={`/admin/student-profiles?studentId=${encodeURIComponent(record.studentId._id)}`}>Open student profile</Link>}</div><time>{new Date(record.visitedAt).toLocaleString()}</time></header>
        <p><strong>Visit:</strong> {record.visitReason}</p>
        {record.medication && <p><strong>Medication:</strong> {record.medication}</p>}
        {record.allergyNote && <p><strong>Allergy / care note:</strong> {record.allergyNote}</p>}
        <p><strong>Guardian update:</strong> {record.guardianSummary}</p>
        {record.internalNotes && <p className="welfare-private-note"><strong>Restricted clinical note:</strong> {record.internalNotes}</p>}
        {record.loggedBy && <small>Recorded by {record.loggedBy.firstName} {record.loggedBy.lastName}</small>}
      </article>)}{!healthRecords.length && <p className="welfare-empty">No health visits recorded.</p>}</div>
    </> : <>
      {canManageConduct && <form className="welfare-form" onSubmit={submitConduct}>
        <h3>Add discipline or commendation record</h3>
        <label>Student<select value={conductDraft.studentId} onChange={(event) => setConductDraft({ ...conductDraft, studentId: event.target.value })} required><option value="">Select student</option>{students.map((student) => <option key={student._id} value={student._id}>{studentName(student)} · {student.admissionNumber}{student.classId ? ` · ${student.classId.name}` : ''}</option>)}</select></label>
        <label>Record type<select value={conductDraft.recordType} onChange={(event) => setConductDraft({ ...conductDraft, recordType: event.target.value as ConductDraft['recordType'] })}><option value="discipline">Discipline / incident</option><option value="commendation">Commendation / award</option></select></label>
        <label>Category<input placeholder="Classroom conduct, service, achievement..." value={conductDraft.category} onChange={(event) => setConductDraft({ ...conductDraft, category: event.target.value })} maxLength={100} required /></label>
        <label>Details<textarea value={conductDraft.description} onChange={(event) => setConductDraft({ ...conductDraft, description: event.target.value })} minLength={5} maxLength={3000} rows={3} required /></label>
        <label>Action taken / recognition (optional)<textarea value={conductDraft.actionTaken} onChange={(event) => setConductDraft({ ...conductDraft, actionTaken: event.target.value })} maxLength={2000} rows={2} /></label>
        <label>Parent / guardian summary<textarea value={conductDraft.guardianSummary} onChange={(event) => setConductDraft({ ...conductDraft, guardianSummary: event.target.value })} minLength={3} maxLength={2000} rows={3} required /></label>
        <label>Restricted staff note (optional)<textarea value={conductDraft.internalNotes} onChange={(event) => setConductDraft({ ...conductDraft, internalNotes: event.target.value })} maxLength={3000} rows={3} /></label>
        <button type="submit" disabled={saving || !students.length}>{saving ? 'Saving...' : 'Save welfare record'}</button>
      </form>}
      <div className="welfare-record-toolbar"><label>Record type<select value={conductFilter} onChange={(event) => setConductFilter(event.target.value as typeof conductFilter)}><option value="all">All records</option><option value="discipline">Discipline</option><option value="commendation">Commendations</option></select></label></div>
      <div className="welfare-record-list">{filteredConduct.map((record) => <article className={`welfare-record-card welfare-${record.recordType}`} key={record._id}>
        <header><div><small>{record.recordType === 'commendation' ? 'COMMENDATION' : 'DISCIPLINE'} · {record.category} · {record.studentId.classId?.name ?? 'Class not set'}</small><h3>{studentName(record.studentId)} · {record.studentId.admissionNumber}</h3>{canReadStudentProfiles && <Link to={`/admin/student-profiles?studentId=${encodeURIComponent(record.studentId._id)}`}>Open student profile</Link>}</div><time>{new Date(record.occurredAt).toLocaleString()}</time></header>
        <p>{record.description}</p>
        {record.actionTaken && <p><strong>Action / recognition:</strong> {record.actionTaken}</p>}
        <p><strong>Guardian summary:</strong> {record.guardianSummary}</p>
        {record.internalNotes && <p className="welfare-private-note"><strong>Restricted staff note:</strong> {record.internalNotes}</p>}
        {record.recordedBy && <small>Recorded by {record.recordedBy.firstName} {record.recordedBy.lastName}</small>}
      </article>)}{!filteredConduct.length && <p className="welfare-empty">No welfare records match this filter.</p>}</div>
    </>}
  </section>;
}
