import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  financeInvoices,
  managedUsers,
  recordProfileFeePayment,
  recordsAttendance,
  recordsGrades,
  schoolClasses,
  schoolReportCards,
  schoolYears,
  studentDirectory,
  staffContactDirectory,
  updateStudentByLoginCode,
  type FinanceInvoice,
  type GradeRecord,
  type ManagedReportCard,
  type AttendanceRecord,
  type SchoolClass,
  type SchoolYear,
  type StudentDirectoryRecord,
  type SessionUser,
  type StaffContactRecord
} from './api';
import { buildWhatsAppUrl, emailUrl, phoneCallUrl } from './contact-links';
import { notifyFinanceDataChanged, subscribeToFinanceDataChanges } from './finance-sync';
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

function todayInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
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
  const [searchParams] = useSearchParams();
  const profileStudentId = searchParams.get('studentId') ?? '';
  const permissions = user.roles?.flatMap((role) => role.permissions) ?? [];
  const canEdit = !user.officeMode && permissions.includes('academics:enroll');
  const canSeeAttendance = permissions.includes('records:read');
  const canSeeFinance = permissions.includes('finance:read');
  const canRecordProfilePayment = !user.officeMode && user.roles?.some((role) => role.name === 'super_admin') === true;
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentDirectoryRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(profileStudentId);
  const [classDialogOpen, setClassDialogOpen] = useState(false);
  const [teacherDialogOpen, setTeacherDialogOpen] = useState(false);
  const [hoverStudentId, setHoverStudentId] = useState('');
  const [query, setQuery] = useState('');
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [reportCards, setReportCards] = useState<ManagedReportCard[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [attendance, setAttendance] = useState<AttendanceSummary>({ total: 0, present: 0, absent: 0, late: 0, excused: 0 });
  const [classAttendance, setClassAttendance] = useState<AttendanceSummary>({ total: 0, present: 0, absent: 0, late: 0, excused: 0 });
  const [classAttendanceByStudent, setClassAttendanceByStudent] = useState<Record<string, AttendanceSummary>>({});
  const [classAttendanceLoading, setClassAttendanceLoading] = useState(false);
  const [examGrades, setExamGrades] = useState<GradeRecord[]>([]);
  const [staffContacts, setStaffContacts] = useState<StaffContactRecord[]>([]);
  const [staffRoles, setStaffRoles] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<FinanceInvoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentProvider, setPaymentProvider] = useState<'cash' | 'bank_transfer' | 'other'>('cash');
  const [paymentDate, setPaymentDate] = useState(todayInput);
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentSaving, setPaymentSaving] = useState(false);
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
      Promise<{ users: Awaited<ReturnType<typeof managedUsers>>['users'] }> | Promise<{ users: Awaited<ReturnType<typeof managedUsers>>['users'] }>,
      Promise<{ schoolYears: SchoolYear[] }>
    ] = [
      schoolClasses(),
      studentDirectory(),
      permissions.includes('records:manage') ? schoolReportCards() : Promise.resolve({ reportCards: [] }),
      canSeeFinance ? financeInvoices() : Promise.resolve({ invoices: [] }),
      permissions.includes('users:read') ? staffContactDirectory() : Promise.resolve({ staff: [] }),
      permissions.includes('users:read') ? managedUsers() : Promise.resolve({ users: [] }),
      permissions.includes('academics:read') ? schoolYears() : Promise.resolve({ schoolYears: [] })
    ];
    Promise.all(requests).then(([classData, studentData, reportData, invoiceData, staffData, userData, yearData]) => {
      if (!active) return;
      setClasses(classData.classes);
      setStudents(studentData.students);
      setReportCards(reportData.reportCards);
      setInvoices(invoiceData.invoices);
      setStaffContacts(staffData.staff);
      setYears(yearData.schoolYears);
      setStaffRoles(Object.fromEntries(userData.users.map((account) => [account._id, account.roleIds.map((role) => role.name)])));
      const activeClass = classData.classes[0];
      const requestedStudent = studentData.students.find((student) => student._id === profileStudentId);
      setSelectedClassId((current) => current || requestedStudent?.classId?._id || activeClass?._id || '');
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load the student directory');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!canSeeFinance) return;
    let active = true;
    const refreshInvoices = async () => {
      try {
        const { invoices: nextInvoices } = await financeInvoices();
        if (active) setInvoices(nextInvoices);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to refresh fee balances');
      }
    };
    const unsubscribe = subscribeToFinanceDataChanges(() => { void refreshInvoices(); });
    const timer = window.setInterval(() => { void refreshInvoices(); }, 30000);
    return () => { active = false; unsubscribe(); window.clearInterval(timer); };
  }, [canSeeFinance]);

  useEffect(() => {
    if (!profileStudentId) { setSelectedStudentId(''); return; }
    if (!students.length) return;
    const requestedStudent = students.find((student) => student._id === profileStudentId);
    if (!requestedStudent) { setSelectedStudentId(''); return; }
    setSelectedStudentId(requestedStudent._id);
    if (requestedStudent.classId?._id) setSelectedClassId(requestedStudent.classId._id);
  }, [profileStudentId, students]);

  useEffect(() => {
    if (!paymentInvoice) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !paymentSaving) setPaymentInvoice(null);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [paymentInvoice, paymentSaving]);

  const currentClass = classes.find((item) => item._id === selectedClassId);
  const classStudents = students.filter((student) => student.classId?._id === selectedClassId);
  const visibleStudents = useMemo(() => students
    .filter((student) => student.classId?._id === selectedClassId)
    .filter((student) => `${fullName(student)} ${student.admissionNumber}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((left, right) => left.userId.lastName.localeCompare(right.userId.lastName) || left.userId.firstName.localeCompare(right.userId.firstName)),
  [students, selectedClassId, query]);
  const selectedStudent = students.find((student) => student._id === selectedStudentId);
  const hoverStudent = classStudents.find((student) => student._id === hoverStudentId) ?? classStudents[0];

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
  const classStudentIds = new Set(classStudents.map((student) => student._id));
  const sortedClassReports = [...reportCards]
    .filter((card) => classStudentIds.has(card.studentId._id) && card.publishedAt)
    .sort((left, right) => new Date(right.publishedAt ?? 0).getTime() - new Date(left.publishedAt ?? 0).getTime());
  const latestClassReportsByStudent = new Map<string, ManagedReportCard>();
  sortedClassReports.forEach((card) => {
    if (!latestClassReportsByStudent.has(card.studentId._id)) latestClassReportsByStudent.set(card.studentId._id, card);
  });
  const latestClassReports = [...latestClassReportsByStudent.values()];
  const classAverage = latestClassReports.length ? latestClassReports.reduce((sum, card) => sum + card.average, 0) / latestClassReports.length : null;
  const classInvoices = invoices.filter((invoice) => classStudentIds.has(invoice.studentId._id));
  const classFeesDue = classInvoices.reduce((total, invoice) => total + invoice.balance, 0);
  const selectedSchoolYear = years.find((year) => year._id === currentClass?.schoolYearId);
  const classTeacherId = typeof currentClass?.classTeacherId === 'object' && currentClass.classTeacherId ? currentClass.classTeacherId._id : '';
  const classTeacher = staffContacts.find((member) => member._id === classTeacherId);
  const classTeacherProfile = typeof currentClass?.classTeacherId === 'object' && currentClass.classTeacherId ? currentClass.classTeacherId : null;
  const teacherClasses = classes.filter((schoolClass) => {
    const teacherId = typeof schoolClass.classTeacherId === 'object' && schoolClass.classTeacherId ? schoolClass.classTeacherId._id : schoolClass.classTeacherId;
    return Boolean(classTeacherId) && teacherId === classTeacherId;
  });
  const hoverStudentReports = reportCards
    .filter((card) => card.studentId._id === hoverStudent?._id && card.publishedAt)
    .sort((left, right) => new Date(right.publishedAt ?? 0).getTime() - new Date(left.publishedAt ?? 0).getTime());
  const hoverStudentInvoices = canSeeFinance ? invoices.filter((invoice) => invoice.studentId._id === hoverStudent?._id) : [];
  const hoverStudentFeesDue = hoverStudentInvoices.reduce((total, invoice) => total + invoice.balance, 0);
  const hoverStudentAttendance = hoverStudent ? classAttendanceByStudent[hoverStudent._id] : undefined;
  const sortedClassStudents = [...classStudents].sort((left, right) => left.userId.lastName.localeCompare(right.userId.lastName) || left.userId.firstName.localeCompare(right.userId.firstName));
  const teachers = staffContacts.filter((member) => staffRoles[member.userId._id]?.includes('teacher'));
  const bursars = staffContacts.filter((member) => staffRoles[member.userId._id]?.includes('bursar'));
  const administrators = staffContacts.filter((member) => staffRoles[member.userId._id]?.some((role) => role === 'admin' || role === 'super_admin'));
  const contactReason = selectedStudent
    ? `Hello, I am following up about ${fullName(selectedStudent)} (${selectedStudent.admissionNumber}) in ${selectedStudent.classId?.name ?? 'their class'}. Please review the student record.`
    : 'Hello, I would like to follow up about a student record.';
  const classTeacherName = classTeacher
    ? `${classTeacher.userId.firstName} ${classTeacher.userId.lastName}`
    : classTeacherProfile?.userId ? `${classTeacherProfile.userId.firstName} ${classTeacherProfile.userId.lastName}` : 'No class teacher assigned';
  const teacherEmail = classTeacher ? emailUrl(classTeacher.userId.email) : undefined;
  const teacherCall = classTeacher ? phoneCallUrl(classTeacher.phoneNumber) : undefined;
  const teacherWhatsApp = classTeacher ? buildWhatsAppUrl(classTeacher.whatsappNumber, `Hello ${classTeacher.userId.firstName}, I would like to follow up about ${currentClass?.name ?? 'your class'}.`) : undefined;
  const classDialogRef = useRef<HTMLElement>(null);
  const teacherDialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!classDialogOpen || !currentClass || !canSeeAttendance) return;
    let active = true;
    setClassAttendanceLoading(true);
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    recordsAttendance({ classId: currentClass._id, date: date.toISOString().slice(0, 10), rollCall: true })
      .then(({ attendance: records }) => {
        if (!active) return;
        const byStudent: Record<string, AttendanceSummary> = {};
        const summary = records.reduce((result, record) => {
          result.total++;
          result[record.status]++;
          const studentId = typeof record.studentId === 'string' ? record.studentId : record.studentId._id;
          const studentSummary = byStudent[studentId] ?? { total: 0, present: 0, absent: 0, late: 0, excused: 0 };
          studentSummary.total++;
          studentSummary[record.status]++;
          byStudent[studentId] = studentSummary;
          return result;
        }, { total: 0, present: 0, absent: 0, late: 0, excused: 0 });
        setClassAttendance(summary);
        setClassAttendanceByStudent(byStudent);
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load class attendance'); })
      .finally(() => { if (active) setClassAttendanceLoading(false); });
    return () => { active = false; };
  }, [classDialogOpen, currentClass, canSeeAttendance]);

  useEffect(() => {
    if (!classDialogOpen && !teacherDialogOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (teacherDialogOpen) setTeacherDialogOpen(false);
        else setClassDialogOpen(false);
      } else if (event.key === 'Tab') {
        const dialog = teacherDialogOpen ? teacherDialogRef.current : classDialogRef.current;
        if (!dialog) return;
        const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')];
        if (!focusable.length) {
          event.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [classDialogOpen, teacherDialogOpen]);

  useEffect(() => {
    if (!classDialogOpen && !teacherDialogOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = teacherDialogOpen ? teacherDialogRef.current : classDialogRef.current;
    dialog?.focus();
    return () => previousFocus?.focus();
  }, [classDialogOpen, teacherDialogOpen]);

  function openClassDialog() {
    if (!currentClass) return;
    setHoverStudentId(classStudents[0]?._id ?? '');
    setClassDialogOpen(true);
  }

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

  async function submitProfilePayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentInvoice) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentInvoice.balance) {
      setError('Enter a payment amount greater than zero and no more than the current balance.');
      return;
    }
    setPaymentSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await recordProfileFeePayment({
        invoiceId: paymentInvoice._id,
        amount,
        provider: paymentProvider,
        paidAt: paymentDate,
        ...(paymentReference.trim() ? { transactionReference: paymentReference.trim() } : {}),
        ...(paymentNotes.trim() ? { notes: paymentNotes.trim() } : {})
      });
      setInvoices((current) => current.map((invoice) => invoice._id === result.invoice._id ? { ...invoice, ...result.invoice } : invoice));
      setNotice(`Payment of ${money(result.payment.amount)} recorded for ${paymentInvoice.feeStructureId.name}. Reference: ${result.payment.transactionReference}.`);
      setPaymentInvoice(null);
      setPaymentAmount('');
      setPaymentReference('');
      setPaymentNotes('');
      setPaymentDate(todayInput());
      notifyFinanceDataChanged();
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Unable to record the fee payment');
    } finally {
      setPaymentSaving(false);
    }
  }

  if (loading) return <section className="student-directory"><p className="muted" aria-live="polite">Loading classes and student records...</p></section>;

  return <section className="student-directory">
    <header className="student-directory-heading"><div><small>SCHOOL PEOPLE</small><h2>Class &amp; student profiles</h2><p>Select a class to browse its roster, then open a student profile for academic, attendance, and fee information.</p></div></header>
    {(error || notice) && <p className={error ? 'student-directory-error' : 'student-directory-notice'} role={error ? 'alert' : 'status'}>{error || notice}</p>}
    <div className="student-directory-layout">
      <section className="student-directory-roster" aria-label="Class roster">
        <label className="student-directory-class">Class profile<select value={selectedClassId} onChange={(event) => { setSelectedClassId(event.target.value); setSelectedStudentId(''); setClassDialogOpen(false); setTeacherDialogOpen(false); }}>
          <option value="">Select a class</option>{classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · {schoolClass.level}</option>)}
        </select></label>
        <label className="student-directory-search">Find a student<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or admission number" /></label>
        {currentClass && <div className="student-directory-roster-title"><button type="button" onClick={openClassDialog} aria-haspopup="dialog">{currentClass.name}</button><span>{classStudents.length} students</span></div>}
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
        {canSeeFinance && <section className="student-profile-section"><header><div><small>FINANCE</small><h4>School fee status</h4></div><strong>{money(activeFeesDue)} outstanding</strong><Link to={`/admin/finance/invoices?studentId=${encodeURIComponent(selectedStudent._id)}`}>Open this student’s invoices</Link></header>
          {studentInvoices.length ? <div className="student-profile-invoices">{studentInvoices.map((invoice) => <article key={invoice._id}>
            <div><strong>{invoice.feeStructureId.name}</strong><small>Due {dateLabel(invoice.dueDate)}</small></div>
            <span className={`student-invoice-status status-${invoice.status}`}>{invoice.status}</span>
            <span>{money(invoice.amountPaid)} paid</span><strong>{money(invoice.balance)} due</strong>
            {canRecordProfilePayment && invoice.approvalStatus === 'approved' && invoice.balance > 0 && <button className="student-record-payment" type="button" onClick={() => {
              setPaymentInvoice(invoice);
              setPaymentAmount('');
              setPaymentProvider('cash');
              setPaymentDate(todayInput());
              setPaymentReference('');
              setPaymentNotes('');
              setError('');
              setNotice('');
            }}>Record payment</button>}
          </article>)}</div> : <p className="muted">No fee invoices found for this student.</p>}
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
    {paymentInvoice && <div className="student-payment-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !paymentSaving) setPaymentInvoice(null); }}>
      <section className="student-payment-modal" role="dialog" aria-modal="true" aria-labelledby="student-payment-title">
        <header><div><small>SUPER ADMIN · PAYMENT RECORDING</small><h2 id="student-payment-title">Record payment</h2><p>{selectedStudent ? fullName(selectedStudent) : 'Student profile'} · {paymentInvoice.feeStructureId.name}</p><p>This records money received against the invoice and reduces its outstanding balance; it does not edit the invoice amount or fee structure. The Finance workspace supports creating and reviewing records, but this UI does not provide an action to amend an existing invoice amount. <Link to={`/admin/finance/invoices?studentId=${encodeURIComponent(selectedStudent?._id ?? '')}`}>Open this student’s Finance records</Link>.</p></div><button type="button" className="student-payment-close" onClick={() => setPaymentInvoice(null)} disabled={paymentSaving} aria-label="Close payment form">×</button></header>
        <form onSubmit={(event) => void submitProfilePayment(event)}>
          <div className="student-payment-balance"><span>Outstanding balance</span><strong>{money(paymentInvoice.balance)}</strong></div>
          <div className="student-payment-fields">
            <label>Amount paid<input type="number" min="0.01" max={paymentInvoice.balance} step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} required /></label>
            <label>Payment method<select value={paymentProvider} onChange={(event) => setPaymentProvider(event.target.value as typeof paymentProvider)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label>
            <label>Payment date<input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
            <label>Receipt / reference <span className="optional-field">(optional)</span><input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={120} placeholder="Generated if left blank" /></label>
            <label className="student-payment-notes">Notes<textarea value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} maxLength={1000} rows={3} /></label>
          </div>
          {error && <p className="student-directory-error" role="alert">{error}</p>}
          <footer><button type="button" onClick={() => setPaymentInvoice(null)} disabled={paymentSaving}>Cancel</button><button className="student-payment-submit" type="submit" disabled={paymentSaving}>{paymentSaving ? 'Recording...' : 'Record payment'}</button></footer>
        </form>
      </section>
    </div>}
    {classDialogOpen && currentClass && <div className="class-profile-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setClassDialogOpen(false); }}>
      <section ref={classDialogRef} className="class-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="class-profile-title" tabIndex={-1}>
        <header className="class-profile-header"><div><small>CLASS PROFILE</small><h2 id="class-profile-title">{currentClass.name}</h2><p>{currentClass.level}{selectedSchoolYear ? ` · ${selectedSchoolYear.name}` : ''}</p></div><Link className="class-profile-open-page" to={`/admin/classes/${encodeURIComponent(currentClass._id)}`}>Open full profile →</Link><button type="button" className="class-profile-close" onClick={() => setClassDialogOpen(false)} aria-label="Close class profile">×</button></header>
        <div className="class-profile-stats">
          <article><span>Students</span><strong>{classStudents.length}</strong><small>{classStudents.filter((student) => student.enrollmentStatus === 'active' || !student.enrollmentStatus).length} active</small></article>
          {permissions.includes('records:manage') && <article><span>Latest class average</span><strong>{classAverage === null ? '—' : `${classAverage.toFixed(1)}%`}</strong><small>{latestClassReports.length} published student results</small></article>}
          {canSeeFinance && <article><span>Outstanding fees</span><strong>{money(classFeesDue)}</strong><small>{classInvoices.filter((invoice) => invoice.balance > 0).length} invoices with a balance</small></article>}
          {canSeeAttendance && <article><span>Today's attendance</span><strong>{classAttendanceLoading ? '…' : `${classAttendance.present}/${classAttendance.total}`}</strong><small>{classAttendanceLoading ? 'Loading attendance' : `${classAttendance.absent} absent · ${classAttendance.late} late · ${classAttendance.excused} excused`}</small></article>}
        </div>
        <section className="class-profile-teacher">
          <div><small>CLASS TEACHER</small><strong>{classTeacherName}</strong>
            <span>{classTeacher ? `${classTeacher.jobTitle}${classTeacher.department ? ` · ${classTeacher.department}` : ''}` : 'Teacher contact details may not be available in your access scope.'}</span>
          </div>
          {(classTeacher || classTeacherProfile) && <button type="button" onClick={() => setTeacherDialogOpen(true)} aria-haspopup="dialog">View teacher profile <span aria-hidden="true">→</span></button>}
        </section>
        <div className="class-profile-directory">
          <section className="class-profile-roster" aria-label="Students in class">
            <header><div><small>CLASS ROSTER</small><h3>Students</h3></div><span>{sortedClassStudents.length}</span></header>
            {sortedClassStudents.length ? sortedClassStudents.map((student) => <button type="button" key={student._id} className={hoverStudent?._id === student._id ? 'is-previewed' : ''} onMouseEnter={() => setHoverStudentId(student._id)} onFocus={() => setHoverStudentId(student._id)} onClick={() => { setSelectedStudentId(student._id); setClassDialogOpen(false); setError(''); setNotice(''); }}>
              <span className="student-directory-avatar" aria-hidden="true">{student.userId.firstName.slice(0, 1)}{student.userId.lastName.slice(0, 1)}</span><span><strong>{fullName(student)}</strong><small>{student.admissionNumber}</small></span><span aria-hidden="true">›</span>
            </button>) : <p className="muted">No students are assigned to this class.</p>}
          </section>
          <aside className="class-profile-student-preview" aria-live="polite">
            {hoverStudent ? <>
              <small>STUDENT PREVIEW</small><h3>{fullName(hoverStudent)}</h3><p>{hoverStudent.admissionNumber} · {hoverStudent.enrollmentStatus ?? 'active'}</p>
              <dl><div><dt>Latest published result</dt><dd>{hoverStudentReports[0] ? `${hoverStudentReports[0].average.toFixed(1)}% · ${hoverStudentReports[0].term}` : permissions.includes('records:manage') ? 'No published result' : 'Not available'}</dd></div>
                {canSeeAttendance && <div><dt>Today's attendance</dt><dd>{classAttendanceLoading ? 'Loading…' : hoverStudentAttendance ? `${hoverStudentAttendance.present} present · ${hoverStudentAttendance.absent} absent · ${hoverStudentAttendance.late} late` : 'Not recorded'}</dd></div>}
                {canSeeFinance && <div><dt>Outstanding fees</dt><dd>{money(hoverStudentFeesDue)} · {hoverStudentInvoices.length} invoice{hoverStudentInvoices.length === 1 ? '' : 's'}</dd></div>}
                <div><dt>School email</dt><dd>{hoverStudent.userId.email ?? 'Not recorded'}</dd></div>
              </dl>
              <p className="class-profile-preview-hint">Select the student to open their full profile.</p>
            </> : <p className="muted">Choose or focus a student to preview their profile.</p>}
          </aside>
        </div>
      </section>
    </div>}
    {teacherDialogOpen && currentClass && (classTeacher || classTeacherProfile) && <div className="class-profile-backdrop class-teacher-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setTeacherDialogOpen(false); }}>
      <section ref={teacherDialogRef} className="class-teacher-dialog" role="dialog" aria-modal="true" aria-labelledby="class-teacher-title" tabIndex={-1}>
        <header className="class-profile-header"><div><small>TEACHER PROFILE</small><h2 id="class-teacher-title">{classTeacherName}</h2><p>{classTeacher?.jobTitle ?? 'Class teacher'}{classTeacher?.department ? ` · ${classTeacher.department}` : ''}</p></div><button type="button" className="class-profile-close" onClick={() => setTeacherDialogOpen(false)} aria-label="Close teacher profile">×</button></header>
        <div className="class-teacher-details">
          {classTeacher && <><div><small>Email</small><strong>{classTeacher.userId.email || 'Not recorded'}</strong></div><div><small>Phone</small><strong>{classTeacher.phoneNumber || 'Not recorded'}</strong></div><div><small>Department</small><strong>{classTeacher.department || 'Not recorded'}</strong></div><div><small>Employee number</small><strong>{classTeacher.employeeNumber || 'Not recorded'}</strong></div></>}
          <div className="class-teacher-assignments"><small>Class assignments</small>{teacherClasses.length ? teacherClasses.map((schoolClass) => <span key={schoolClass._id}>{schoolClass.name} · {schoolClass.level}</span>) : <span>{currentClass.name} · {currentClass.level}</span>}</div>
        </div>
        {classTeacher && <nav className="class-teacher-contact" aria-label="Contact class teacher">
          {teacherEmail && <a href={`${teacherEmail}?subject=${encodeURIComponent('Class follow-up')}`}>Email teacher</a>}
          {teacherCall && <a href={teacherCall}>Call teacher</a>}
          {teacherWhatsApp && <a href={teacherWhatsApp} target="_blank" rel="noreferrer">WhatsApp teacher</a>}
        </nav>}
      </section>
    </div>}
  </section>;
}
