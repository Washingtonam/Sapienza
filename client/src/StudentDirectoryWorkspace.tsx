import { useEffect, useMemo, useState } from 'react';
import {
  financeInvoices,
  managedUsers,
  recordsAttendance,
  recordsGrades,
  schoolClasses,
  schoolReportCards,
  studentDirectory,
  staffContactDirectory,
  updateStudentByLoginCode,
  type FinanceInvoice,
  type GradeRecord,
  type ManagedReportCard,
  type SchoolClass,
  type StudentDirectoryRecord,
  type SessionUser,
  type StaffContactRecord
} from './api';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import './student-directory.css';

type Props = { user: SessionUser };
type StudentDraft = { firstName: string; middleName: string; lastName: string; admissionDate: string; dateOfBirth: string; gender: string; address: string };
type AttendanceSummary = { total: number; present: number; absent: number; late: number; excused: number };

function draftFromStudent(student: StudentDirectoryRecord): StudentDraft {
  return {
    firstName: student.userId.firstName,
    middleName: student.userId.middleName ?? '',
    lastName: student.userId.lastName,
    admissionDate: student.admissionDate?.slice(0, 10) ?? '',
    dateOfBirth: student.dateOfBirth?.slice(0, 10) ?? '',
    gender: student.gender ?? '',
    address: student.address ?? ''
  };
}

function fullName(student: StudentDirectoryRecord) {
  return [student.userId.firstName, student.userId.middleName, student.userId.lastName].filter(Boolean).join(' ');
}

function dateLabel(value?: string) {
  return value ? new Date(value).toLocaleDateString() : 'Not recorded';
}

function money(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

function StaffContact({ member, reason }: { member: StaffContactRecord; reason: string }) {
  const name = `${member.userId.firstName} ${member.userId.lastName}`;
  const email = emailUrl(member.userId.email);
  const call = phoneCallUrl(member.phoneNumber);
  const whatsapp = buildWhatsAppUrl(member.whatsappNumber, reason);
  return <article className="student-directory-contact">
    <div><strong>{name}</strong><span>{member.jobTitle}{member.department ? ` · ${member.department}` : ''}</span><small>{member.userId.email}</small></div>
    <nav aria-label={`Contact ${name}`}>
      {email && <a href={`${email}?subject=${encodeURIComponent('Student record follow-up')}&body=${encodeURIComponent(reason)}`}>Email</a>}
      {call && <a href={call}>Call</a>}
      {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}
    </nav>
  </article>;
}

export function StudentDirectoryWorkspace({ user }: Props) {
  const permissions = user.roles?.flatMap((role) => role.permissions) ?? [];
  const canEdit = permissions.includes('academics:enroll');
  const canSeeAttendance = permissions.includes('records:read');
  const canSeeFinance = permissions.includes('finance:read');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentDirectoryRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [query, setQuery] = useState('');
  const [reportCards, setReportCards] = useState<ManagedReportCard[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [attendance, setAttendance] = useState<AttendanceSummary>({ total: 0, present: 0, absent: 0, late: 0, excused: 0 });
  const [examGrades, setExamGrades] = useState<GradeRecord[]>([]);
  const [staffContacts, setStaffContacts] = useState<StaffContactRecord[]>([]);
  const [staffRoles, setStaffRoles] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<StudentDraft | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const requests: [
      Promise<{ classes: SchoolClass[] }>,
      Promise<{ students: StudentDirectoryRecord[] }>,
      Promise<{ reportCards: ManagedReportCard[] }> | Promise<{ reportCards: ManagedReportCard[] }>,
      Promise<{ invoices: FinanceInvoice[] }> | Promise<{ invoices: FinanceInvoice[] }>,
      Promise<{ staff: StaffContactRecord[] }> | Promise<{ staff: StaffContactRecord[] }>,
      Promise<{ users: Awaited<ReturnType<typeof managedUsers>>['users'] }> | Promise<{ users: Awaited<ReturnType<typeof managedUsers>>['users'] }>
    ] = [
      schoolClasses(),
      studentDirectory(),
      permissions.includes('records:manage') ? schoolReportCards() : Promise.resolve({ reportCards: [] }),
      canSeeFinance ? financeInvoices() : Promise.resolve({ invoices: [] }),
      permissions.includes('users:read') ? staffContactDirectory() : Promise.resolve({ staff: [] }),
      permissions.includes('users:read') ? managedUsers() : Promise.resolve({ users: [] })
    ];
    Promise.all(requests).then(([classData, studentData, reportData, invoiceData, staffData, userData]) => {
      if (!active) return;
      setClasses(classData.classes);
      setStudents(studentData.students);
      setReportCards(reportData.reportCards);
      setInvoices(invoiceData.invoices);
      setStaffContacts(staffData.staff);
      setStaffRoles(Object.fromEntries(userData.users.map((account) => [account._id, account.roleIds.map((role) => role.name)])));
      const activeClass = classData.classes[0];
      setSelectedClassId((current) => current || activeClass?._id || '');
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load the student directory');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const currentClass = classes.find((item) => item._id === selectedClassId);
  const visibleStudents = useMemo(() => students
    .filter((student) => student.classId?._id === selectedClassId)
    .filter((student) => `${fullName(student)} ${student.admissionNumber}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((left, right) => left.userId.lastName.localeCompare(right.userId.lastName) || left.userId.firstName.localeCompare(right.userId.firstName)),
  [students, selectedClassId, query]);
  const selectedStudent = students.find((student) => student._id === selectedStudentId);

  useEffect(() => {
    if (!selectedStudent) { setDraft(null); return; }
    setDraft(draftFromStudent(selectedStudent));
    let active = true;
    setProfileLoading(true);
    const studentAttendance = canSeeAttendance ? recordsAttendance({ studentId: selectedStudent._id }) : Promise.resolve({ attendance: [] });
    const studentGrades = canSeeAttendance ? recordsGrades(selectedStudent._id) : Promise.resolve({ grades: [] });
    Promise.all([studentAttendance, studentGrades]).then(([attendanceData, gradeData]) => {
      if (!active) return;
      const summary = attendanceData.attendance.reduce((result, record) => {
        result.total++;
        result[record.status]++;
        return result;
      }, { total: 0, present: 0, absent: 0, late: 0, excused: 0 });
      setAttendance(summary);
      setExamGrades(gradeData.grades.filter((grade) => typeof grade.assessmentId !== 'string' && grade.assessmentId.type === 'exam' && grade.assessmentId.published));
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load attendance summary');
    }).finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [selectedStudentId, students, canSeeAttendance]);

  const studentReports = reportCards
    .filter((card) => card.studentId._id === selectedStudentId && card.publishedAt)
    .sort((left, right) => new Date(right.publishedAt ?? 0).getTime() - new Date(left.publishedAt ?? 0).getTime());
  const latestReport = studentReports[0];
  const latestExamGrade = [...examGrades]
    .filter((grade) => typeof grade.assessmentId !== 'string')
    .sort((left, right) => new Date(typeof right.assessmentId !== 'string' ? right.assessmentId.createdAt ?? right.createdAt ?? 0 : 0).getTime() - new Date(typeof left.assessmentId !== 'string' ? left.assessmentId.createdAt ?? left.createdAt ?? 0 : 0).getTime())[0];
  const studentInvoices = invoices.filter((invoice) => invoice.studentId._id === selectedStudentId)
    .sort((left, right) => new Date(right.dueDate).getTime() - new Date(left.dueDate).getTime());
  const activeFeesDue = studentInvoices.reduce((total, invoice) => total + invoice.balance, 0);
  const classTeacherId = typeof currentClass?.classTeacherId === 'object' && currentClass.classTeacherId ? currentClass.classTeacherId._id : '';
  const classTeacher = staffContacts.find((member) => member._id === classTeacherId);
  const teachers = staffContacts.filter((member) => staffRoles[member.userId._id]?.includes('teacher'));
  const bursars = staffContacts.filter((member) => staffRoles[member.userId._id]?.includes('bursar'));
  const administrators = staffContacts.filter((member) => staffRoles[member.userId._id]?.some((role) => role === 'admin' || role === 'super_admin'));
  const contactReason = selectedStudent
    ? `Hello, I am following up about ${fullName(selectedStudent)} (${selectedStudent.admissionNumber}) in ${selectedStudent.classId?.name ?? 'their class'}. Please review the student record.`
    : 'Hello, I would like to follow up about a student record.';

  async function saveStudent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedStudent?.userId.loginCode || !draft) {
      setError('This student account does not have a login code, so profile editing is unavailable.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateStudentByLoginCode(selectedStudent.userId.loginCode, {
        firstName: draft.firstName.trim(),
        ...(draft.middleName.trim() ? { middleName: draft.middleName.trim() } : { middleName: '' }),
        lastName: draft.lastName.trim(),
        ...(draft.admissionDate ? { admissionDate: draft.admissionDate } : {}),
        dateOfBirth: draft.dateOfBirth || null,
        gender: draft.gender ? draft.gender as 'female' | 'male' | 'other' | 'undisclosed' : null,
        address: draft.address.trim()
      });
      const { students: refreshed } = await studentDirectory();
      setStudents(refreshed);
      setNotice('Student profile updated. The change is recorded in the audit trail.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update student details');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="student-directory"><p className="muted" aria-live="polite">Loading classes and student records...</p></section>;

  return <section className="student-directory">
    <header className="student-directory-heading"><div><small>SCHOOL PEOPLE</small><h2>Class &amp; student profiles</h2><p>Select a class to browse its roster, then open a student profile for academic, attendance, and fee information.</p></div></header>
    {(error || notice) && <p className={error ? 'student-directory-error' : 'student-directory-notice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
    <div className="student-directory-layout">
      <section className="student-directory-roster" aria-label="Class roster">
        <label className="student-directory-class">Class profile<select value={selectedClassId} onChange={(event) => { setSelectedClassId(event.target.value); setSelectedStudentId(''); }}>
          <option value="">Select a class</option>{classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · {schoolClass.level}</option>)}
        </select></label>
        <label className="student-directory-search">Find a student<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or admission number" /></label>
        {currentClass && <div className="student-directory-roster-title"><strong>{currentClass.name}</strong><span>{visibleStudents.length} students</span></div>}
        <div className="student-directory-students">{visibleStudents.map((student) => <button type="button" className={selectedStudentId === student._id ? 'is-selected' : ''} key={student._id} onClick={() => { setSelectedStudentId(student._id); setError(''); setNotice(''); }}>
          <span className="student-directory-avatar" aria-hidden="true">{student.userId.firstName.slice(0, 1)}{student.userId.lastName.slice(0, 1)}</span>
          <span><strong>{fullName(student)}</strong><small>{student.admissionNumber}</small></span><span aria-hidden="true">›</span>
        </button>)}</div>
        {currentClass && !visibleStudents.length && <p className="muted">No students match this class and search.</p>}
        {!classes.length && <p className="muted">No classes are available in your access scope.</p>}
      </section>
      {!selectedStudent ? <section className="student-directory-empty"><span aria-hidden="true">◉</span><h3>Choose a student</h3><p>Select a name in the class roster to see their profile and school information.</p></section> : <section className="student-profile">
        <header className="student-profile-heading"><div><small>{selectedStudent.admissionNumber} · {selectedStudent.classId?.name ?? 'No assigned class'}</small><h3>{fullName(selectedStudent)}</h3><p>{selectedStudent.userId.email ?? 'Student account email unavailable'}{selectedStudent.userId.loginCode ? ` · Login ${selectedStudent.userId.loginCode}` : ''}</p></div><span className={`student-profile-status status-${selectedStudent.enrollmentStatus ?? 'active'}`}>{selectedStudent.enrollmentStatus ?? 'active'}</span></header>
        <section className="student-profile-section"><header><div><small>STUDENT RECORD</small><h4>Personal details</h4></div></header>
          {draft && <form className="student-profile-form" onSubmit={(event) => void saveStudent(event)}>
            <label>First name<input value={draft.firstName} onChange={(event) => setDraft({ ...draft, firstName: event.target.value })} disabled={!canEdit} required /></label>
            <label>Middle name<input value={draft.middleName} onChange={(event) => setDraft({ ...draft, middleName: event.target.value })} disabled={!canEdit} /></label>
            <label>Last name<input value={draft.lastName} onChange={(event) => setDraft({ ...draft, lastName: event.target.value })} disabled={!canEdit} required /></label>
            <label>Admission date<input type="date" value={draft.admissionDate} onChange={(event) => setDraft({ ...draft, admissionDate: event.target.value })} disabled={!canEdit} /></label>
            <label>Date of birth<input type="date" value={draft.dateOfBirth} onChange={(event) => setDraft({ ...draft, dateOfBirth: event.target.value })} disabled={!canEdit} /></label>
            <label>Gender<select value={draft.gender} onChange={(event) => setDraft({ ...draft, gender: event.target.value })} disabled={!canEdit}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="undisclosed">Undisclosed</option></select></label>
            <label className="student-profile-wide">Home address<input value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} disabled={!canEdit} /></label>
            {canEdit && <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save student details'}</button>}
          </form>}
          {!canEdit && <p className="student-directory-hint">Read-only profile. Student detail changes require enrollment management access.</p>}
          <p className="student-directory-hint">Admitted {dateLabel(selectedStudent.admissionDate)}{selectedStudent.dateOfBirth ? ` · Date of birth ${dateLabel(selectedStudent.dateOfBirth)}` : ''}</p>
        </section>
        <section className="student-profile-section"><header><div><small>ACADEMIC PROGRESS</small><h4>Latest published result</h4></div></header>
          {latestReport ? <div className="student-profile-academic"><div className="student-profile-average"><strong>{latestReport.average.toFixed(1)}%</strong><span>{latestReport.schoolYearId.name} · {latestReport.term}</span></div>
            {latestReport.subjects.map((subject) => <div className="student-profile-subject" key={subject.subjectName}><span>{subject.subjectName}</span><span>{subject.average.toFixed(1)}% · {subject.grade}</span></div>)}
            {(latestReport.teacherComment || latestReport.principalComment) && <p>{[latestReport.teacherComment, latestReport.principalComment].filter(Boolean).join(' · ')}</p>}
          </div> : <p className="muted">No published report card is available{!permissions.includes('records:manage') ? ' in your access scope' : ''}.</p>}
          {latestExamGrade && typeof latestExamGrade.assessmentId !== 'string' && <div className="student-profile-last-exam"><strong>Latest exam: {latestExamGrade.assessmentId.title}</strong><span>{latestExamGrade.grade ? `Grade ${latestExamGrade.grade} · ` : ''}{latestExamGrade.score}/{latestExamGrade.assessmentId.maxScore}{latestExamGrade.assessmentId.term ? ` · ${latestExamGrade.assessmentId.term}` : ''}</span>{latestExamGrade.remarks && <small>{latestExamGrade.remarks}</small>}</div>}
          {canSeeAttendance && <div className="student-profile-attendance"><strong>Attendance summary</strong>{profileLoading ? <span>Loading...</span> : <span>{attendance.present} present · {attendance.absent} absent · {attendance.late} late · {attendance.excused} excused ({attendance.total} records)</span>}</div>}
        </section>
        {canSeeFinance && <section className="student-profile-section"><header><div><small>FINANCE</small><h4>School fee status</h4></div><strong>{money(activeFeesDue)} outstanding</strong></header>
          {studentInvoices.length ? <div className="student-profile-invoices">{studentInvoices.map((invoice) => <article key={invoice._id}><div><strong>{invoice.feeStructureId.name}</strong><small>Due {dateLabel(invoice.dueDate)}</small></div><span className={`student-invoice-status status-${invoice.status}`}>{invoice.status}</span><span>{money(invoice.amountPaid)} paid</span><strong>{money(invoice.balance)} due</strong></article>)}</div> : <p className="muted">No fee invoices found for this student.</p>}
        </section>}
        <section className="student-profile-section student-profile-contacts"><header><div><small>CONTACT THE SCHOOL TEAM</small><h4>People who can help</h4></div></header>
          {classTeacher && <><h5>Class teacher</h5><StaffContact member={classTeacher} reason={contactReason} /></>}
          {teachers.filter((member) => member._id !== classTeacherId).length > 0 && <details className="student-directory-team-list"><summary>Other teachers</summary>{teachers.filter((member) => member._id !== classTeacherId).map((member) => <StaffContact key={member._id} member={member} reason={contactReason} />)}</details>}
          {bursars.length > 0 && <><h5>Bursar · fees and payments</h5>{bursars.map((member) => <StaffContact key={member._id} member={member} reason={`Hello, please review the fee/payment status for ${fullName(selectedStudent)} (${selectedStudent.admissionNumber}), class ${selectedStudent.classId?.name ?? 'unassigned'}.`} />)}</>}
          {administrators.length > 0 && <><h5>School administration</h5>{administrators.map((member) => <StaffContact key={member._id} member={member} reason={contactReason} />)}</>}
          {!staffContacts.length && <p className="muted">The staff contact directory is not available for your role.</p>}
        </section>
      </section>}
    </div>
  </section>;
}
