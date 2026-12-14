import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { attendanceCommand, classEnrollments, createRecordAssessment, createRecordAssignment, currentSchoolSettings, downloadOperationsReport, enrollmentClasses, operationsAttendanceReport, publicMedia, recordsAssessments, recordsAssignments, recordsAttendance, recordsGrades, saveAttendanceRollCall, saveRecordGrade, schoolSubjects, schoolYears, schoolTerms, submitRecordAssignment, type AssessmentRecord, type AttendanceCommand, type AttendanceReportRow, type AttendanceReportStatus, type AttendanceRecord, type EnrollmentClass, type SchoolSubject } from './api';
import './records-workspaces.css';

type Enrollment = Awaited<ReturnType<typeof classEnrollments>>['enrollments'][number];

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function validDate(value: string | null): value is string {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function studentName(enrollment: Enrollment) {
  const user = enrollment.studentId.userId;
  return `${user.firstName} ${user.lastName}`;
}

function messageText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function ClassPicker({ classes, value, onChange }: { classes: EnrollmentClass[]; value: string; onChange: (value: string) => void }) {
  return <label>Class<select required value={value} onChange={(event) => onChange(event.target.value)}><option value="">Select class</option>{classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · {schoolClass.schoolYearId.name}</option>)}</select></label>;
}

export function AttendanceWorkspace() {
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [classId, setClassId] = useState('');
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [statuses, setStatuses] = useState<Record<string, AttendanceRecord['status']>>({});
  const [date, setDate] = useState(localDate());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    enrollmentClasses().then(({ classes: nextClasses }) => {
      setClasses(nextClasses);
      setClassId(nextClasses[0]?._id ?? '');
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load classes'))).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const selectedClass = classes.find((item) => item._id === classId);
    if (!selectedClass) return;
    setLoading(true);
    Promise.all([
      classEnrollments(classId, selectedClass.schoolYearId._id),
      recordsAttendance({ classId, date, rollCall: true })
    ]).then(([roster, records]) => {
      setEnrollments(roster.enrollments);
      setAttendance(records.attendance);
      setStatuses(Object.fromEntries(roster.enrollments.map((item) => {
        const existing = records.attendance.find((record) => (typeof record.studentId === 'string' ? record.studentId : record.studentId._id) === item.studentId._id);
        return [item.studentId._id, existing?.status ?? 'present'];
      })));
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load attendance register'))).finally(() => setLoading(false));
  }, [classes, classId, date]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await saveAttendanceRollCall({
        classId,
        date,
        entries: enrollments.map((item) => ({ studentId: item.studentId._id, status: statuses[item.studentId._id] ?? 'present' }))
      });
      setMessage(`Roll call saved for ${result.saved} students.`);
      const selectedClass = classes.find((item) => item._id === classId);
      if (selectedClass) {
        const [roster, records] = await Promise.all([classEnrollments(classId, selectedClass.schoolYearId._id), recordsAttendance({ classId, date, rollCall: true })]);
        setEnrollments(roster.enrollments);
        setAttendance(records.attendance);
      }
    } catch (saveError) { setError(messageText(saveError, 'Unable to save attendance')); }
    finally { setSaving(false); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>CLASSROOM</small><h2>Attendance register</h2><p>Record or update attendance for your assigned class.</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}{message && <p className="records-message" role="status">{message}</p>}
    <div className="records-filters"><ClassPicker classes={classes} value={classId} onChange={setClassId} /><label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label></div>
    {loading ? <p aria-live="polite">Loading class register...</p> : !classes.length ? <p className="records-empty">No classes are assigned to your account.</p> : !enrollments.length ? <p className="records-empty">No students are enrolled in this class for the selected school year.</p> : <>
      <form className="records-form" onSubmit={submit}>
        <div className="records-table-wrap records-wide"><table className="records-table"><thead><tr><th>Student</th><th>Status</th><th>Today</th></tr></thead><tbody>{enrollments.map((item) => {
          const record = attendance.find((entry) => (typeof entry.studentId === 'string' ? entry.studentId : entry.studentId._id) === item.studentId._id);
          return <tr key={item.studentId._id}><td>{studentName(item)}<small>{item.studentId.admissionNumber}</small></td><td><select aria-label={`Attendance status for ${studentName(item)}`} value={statuses[item.studentId._id] ?? 'present'} onChange={(event) => setStatuses((current) => ({ ...current, [item.studentId._id]: event.target.value as AttendanceRecord['status'] }))}><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option><option value="excused">Excused</option></select></td><td>{record ? 'Saved' : 'Not submitted'}</td></tr>;
        })}</tbody></table></div>
        <button type="submit" disabled={saving || !enrollments.length}>{saving ? 'Saving roll call...' : 'Save class roll call'}</button>
      </form>
    </>}
  </section>;
}

export function AttendanceCommandWorkspace({ canReadAcademics = false }: { canReadAcademics?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [date, setDate] = useState(() => {
    const queryDate = searchParams.get('date');
    return validDate(queryDate) ? queryDate : localDate();
  });
  const [classId, setClassId] = useState(() => searchParams.get('classId') ?? '');
  const [data, setData] = useState<AttendanceCommand | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function updateQuery(key: string, value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    attendanceCommand(date).then((result) => { if (active) setData(result); })
      .catch((loadError) => { if (active) setError(messageText(loadError, 'Unable to load attendance command view')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date]);

  useEffect(() => {
    if (!data || !classId || data.classes.some((schoolClass) => schoolClass._id === classId)) return;
    setClassId('');
    updateQuery('classId', '');
  }, [data, classId]);

  const totals = data?.classes.reduce((sum, item) => ({
    enrolled: sum.enrolled + item.enrolled,
    present: sum.present + item.counts.present,
    absent: sum.absent + item.counts.absent,
    late: sum.late + item.counts.late,
    excused: sum.excused + item.counts.excused,
    unmarked: sum.unmarked + item.counts.unmarked
  }), { enrolled: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 });
  const selectedClass = data?.classes.find((schoolClass) => schoolClass._id === classId);
  const visibleAbsentStudents = data?.absentStudents.filter((student) => !classId || student.classId === classId) ?? [];
  const visibleAbsenceAlerts = data?.absenceAlerts.filter((alert) => !classId || alert.classId === classId) ?? [];

  return <section className="records-workspace">
    <header className="records-heading"><div><small>ADMINISTRATIVE COMMAND CENTER</small><h2>Attendance pulse</h2><p>Class roll-call totals and students with consecutive recorded absences.</p></div></header>
    <div className="records-filters"><label>Class<select value={classId} onChange={(event) => {
      setClassId(event.target.value);
      updateQuery('classId', event.target.value);
    }}><option value="">All classes</option>{data?.classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name} · {schoolClass.level}</option>)}</select></label><label>Date<input type="date" value={date} onChange={(event) => {
      setDate(event.target.value);
      updateQuery('date', event.target.value);
    }} /></label></div>
    {error && <p className="records-message error" role="alert">{error}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading attendance status...</p> : data && <>
      <div className="results-summary"><div><small>ENROLLED</small><strong>{totals?.enrolled ?? 0}</strong></div><div><small>PRESENT</small><strong>{totals?.present ?? 0}</strong></div><div><small>ABSENT</small><strong>{totals?.absent ?? 0}</strong></div><div><small>UNMARKED</small><strong>{totals?.unmarked ?? 0}</strong></div></div>
      <div className="records-table-wrap"><table className="records-table"><thead><tr><th>Class</th><th>Enrolled</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th></tr></thead><tbody>{data.classes.map((schoolClass) => <tr key={schoolClass._id}><td><button className="records-class-select" type="button" aria-pressed={schoolClass._id === classId} onClick={() => {
        setClassId(schoolClass._id);
        updateQuery('classId', schoolClass._id);
      }}><strong>{schoolClass.name}</strong><small>{schoolClass.level}</small></button></td><td>{schoolClass.enrolled}</td><td>{schoolClass.counts.present}</td><td>{schoolClass.counts.absent}</td><td>{schoolClass.counts.late}</td><td>{schoolClass.counts.excused}</td><td>{schoolClass.counts.unmarked}</td></tr>)}</tbody></table>{!data.classes.length && <p className="records-empty">No classes are in your authorized attendance scope.</p>}</div>
      {selectedClass && <section className="records-list"><header><small>SELECTED CLASS</small><h3>{selectedClass.name} · {selectedClass.level}</h3><p>{selectedClass.enrolled} enrolled · {selectedClass.counts.present} present · {selectedClass.counts.absent} absent · {selectedClass.counts.late} late · {selectedClass.counts.excused} excused · {selectedClass.counts.unmarked} unmarked</p>{canReadAcademics && <Link className="records-class-profile-link" to={`/admin/classes/${encodeURIComponent(selectedClass._id)}?date=${encodeURIComponent(data.date)}`}>Open class profile →</Link>}</header></section>}
      <section className="records-list">
        <header><small>DAILY FOLLOW-UP</small><h3>{selectedClass ? `${selectedClass.name} · ` : ''}Students marked absent · {data.date}</h3></header>
        <div className="records-table-wrap"><table className="records-table"><thead><tr><th>Student</th><th>Class</th><th>Parent / guardian contacts</th></tr></thead><tbody>{visibleAbsentStudents.map((student) => <tr key={student.studentId}><td><strong>{student.studentName}</strong><small>{student.admissionNumber}</small></td><td>{student.className}</td><td>{student.guardianContacts.length ? <ul className="records-guardian-contacts">{student.guardianContacts.map((contact) => <li key={`${contact.email}-${contact.relationship}`}><strong>{contact.name}</strong><span>{contact.relationship}{contact.isPrimaryContact ? ' · Primary contact' : ''}</span>{contact.phoneNumber && <a href={`tel:${contact.phoneNumber}`}>{contact.phoneNumber}</a>}<a href={`mailto:${contact.email}`}>{contact.email}</a></li>)}</ul> : <span>No active guardian linked</span>}</td></tr>)}</tbody></table>{!visibleAbsentStudents.length && <p className="records-empty">{selectedClass ? `No students in ${selectedClass.name} are marked absent for this date.` : 'No students are marked absent for this date.'}</p>}</div>
      </section>
      <section className="records-list"><header><small>FOLLOW-UP</small><h3>{selectedClass ? `${selectedClass.name} · ` : ''}Consecutive absence alerts</h3></header>{visibleAbsenceAlerts.map((alert) => <article className="records-item" key={alert.studentId}><div><small>{alert.admissionNumber}</small><h3>{alert.studentName}</h3><p>{alert.consecutiveRecordedAbsences} consecutive recorded absences</p></div>{alert.guardianContacts.length ? <ul className="records-guardian-contacts" aria-label={`Guardian contacts for ${alert.studentName}`}>{alert.guardianContacts.map((contact) => <li key={`${contact.email}-${contact.relationship}`}><strong>{contact.name}</strong><span>{contact.relationship}{contact.isPrimaryContact ? ' · Primary contact' : ''}</span>{contact.phoneNumber && <a href={`tel:${contact.phoneNumber}`}>{contact.phoneNumber}</a>}<a href={`mailto:${contact.email}`}>{contact.email}</a></li>)}</ul> : <p className="records-message">No active guardian account is linked. Update the student’s guardian records before follow-up.</p>}</article>)}{!visibleAbsenceAlerts.length && <p className="records-empty">No students currently meet the alert threshold.</p>}</section>
    </>}
  </section>;
}

export function AssignmentsWorkspace({ isStudent }: { isStudent: boolean }) {
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<Awaited<ReturnType<typeof recordsAssignments>>['assignments']>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const requests = isStudent ? [recordsAssignments()] : [enrollmentClasses(), schoolSubjects()];
    Promise.all(requests).then((results) => {
      if (isStudent) setAssignments((results[0] as Awaited<ReturnType<typeof recordsAssignments>>).assignments);
      else {
        const availableClasses = (results[0] as Awaited<ReturnType<typeof enrollmentClasses>>).classes;
        const availableSubjects = (results[1] as Awaited<ReturnType<typeof schoolSubjects>>).subjects;
        setClasses(availableClasses);
        setClassId(availableClasses[0]?._id ?? '');
        setSubjects(availableSubjects);
        setSubjectId(availableSubjects[0]?._id ?? '');
      }
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load assignments'))).finally(() => setLoading(false));
  }, [isStudent]);

  useEffect(() => {
    if (isStudent || !classId) return;
    recordsAssignments(classId).then(({ assignments: nextAssignments }) => setAssignments(nextAssignments)).catch((loadError) => setError(messageText(loadError, 'Unable to load assignments')));
  }, [classId, isStudent]);

  async function createAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      await createRecordAssignment({ title, description, subjectId, classId, dueAt: new Date(dueAt).toISOString(), status: 'published' });
      setTitle(''); setDescription(''); setMessage('Assignment published.');
      const result = await recordsAssignments(classId);
      setAssignments(result.assignments);
    } catch (saveError) { setError(messageText(saveError, 'Unable to create assignment')); }
    finally { setSaving(false); }
  }

  async function submitAnswer(event: React.FormEvent<HTMLFormElement>, assignmentId: string) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      await submitRecordAssignment({ assignmentId, answerText: answers[assignmentId] ?? '' });
      setMessage('Your assignment was submitted.');
      setAnswers((current) => ({ ...current, [assignmentId]: '' }));
    } catch (submitError) { setError(messageText(submitError, 'Unable to submit assignment')); }
    finally { setSaving(false); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>LEARNING</small><h2>{isStudent ? 'Assignments' : 'Assignment workspace'}</h2><p>{isStudent ? 'Review current work and submit your answers.' : 'Publish work for your assigned classes.'}</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}{message && <p className="records-message" role="status">{message}</p>}
    {!isStudent && <form className="records-form records-form-wide" onSubmit={createAssignment}>
      <ClassPicker classes={classes} value={classId} onChange={setClassId} />
      <label>Subject<select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">Select subject</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></label>
      <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      <label>Due date<input type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} required /></label>
      <label className="records-wide">Instructions<textarea rows={4} value={description} onChange={(event) => setDescription(event.target.value)} required /></label>
      <button type="submit" disabled={saving || !classId || !subjectId}>{saving ? 'Publishing...' : 'Publish assignment'}</button>
    </form>}
    {loading ? <p aria-live="polite">Loading assignments...</p> : assignments.length ? <div className="records-list">{assignments.map((assignment) => <article className="records-item" key={assignment._id}><div><small>{typeof assignment.subjectId === 'string' ? 'SUBJECT' : assignment.subjectId.name} · {assignment.status.toUpperCase()}</small><h3>{assignment.title}</h3><p>{assignment.description}</p><time dateTime={assignment.dueAt}>Due {new Date(assignment.dueAt).toLocaleString()}</time></div>{isStudent && <form onSubmit={(event) => void submitAnswer(event, assignment._id)}><label>Your answer<textarea rows={3} value={answers[assignment._id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [assignment._id]: event.target.value }))} required /></label><button type="submit" disabled={saving}>{saving ? 'Submitting...' : 'Submit assignment'}</button></form>}</article>)}</div> : <p className="records-empty">{isStudent ? 'There are no published assignments for your class.' : classId ? 'No assignments for this class yet.' : 'No assigned classes are available.'}</p>}
  </section>;
}

export function GradesWorkspace() {
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [terms, setTerms] = useState<Array<{ _id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [assessmentId, setAssessmentId] = useState('');
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [studentId, setStudentId] = useState('');
  const [grades, setGrades] = useState<Awaited<ReturnType<typeof recordsGrades>>['grades']>([]);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<AssessmentRecord['type']>('test');
  const [subjectId, setSubjectId] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [term, setTerm] = useState('');
  const [score, setScore] = useState('');
  const [grade, setGrade] = useState('');
  const [remarks, setRemarks] = useState('');
  const [published, setPublished] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    Promise.all([enrollmentClasses(), schoolSubjects()]).then(([classResult, subjectResult]) => {
      setClasses(classResult.classes); setClassId(classResult.classes[0]?._id ?? '');
      setSubjects(subjectResult.subjects); setSubjectId(subjectResult.subjects[0]?._id ?? '');
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load grade workspace'))).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const selectedClass = classes.find((item) => item._id === classId);
    if (!selectedClass) return;
    Promise.all([
      recordsAssessments(classId),
      classEnrollments(classId, selectedClass.schoolYearId._id),
      schoolTerms(selectedClass.schoolYearId._id),
      recordsGrades()
    ]).then(([assessmentResult, roster, termResult, gradeResult]) => {
      setAssessments(assessmentResult.assessments);
      setAssessmentId((current) => assessmentResult.assessments.some((item) => item._id === current) ? current : assessmentResult.assessments[0]?._id ?? '');
      setEnrollments(roster.enrollments);
      setStudentId((current) => roster.enrollments.some((item) => item.studentId._id === current) ? current : roster.enrollments[0]?.studentId._id ?? '');
      setTerms(termResult.terms);
      setTerm((current) => termResult.terms.some((item) => item.name === current) ? current : termResult.terms[0]?.name ?? '');
      setGrades(gradeResult.grades);
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load class grades')));
  }, [classes, classId]);

  async function createAssessment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedClass = classes.find((item) => item._id === classId);
    if (!selectedClass) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await createRecordAssessment({ title, type, subjectId, classId, schoolYearId: selectedClass.schoolYearId._id, term, maxScore: Number(maxScore), published });
      setAssessments((current) => [result.assessment, ...current]); setAssessmentId(result.assessment._id); setTitle(''); setMessage('Assessment created.');
    } catch (saveError) { setError(messageText(saveError, 'Unable to create assessment')); }
    finally { setSaving(false); }
  }

  async function submitGrade(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const result = await saveRecordGrade({ assessmentId, studentId, score: Number(score), grade: grade.trim() || undefined, remarks: remarks.trim() || undefined });
      setGrades((current) => [result.grade, ...current.filter((item) => {
        const itemAssessmentId = typeof item.assessmentId === 'string' ? item.assessmentId : item.assessmentId._id;
        return itemAssessmentId !== assessmentId || item.studentId !== studentId;
      })]);
      setMessage('Grade saved.'); setScore(''); setGrade(''); setRemarks('');
    } catch (saveError) { setError(messageText(saveError, 'Unable to save grade')); }
    finally { setSaving(false); }
  }

  const selectedAssessment = assessments.find((item) => item._id === assessmentId);
  const assessmentGrades = grades.filter((item) => typeof item.assessmentId !== 'string' && item.assessmentId._id === assessmentId);

  return <section className="records-workspace">
    <header className="records-heading"><div><small>RECORDS</small><h2>Grades &amp; assessments</h2><p>Create assessments and record student scores.</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}{message && <p className="records-message" role="status">{message}</p>}
    <div className="records-filters"><ClassPicker classes={classes} value={classId} onChange={setClassId} /></div>
    {loading ? <p aria-live="polite">Loading grade workspace...</p> : !classes.length ? <p className="records-empty">No classes are assigned to your account.</p> : <>
      <form className="records-form records-form-wide" onSubmit={createAssessment}>
        <h3 className="records-wide">Create assessment</h3>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Type<select value={type} onChange={(event) => setType(event.target.value as AssessmentRecord['type'])}><option value="test">Test</option><option value="exam">Exam</option><option value="project">Project</option><option value="assignment">Assignment</option></select></label>
        <label>Subject<select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)}><option value="">Select subject</option>{subjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}</option>)}</select></label>
        <label>Term<select required value={term} onChange={(event) => setTerm(event.target.value)}><option value="">Select term</option>{terms.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}</select></label>
        <label>Maximum score<input type="number" min="1" step="any" value={maxScore} onChange={(event) => setMaxScore(event.target.value)} required /></label>
        <label className="records-check"><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} /> Publish to students</label>
        <button type="submit" disabled={saving || !subjectId || !term}>{saving ? 'Creating...' : 'Create assessment'}</button>
      </form>
      <form className="records-form" onSubmit={submitGrade}>
        <h3 className="records-wide">Record student grade</h3>
        <label>Assessment<select required value={assessmentId} onChange={(event) => setAssessmentId(event.target.value)}><option value="">Select assessment</option>{assessments.map((item) => <option key={item._id} value={item._id}>{item.title} · {item.maxScore} points</option>)}</select></label>
        <label>Student<select required value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select student</option>{enrollments.map((item) => <option key={item.studentId._id} value={item.studentId._id}>{studentName(item)}</option>)}</select></label>
        <label>Score<input type="number" min="0" max={selectedAssessment?.maxScore} step="any" value={score} onChange={(event) => setScore(event.target.value)} required /></label>
        <label>Grade<input value={grade} onChange={(event) => setGrade(event.target.value)} /></label>
        <label className="records-wide">Remarks<input value={remarks} onChange={(event) => setRemarks(event.target.value)} /></label>
        <button type="submit" disabled={saving || !assessmentId || !studentId}>{saving ? 'Saving...' : 'Save grade'}</button>
      </form>
      {selectedAssessment && <div className="records-table-wrap"><h3>{selectedAssessment.title} · recorded scores</h3><table className="records-table"><thead><tr><th>Student ID</th><th>Score</th><th>Grade</th><th>Remarks</th></tr></thead><tbody>{assessmentGrades.map((item) => <tr key={item._id}><td>{item.studentId}</td><td>{item.score} / {selectedAssessment.maxScore}</td><td>{item.grade || '—'}</td><td>{item.remarks || '—'}</td></tr>)}</tbody></table>{!assessmentGrades.length && <p className="records-empty">No grades have been entered for this assessment.</p>}</div>}
    </>}
  </section>;
}

export function ReportsWorkspace() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(localDate());
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceReportStatus>('absent');
  const [attendanceRows, setAttendanceRows] = useState<AttendanceReportRow[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [schoolName, setSchoolName] = useState('School Name');
  const [tagline, setTagline] = useState('Tagline');
  const [schoolLogo, setSchoolLogo] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([currentSchoolSettings(), publicMedia()])
      .then(([settingsResult, mediaResult]) => {
        if (!active) return;
        setSchoolName(settingsResult.settings.schoolName);
        setTagline(settingsResult.settings.tagline);
        setSchoolLogo(mediaResult.media.find((asset) => asset.key === 'school.logo')?.url ?? '');
      })
      .catch((loadError) => { if (active) setError(messageText(loadError, 'Unable to load school branding')); });
    return () => { active = false; };
  }, []);

  async function download(report: 'invoices' | 'cbt-results') {
    setBusy(report); setError('');
    try { await downloadOperationsReport(report); }
    catch (downloadError) { setError(messageText(downloadError, 'Unable to download report')); }
    finally { setBusy(''); }
  }

  async function previewAttendance() {
    setBusy('attendance-preview'); setError('');
    try {
      const result = await operationsAttendanceReport(attendanceDate, attendanceStatus);
      setAttendanceRows(result.records);
      setTruncated(result.truncated);
    } catch (previewError) {
      setError(messageText(previewError, 'Unable to prepare attendance report'));
      setAttendanceRows(null);
    } finally { setBusy(''); }
  }

  async function downloadAttendanceCsv() {
    setBusy('attendance-csv'); setError('');
    try { await downloadOperationsReport('attendance', { date: attendanceDate, status: attendanceStatus }); }
    catch (downloadError) { setError(messageText(downloadError, 'Unable to download attendance CSV')); }
    finally { setBusy(''); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>OPERATIONS</small><h2>Reports</h2><p>Preview school-branded reports, then print or download the data.</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}
    <section className="attendance-report-controls">
      <h3>Attendance report</h3>
      <div className="records-filters">
        <label>Date<input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} /></label>
        <label>Status<select value={attendanceStatus} onChange={(event) => setAttendanceStatus(event.target.value as AttendanceReportStatus)}><option value="absent">Absent only</option><option value="all">All statuses</option><option value="present">Present</option><option value="late">Late</option><option value="excused">Excused</option></select></label>
        <button type="button" onClick={() => void previewAttendance()} disabled={Boolean(busy)}>{busy === 'attendance-preview' ? 'Preparing...' : 'Preview report'}</button>
      </div>
    </section>
    {attendanceRows && <section className="attendance-report-preview">
      <header className="attendance-report-brand">
        {schoolLogo && <img src={schoolLogo} alt={`${schoolName} logo`} />}
        <div><h2>{schoolName}</h2><p>{tagline}</p><small>Attendance report · {attendanceDate} · {attendanceStatus === 'all' ? 'All statuses' : attendanceStatus}</small></div>
      </header>
      <div className="attendance-report-actions">
        <button type="button" onClick={() => window.print()}>Print / Save as PDF</button>
        <button type="button" onClick={() => void downloadAttendanceCsv()} disabled={Boolean(busy)}>{busy === 'attendance-csv' ? 'Preparing...' : 'Download CSV'}</button>
      </div>
      {truncated && <p className="records-message">Preview limited to the first 1,000 records. Download the CSV for the complete filtered report.</p>}
      <div className="records-table-wrap"><table className="records-table"><thead><tr><th>Student</th><th>Admission number</th><th>Date</th><th>Recorded at (local time)</th><th>Status</th><th>Class</th><th>Subject</th></tr></thead><tbody>{attendanceRows.map((row) => <tr key={row.id}><td>{row.studentName}</td><td>{row.admissionNumber || '—'}</td><td>{row.date}</td><td>{row.recordedAt ? new Date(row.recordedAt).toLocaleTimeString(undefined, { timeZoneName: 'short' }) : '—'}</td><td>{row.status}</td><td>{row.className}</td><td>{row.subjectName}</td></tr>)}</tbody></table>{!attendanceRows.length && <p className="records-empty">No attendance records match these filters.</p>}</div>
    </section>}
    <div className="report-downloads">{([['invoices', 'Invoices'], ['cbt-results', 'CBT results']] as const).map(([report, label]) => <div className="report-download" key={report}><div><strong>{label}</strong><small>{report}.csv</small></div><button type="button" onClick={() => void download(report)} disabled={Boolean(busy)} aria-label={`Download ${label} CSV`}>{busy === report ? 'Preparing...' : 'Download CSV'}</button></div>)}</div>
  </section>;
}