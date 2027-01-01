import {AssignmentTools,AssignmentCard} from './AssignmentTools';
import type {AssignmentItem} from './api';
import {StudentMarkSheet} from './StudentMarkSheet';
import {cbtExams,type CbtExamRecord} from './api';
import { request, attendanceClasses, type FinanceClass } from './api';
import { ClassOptions } from './ClassOptions';
import { useEffect, useState } from 'react';
import { classEnrollments, createRecordAssessment, createRecordAssignment, currentSchoolSettings, downloadOperationsReport, enrollmentClasses, operationsAttendanceReport, publicMedia, recordsAssessments, recordsAssignments, recordsAttendance, recordsGrades, saveAttendanceRollCall, saveRecordGrade, schoolSubjects, schoolYears, schoolTerms, submitRecordAssignment, type AssessmentRecord, type AttendanceReportRow, type AttendanceReportStatus, type AttendanceRecord, type EnrollmentClass, type SchoolSubject } from './api';
import './records-workspaces.css';

type Enrollment = Awaited<ReturnType<typeof classEnrollments>>['enrollments'][number];

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function studentName(enrollment: Enrollment) {
  const user = enrollment.studentId.userId;
  return `${user.firstName} ${user.lastName}`;
}

function messageText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function ClassPicker({ classes, value, onChange }: { classes: EnrollmentClass[]; value: string; onChange: (value: string) => void }) {
  return <label>Class<select required value={value} onChange={(event) => onChange(event.target.value)}><option value="">Select class</option><ClassOptions classes={classes} /></select></label>;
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

export { AttendanceCommandWorkspace } from './ClassAttendance';

export function AssignmentsWorkspace({ isStudent }: { isStudent: boolean }) {
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<Awaited<ReturnType<typeof recordsAssignments>>['assignments']>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [questions,setQuestions]=useState<AssignmentItem[]>([]);
  const [version,refresh]=useState(0);
  function changeContext(set:(v:string)=>void,id:string){
    if(questions.length&&!window.confirm('Clear the selected questions to change class or subject?'))return;
    setQuestions([]);set(id);
  }
  function deadline(days:number){
    const date=new Date(); date.setDate(date.getDate()+days); date.setHours(16,0,0,0);
    date.setMinutes(date.getMinutes()-date.getTimezoneOffset());setDueAt(date.toISOString().slice(0,16));
  }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const requests = isStudent ? [recordsAssignments()] : [enrollmentClasses(true), schoolSubjects()];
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
    let active=true;
    setAssignments([]);
    recordsAssignments(classId).then(r=>{if(active)setAssignments(r.assignments)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  }, [classId, isStudent]);

  const assigned=classes.find(c=>c._id===classId)?.teachingSubjects;
  const allowedSubjects=assigned?subjects.filter(s=>assigned.includes(s._id)):subjects;
  useEffect(()=>{
    if(assigned&&!assigned.includes(subjectId))setSubjectId(subjects.find(s=>assigned.includes(s._id))?._id??'');
  },[assigned,subjectId,subjects]);

  async function createAssignment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const draft=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='draft';
      const subject=subjects.find(s=>s._id===subjectId);
      const {assignment}=await createRecordAssignment({
        title:title.trim()||[subject?.name,questions[0]?.topic||'Practice'].join(' · '),
        description:description.trim()||'Answer each question and submit your work before the deadline.',
        questions,subjectId,classId,dueAt:new Date(dueAt).toISOString(),status:draft?'draft':'published'
      });
      setAssignments(prev=>[{...assignment,subjectId:subject??subjectId},...prev]);
      setTitle('');setDescription('');setQuestions([]);refresh(v=>v+1);setMessage(draft?'Draft saved. Students cannot see it until you publish.':'Assignment published.');
    } catch (saveError) { setError(messageText(saveError, 'Unable to create assignment')); }
    finally { setSaving(false); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>LEARNING</small><h2>{isStudent ? 'Assignments' : 'Assignment workspace'}</h2><p>{isStudent ? 'Review current work and submit your answers.' : 'Publish work for your assigned classes.'}</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}{message && <p className="records-message" role="status">{message}</p>}
    {!isStudent && <fieldset disabled={saving} className="assignment-compose">
    <div className="records-form records-form-wide">
      <ClassPicker classes={classes} value={classId} onChange={id=>changeContext(setClassId,id)} />
      <label>Subject<select value={subjectId} onChange={e=>changeContext(setSubjectId,e.target.value)}><option value="">Select subject</option>{allowedSubjects.map(s=><option key={s._id} value={s._id}>{s.name}</option>)}</select></label>
    </div>
    {classId&&subjectId&&<AssignmentTools key={classId+subjectId+version} classId={classId} subjectId={subjectId} rows={questions} update={setQuestions}/>}
    <form className="records-form records-form-wide" onSubmit={createAssignment}>
      <label>Title<input value={title} placeholder={questions.length?[subjects.find(s=>s._id===subjectId)?.name,questions[0]?.topic||'Practice'].join(' · '):'Assignment title'} onChange={e=>setTitle(e.target.value)} required={!questions.length}/></label>
      <label>Due date<input type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)} required/></label>
      <div className="mark-actions records-wide">{[1,3,7].map(d=><button type="button" key={d} onClick={()=>deadline(d)}>{d===1?'Tomorrow':'In '+d+' days'}</button>)}</div>
      <label className="records-wide">Instructions<textarea rows={3} placeholder={questions.length?'Answer each question and submit your work before the deadline.':'Describe the task'} value={description} onChange={e=>setDescription(e.target.value)} required={!questions.length}/></label>
      <div className="mark-actions records-wide">
      <button type="submit" value="draft" disabled={!classId||!subjectId}>Save draft</button>
      <button type="submit" value="publish" disabled={!classId||!subjectId}>Publish assignment</button>
      </div>
    </form>
    </fieldset>}
    {loading?<p role="status">Loading assignments…</p>:assignments.length?assignments.map(item=><AssignmentCard key={item._id} item={item} isStudent={isStudent} published={()=>setAssignments(prev=>prev.map(a=>a._id===item._id?{...a,status:'published'}:a))}/>):<p className="records-empty">{isStudent?'There are no published assignments for your class.':classId?'No assignments for this class yet.':'No assigned classes are available.'}</p>}
  </section>;
}

function TermWeights({classId,term}:{classId:string;term:string}){
  const [summary,show]=useState('');
  useEffect(()=>{
    let active=true;
    show('');
    if(!classId || !term) return;
    request<{locked:boolean;weights:Record<string,number>|null}>('/records/assessment-weights?'+new URLSearchParams({classId,term}))
      .then(({locked,weights})=>{
        if(!active)return;
        const description=weights ? Object.entries(weights).map(([key,n])=>key+' '+n+'%').join(' · ') : 'Raw points';
        show((locked?'Fixed for ':'Current weights for ')+term+' — '+description+(weights?'. Each category is shared equally between its assessments.':''));
      }).catch(()=>{if(active)show('Unable to load assessment weights. Check with the head teacher.')});
    return ()=>{active=false};
  },[classId,term]);
  return summary?<p className="records-wide" role="status">{summary}</p>:null;
}

export function GradesWorkspace() {
  const [classes, setClasses] = useState<EnrollmentClass[]>([]);
  const [subjects, setSubjects] = useState<SchoolSubject[]>([]);
  const [terms, setTerms] = useState<Array<{ _id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [exams,setExams]=useState<CbtExamRecord[]>([]);
  const [source,setSource]=useState('');
  const [dirty,setDirty]=useState(false);
  const [ready,setReady]=useState(false);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [grades, setGrades] = useState<Awaited<ReturnType<typeof recordsGrades>>['grades']>([]);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<AssessmentRecord['type']>('test');
  const [subjectId, setSubjectId] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [term, setTerm] = useState('');
  const [published, setPublished] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    Promise.all([enrollmentClasses(true), schoolSubjects()]).then(([classResult, subjectResult]) => {
      setClasses(classResult.classes); setClassId(classResult.classes[0]?._id ?? '');
      setSubjects(subjectResult.subjects); setSubjectId(subjectResult.subjects[0]?._id ?? '');
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load grade workspace'))).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const selectedClass = classes.find((item) => item._id === classId);
    if (!selectedClass) return;
    let active=true;
    setReady(false);setSource('');setExams([]);
    cbtExams(classId).then(r=>{if(active)setExams(r.exams)}).catch(()=>{if(active)setError('CBT sources unavailable')});
    Promise.all([
      recordsAssessments(classId),
      classEnrollments(classId, selectedClass.schoolYearId._id,true),
      schoolTerms(selectedClass.schoolYearId._id),
      recordsGrades(undefined,classId)
    ]).then(([assessmentResult, roster, termResult, gradeResult]) => {
      if(!active)return; setReady(true);setAssessments(assessmentResult.assessments);
      setEnrollments(roster.enrollments);
      setTerms(termResult.terms);
      setTerm((current) => termResult.terms.some((item) => item.name === current) ? current : termResult.terms[0]?.name ?? '');
      setGrades(gradeResult.grades);
    }).catch((loadError) => setError(messageText(loadError, 'Unable to load class grades')));
    return ()=>{active=false};
  }, [classes, classId]);

  const assigned=classes.find(c=>c._id===classId)?.teachingSubjects;
  const allowedSubjects=assigned?subjects.filter(s=>assigned.includes(s._id)):subjects;
  useEffect(()=>{
    if(assigned&&!assigned.includes(subjectId))setSubjectId(subjects.find(s=>assigned.includes(s._id))?._id??'');
  },[assigned,subjectId,subjects]);

  async function createAssessment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedClass = classes.find((item) => item._id === classId);
    if (!selectedClass) return;
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await createRecordAssessment({ cbtExamId:source||undefined,title, type, subjectId, classId, schoolYearId: selectedClass.schoolYearId._id, term, maxScore: Number(maxScore), published });
      setAssessments((current) => [result.assessment, ...current]); setTitle('');setSource('');setMessage('Assessment created.'); if(source)await recordsGrades(undefined,classId).then(r=>setGrades(r.grades)).catch(()=>setError('Link saved. Refresh to see the submitted marks.'));
    } catch (saveError) { setError(messageText(saveError, 'Unable to create assessment')); }
    finally { setSaving(false); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>RECORDS</small><h2>Grades &amp; assessments</h2><p>Create assessments and record student scores.</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}{message && <p className="records-message" role="status">{message}</p>}
    <div className="records-filters"><ClassPicker classes={classes} value={classId} onChange={id=>{if(!saving&&id!==classId&&(!dirty||window.confirm('Discard unsaved marks and change class?'))){setDirty(false);setReady(false);setClassId(id)}}} />
    <label>Term<select disabled={saving} value={term} onChange={e=>setTerm(e.target.value)}>{terms.map(t=><option key={t._id}>{t.name}</option>)}</select></label></div>
    {loading ? <p aria-live="polite">Loading grade workspace...</p> : !classes.length ? <p className="records-empty">No classes are assigned to your account.</p> : !ready ? null : <>
      <TermWeights classId={classId} term={term}/>
      <StudentMarkSheet key={classId} dirty={setDirty} term={term} roster={enrollments} assessments={assessments} grades={grades} subjects={allowedSubjects} busy={saving} lock={setSaving} onSaved={saved=>setGrades(prev=>[...saved,...prev.filter(g=>!saved.some(v=>v._id===g._id))])}/>
      <form className="records-form records-form-wide" onSubmit={createAssessment}>
        <h3 className="records-wide">Create assessment or link a CBT</h3>

        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Type<select value={type} onChange={(event) => setType(event.target.value as AssessmentRecord['type'])}><option value="test">Test</option><option value="exam">Exam</option><option value="project">Project</option><option value="assignment">Assignment</option></select></label>
        <label>Subject<select required value={subjectId} onChange={(event) => {setSubjectId(event.target.value);setSource('')}}><option value="">Select subject</option>{allowedSubjects.map((subject) => <option key={subject._id} value={subject._id}>{subject.name} · {subject.code}{classes.find(c => c._id === classId)?.plannedSubjects?.includes(subject._id) ? " · Planned" : ""}</option>)}</select></label>
        <label>Score source<select value={source} onChange={e=>{setSource(e.target.value);const exam=exams.find(x=>x._id===e.target.value);if(exam)setTitle(exam.title)}}><option value="">Teacher entry</option>{exams.filter(x=>!x.assessment&&!assessments.some(a=>a.cbtExamId===x._id)&&(typeof x.subjectId==='string'?x.subjectId:x.subjectId?._id)===subjectId).map(x=><option key={x._id} value={x._id}>CBT · {x.title}</option>)}</select></label>
        {source&&<p className="records-wide">Submitted scores are scaled to this maximum. This link is permanent. Create it once, before publishing reports. A category weighted at 0% is excluded.</p>}
        <label>Maximum score<input type="number" min="1" step="any" value={maxScore} onChange={(event) => setMaxScore(event.target.value)} required /></label>
        <label className="records-check"><input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} /> Publish to students</label>
        <button type="submit" disabled={saving || !subjectId || !term}>{saving ? 'Creating...' : 'Create assessment'}</button>
      </form>
    </>}
  </section>;
}

export function ReportsWorkspace() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [reportClasses, setReportClasses] = useState<FinanceClass[]>([]);
  const [section, setSection] = useState('');
  const [reportClassId, setReportClassId] = useState('');
  const scope = { ...(section && { section }), ...(reportClassId && { classId: reportClassId }) };
  const [attendanceDate, setAttendanceDate] = useState(localDate());
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceReportStatus>('absent');
  const [attendanceRows, setAttendanceRows] = useState<AttendanceReportRow[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [schoolName, setSchoolName] = useState('School Name');
  const [tagline, setTagline] = useState('Tagline');
  const [schoolLogo, setSchoolLogo] = useState('');

  useEffect(() => {
    let active = true;
    attendanceClasses().then(result => { if (active) setReportClasses(result.classes); })
      .catch(() => { if (active) setError('Could not load report classes.'); });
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
      const result = await operationsAttendanceReport(attendanceDate, attendanceStatus, scope);
      setAttendanceRows(result.records);
      setTruncated(result.truncated);
    } catch (previewError) {
      setError(messageText(previewError, 'Unable to prepare attendance report'));
      setAttendanceRows(null);
    } finally { setBusy(''); }
  }

  async function downloadAttendanceCsv() {
    setBusy('attendance-csv'); setError('');
    try { await downloadOperationsReport('attendance', { date: attendanceDate, status: attendanceStatus, ...scope }); }
    catch (downloadError) { setError(messageText(downloadError, 'Unable to download attendance CSV')); }
    finally { setBusy(''); }
  }

  return <section className="records-workspace">
    <header className="records-heading"><div><small>OPERATIONS</small><h2>Reports</h2><p>Preview school-branded reports, then print or download the data.</p></div></header>
    {error && <p className="records-message error" role="alert">{error}</p>}
    <section className="attendance-report-controls">
      <h3>Attendance report</h3>
      <div className="records-filters">
        <label>Section<select disabled={!!busy} value={section} onChange={e => { setAttendanceRows(null); setSection(e.target.value); setReportClassId(''); }}>
          <option value="">All sections</option>
          {[...new Set(reportClasses.map(c => c.section).filter(Boolean))].map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Class and session<select disabled={!!busy} value={reportClassId} onChange={e => { setAttendanceRows(null); setReportClassId(e.target.value); }}>
          <option value="">All classes</option>
          <ClassOptions classes={reportClasses.filter(c => !section || c.section === section)} />
        </select></label>
        <label>Date<input disabled={!!busy} type="date" value={attendanceDate} onChange={(event) => { setAttendanceRows(null); setAttendanceDate(event.target.value); }} /></label>
        <label>Status<select disabled={!!busy} value={attendanceStatus} onChange={(event) => { setAttendanceRows(null); setAttendanceStatus(event.target.value as AttendanceReportStatus); }}><option value="absent">Absent only</option><option value="all">All statuses</option><option value="present">Present</option><option value="late">Late</option><option value="excused">Excused</option></select></label>
        <button type="button" onClick={() => void previewAttendance()} disabled={Boolean(busy)}>{busy === 'attendance-preview' ? 'Preparing...' : 'Preview report'}</button>
      </div>
    </section>
    {attendanceRows && <section className="attendance-report-preview">
      <header className="attendance-report-brand">
        {schoolLogo && <img src={schoolLogo} alt={`${schoolName} logo`} />}
        <div><h2>{schoolName}</h2><p>{tagline}</p><small>Attendance report · {reportClasses.find(c => c._id === reportClassId)?.name || section || 'All classes'} · {attendanceDate} · {attendanceStatus === 'all' ? 'All statuses' : attendanceStatus}</small></div>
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