import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { classProfileBackHref } from './attendance-navigation';
import {
  assignClassTeacher,
  financeInvoices,
  recordsAttendance,
  schoolClasses,
  schoolTeachers,
  studentDirectory,
  type AttendanceRecord,
  type FinanceInvoice,
  type SchoolClass,
  type StudentDirectoryRecord,
  type TeacherStaff,
  type SessionUser
} from './api';
import './class-profile-workspace.css';

type Props = { user: SessionUser };

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function validDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function personName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`;
}

function teacherName(schoolClass?: SchoolClass) {
  const teacher = schoolClass?.classTeacherId;
  return teacher && typeof teacher !== 'string' && teacher.userId
    ? personName(teacher.userId)
    : 'No class teacher assigned';
}

function money(amount: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);
}

function studentProfileHref(studentId: string) {
  return `/admin/student-profiles?studentId=${encodeURIComponent(studentId)}`;
}

export function ClassProfileWorkspace({ user }: Props) {
  const { classId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [schoolClass, setSchoolClass] = useState<SchoolClass>();
  const [students, setStudents] = useState<StudentDirectoryRecord[]>([]);
  const [teachers, setTeachers] = useState<TeacherStaff[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [date, setDate] = useState(() => validDate(searchParams.get('date')) ? searchParams.get('date')! : localDate());
  const [teacherId, setTeacherId] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const permissions = user.roles?.flatMap((role) => role.permissions) ?? [];
  const canManageClass = !user.officeMode && permissions.includes('academics:manage');
  const canReadFinance = permissions.includes('finance:read');
  const canReadAttendance = permissions.includes('records:read');
  const canManageStudentFees = !user.officeMode && user.roles?.some((role) => role.name === 'super_admin') === true;
  const backHref = classProfileBackHref(searchParams.get('from'), classId, date);

  useEffect(() => {
    const queryDate = searchParams.get('date');
    if (validDate(queryDate)) setDate(queryDate);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const loadClassRoster = async () => {
      const roster: StudentDirectoryRecord[] = [];
      let page = 1;
      let pages = 1;
      do {
        const result = await studentDirectory({ classId, page, limit: 100 });
        roster.push(...result.students);
        pages = result.pagination.pages;
        page++;
      } while (page <= pages);
      return roster;
    };
    const requests = [
      schoolClasses(),
      loadClassRoster(),
      canReadFinance ? financeInvoices({ classId }) : Promise.resolve({ invoices: [] as FinanceInvoice[] }),
      canManageClass ? schoolTeachers() : Promise.resolve({ teachers: [] as TeacherStaff[] })
    ] as const;
    Promise.all(requests).then(([classData, studentData, invoiceData, teacherData]) => {
      if (!active) return;
      const selectedClass = classData.classes.find((item) => item._id === classId);
      setSchoolClass(selectedClass);
      setStudents(studentData);
      setInvoices(invoiceData.invoices);
      setTeachers(teacherData.teachers);
      const assignedTeacher = selectedClass?.classTeacherId;
      setTeacherId(assignedTeacher && typeof assignedTeacher === 'object' ? assignedTeacher._id : assignedTeacher ?? '');
      if (!selectedClass) setError('This class could not be found.');
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load this class profile');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [classId, canManageClass, canReadFinance]);

  useEffect(() => {
    if (!canReadAttendance) {
      setAttendance([]);
      return;
    }
    let active = true;
    recordsAttendance({ classId, date, rollCall: true }).then(({ attendance: records }) => {
      if (active) setAttendance(records);
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load class attendance');
    });
    return () => { active = false; };
  }, [classId, date, canReadAttendance]);

  useEffect(() => {
    setSearchParams((current) => {
      if (current.get('date') === date) return current;
      const next = new URLSearchParams(current);
      next.set('date', date);
      return next;
    }, { replace: true });
  }, [date, setSearchParams]);

  const visibleStudents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return [...students]
      .filter((student) => `${student.userId.firstName} ${student.userId.lastName} ${student.admissionNumber}`.toLowerCase().includes(normalizedQuery))
      .sort((left, right) => left.userId.lastName.localeCompare(right.userId.lastName) || left.userId.firstName.localeCompare(right.userId.firstName));
  }, [students, query]);
  const studentIds = new Set(students.map((student) => student._id));
  const classInvoices = invoices.filter((invoice) => studentIds.has(invoice.studentId._id));
  const classBalance = classInvoices.reduce((total, invoice) => total + invoice.balance, 0);
  const attendanceTotals = attendance.reduce((totals, record) => {
    totals[record.status] += 1;
    return totals;
  }, { present: 0, absent: 0, late: 0, excused: 0 });

  async function saveTeacher(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!schoolClass) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await assignClassTeacher(schoolClass._id, teacherId || null);
      const selectedTeacher = teachers.find((teacher) => teacher._id === teacherId);
      setSchoolClass({
        ...schoolClass,
        classTeacherId: selectedTeacher ? { _id: selectedTeacher._id, userId: selectedTeacher.userId } : null
      });
      setNotice('Class teacher updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update the class teacher');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="class-profile-workspace"><p className="muted" role="status">Loading class profile...</p></section>;

  return <section className="class-profile-workspace">
    <Link className="class-profile-back-link" to={backHref}>{searchParams.get('from') === 'attendance' ? '← Attendance pulse' : '← Classes &amp; student profiles'}</Link>
    {error && <p className="class-profile-message class-profile-error" role="alert">{error}</p>}
    {notice && <p className="class-profile-message class-profile-notice" role="status">{notice}</p>}
    {!schoolClass ? <div className="class-profile-not-found"><h2>Class not found</h2><p>It may have been removed or is no longer available in your access scope.</p></div> : <>
      <header className="class-profile-page-heading">
        <div><small>CLASS PROFILE</small><h2>{schoolClass.name}</h2><p>{schoolClass.level}</p></div>
        <Link to={`/admin/attendance?classId=${encodeURIComponent(schoolClass._id)}&date=${encodeURIComponent(date)}`}>Attendance pulse →</Link>
      </header>
      <div className="class-profile-page-stats">
        <article><span>Students</span><strong>{students.length}</strong></article>
        {canReadAttendance && <article><span>Attendance · {date}</span><strong>{attendanceTotals.present}/{students.length}</strong><small>{attendanceTotals.absent} absent · {attendanceTotals.late} late · {attendanceTotals.excused} excused</small></article>}
        {canReadFinance && <article><span>Outstanding fees</span><strong>{money(classBalance)}</strong><small>{classInvoices.filter((invoice) => invoice.balance > 0).length} invoices with a balance</small></article>}
      </div>
      {canReadAttendance && <label className="class-profile-date">Attendance date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>}
      <section className="class-profile-page-teacher">
        <div><small>CLASS TEACHER</small><strong>{teacherName(schoolClass)}</strong></div>
        {canManageClass ? <form onSubmit={(event) => void saveTeacher(event)}>
          <label htmlFor="class-teacher">Change teacher</label>
          <select id="class-teacher" value={teacherId} onChange={(event) => setTeacherId(event.target.value)} disabled={saving}>
            <option value="">Unassigned</option>
            {teachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{personName(teacher.userId)}</option>)}
          </select>
          <button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save teacher'}</button>
        </form> : <p className="muted">Teacher changes require academic management access.</p>}
      </section>
      <section className="class-profile-page-roster">
        <header><div><small>CLASS ROSTER</small><h3>Students</h3></div><label>Search students<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or admission number" /></label></header>
        {visibleStudents.length ? <div className="class-profile-page-table-wrap"><table>
          <thead><tr><th>Student</th><th>Enrollment</th>{canReadAttendance && <th>Attendance · {date}</th>}{canReadFinance && <th>Fees due</th>}<th></th></tr></thead>
          <tbody>{visibleStudents.map((student) => {
            const studentInvoices = classInvoices.filter((invoice) => invoice.studentId._id === student._id);
            const balance = studentInvoices.reduce((total, invoice) => total + invoice.balance, 0);
            const studentAttendance = attendance.find((record) => (typeof record.studentId === 'string' ? record.studentId : record.studentId._id) === student._id);
            return <tr key={student._id}>
              <td><Link to={studentProfileHref(student._id)}><strong>{personName(student.userId)}</strong><small>{student.admissionNumber}</small></Link></td>
              <td>{student.enrollmentStatus ?? 'active'}</td>
              {canReadAttendance && <td>{studentAttendance?.status ?? 'Not recorded'}</td>}
              {canReadFinance && <td>{money(balance)}</td>}
              <td><Link className="class-profile-student-action" to={studentProfileHref(student._id)}>{canManageStudentFees ? 'Fees & payments' : canReadFinance ? 'View student & fees' : 'View student'} →</Link></td>
            </tr>;
          })}</tbody>
        </table></div> : <p className="muted">{query ? 'No students match this search.' : 'No students are assigned to this class.'}</p>}
      </section>
    </>}
  </section>;
}
