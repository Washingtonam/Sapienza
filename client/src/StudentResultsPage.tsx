import { useEffect, useState } from 'react';
import { currentSchoolSettings, myReportCards, publicMedia, type BlockedReportCard, type StudentReportCard } from './api';
import { downloadReportCardPdf } from './report-pdf';
import './student-results-print.css';

export function StudentResultsPage() {
  const [reportCards, setReportCards] = useState<StudentReportCard[]>([]);
  const [blockedReportCards, setBlockedReportCards] = useState<BlockedReportCard[]>([]);
  const [schoolName, setSchoolName] = useState('School Name · Tagline');
  const [marks,setMarks]=useState<{signature?:string;stamp?:string}>({});
  const [primary,setPrimary]=useState('');
  const [schoolCrest, setSchoolCrest] = useState('');
  const [printBrandingError, setPrintBrandingError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [schoolYearId, setSchoolYearId] = useState('');
  const [term, setTerm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    myReportCards().then(({ marks,reportCards: results, blockedReportCards: blocked }) => {
      if (!active) return;
      setMarks(marks??{});setReportCards(results);
      setBlockedReportCards(blocked);
      setStudentId((current) => current || results[0]?.studentId._id || blocked[0]?.studentId || '');
      setSchoolYearId((current) => current || results[0]?.schoolYearId._id || blocked[0]?.schoolYearId || '');
      setTerm((current) => current || results[0]?.term || blocked[0]?.term || '');
    }).catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load results'); }).finally(() => { if (active) setLoading(false); });
    currentSchoolSettings().then(({ settings }) => {
      if(active)setPrimary(settings.palette.primary);
      if (active) setSchoolName(`${settings.schoolName} ${settings.tagline}`.trim());
    }).catch(() => {
      if (active) setPrintBrandingError('School details could not be loaded for printing.');
    });
    publicMedia().then(({ media }) => {
      if (active) setSchoolCrest(media.find((asset) => asset.key === 'school.logo')?.url ?? '');
    }).catch(() => {
      if (active) setPrintBrandingError((current) => [current, 'The school crest could not be loaded for printing.'].filter(Boolean).join(' '));
    });
    return () => { active = false; };
  }, []);

  const studentName = (card: StudentReportCard['studentId']) => card.userId ? `${card.userId.firstName} ${card.userId.lastName}` : card.admissionNumber ?? 'Student';
  const studentOptions = [...new Map([
    ...reportCards.map((card) => [card.studentId._id, { id: card.studentId._id, name: studentName(card.studentId) }] as const),
    ...blockedReportCards.map((card) => [card.studentId, { id: card.studentId, name: card.studentName }] as const)
  ]).values()];
  const years = [...new Map([
    ...reportCards.filter((card) => card.studentId._id === studentId).map((card) => [card.schoolYearId._id, { id: card.schoolYearId._id, name: card.schoolYearId.name }] as const),
    ...blockedReportCards.filter((card) => card.studentId === studentId).map((card) => [card.schoolYearId, { id: card.schoolYearId, name: card.schoolYear }] as const)
  ]).values()];
  const terms = [...new Set([
    ...reportCards.filter((card) => card.studentId._id === studentId && card.schoolYearId._id === schoolYearId).map((card) => card.term),
    ...blockedReportCards.filter((card) => card.studentId === studentId && card.schoolYearId === schoolYearId).map((card) => card.term)
  ])];
  const result = reportCards.find((card) => card.studentId._id === studentId && card.schoolYearId._id === schoolYearId && card.term === term);
  const selectedBlockedResult = blockedReportCards.some((card) => card.studentId === studentId && card.schoolYearId === schoolYearId && card.term === term);

  return <section className="results-page">
    <div className="results-heading"><div><small>PUBLISHED ACADEMIC RECORD</small><h2>Result checker</h2></div><div className="results-actions">{result && <><span className="published-label">Published {new Date(result.publishedAt).toLocaleDateString()}</span><button type="button" className="print-results" onClick={() => void downloadReportCardPdf(result, schoolName,{...marks,crest:schoolCrest,primary})}>Download PDF</button><button type="button" className="print-results" onClick={() => window.print()}>Print</button></>}</div></div>
    {loading ? <p className="muted" aria-live="polite">Loading published results...</p> : error ? <p className="form-error" role="alert">{error}</p> : <>
      {blockedReportCards.length > 0 && <p className="results-clearance-notice" role="status">Some published results are temporarily unavailable under the school’s fee-clearance policy. Contact the school finance office if you need help.</p>}
      {reportCards.length === 0 && blockedReportCards.length === 0 ? <div className="results-empty"><h3>No published results yet</h3><p className="muted">Your results will appear here after the school publishes them.</p></div> : <>
      <div className="results-filters">
        {studentOptions.length > 1 && <label>Student<select value={studentId} onChange={(event) => { const nextStudent = event.target.value; setStudentId(nextStudent); const firstCard = reportCards.find((card) => card.studentId._id === nextStudent); const firstBlocked = blockedReportCards.find((card) => card.studentId === nextStudent); setSchoolYearId(firstCard?.schoolYearId._id ?? firstBlocked?.schoolYearId ?? ''); setTerm(firstCard?.term ?? firstBlocked?.term ?? ''); }}>{studentOptions.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>}
        <label>Session<select value={schoolYearId} onChange={(event) => { const nextYear = event.target.value; setSchoolYearId(nextYear); const firstCard = reportCards.find((card) => card.studentId._id === studentId && card.schoolYearId._id === nextYear); const firstBlocked = blockedReportCards.find((card) => card.studentId === studentId && card.schoolYearId === nextYear); setTerm(firstCard?.term ?? firstBlocked?.term ?? ''); }}>{years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}</select></label>
        <label>Term<select value={term} onChange={(event) => setTerm(event.target.value)}>{terms.map((availableTerm) => <option key={availableTerm}>{availableTerm}</option>)}</select></label>
      </div>
      {result ? <>
        {printBrandingError && <p className="muted" role="status">{printBrandingError}</p>}
        <div className="print-report-heading">{schoolCrest && <img src={schoolCrest} alt="" />}<h1>{schoolName}</h1><p>STUDENT REPORT CARD</p><p>{result.schoolYearId.name} · {result.term}</p></div>
        <div className="results-summary">{result.studentId.photoUrl && <img className="results-student-photo" src={result.studentId.photoUrl} alt={`${studentName(result.studentId)} photo`} />}<div><small>STUDENT</small><strong>{studentName(result.studentId)}</strong><small>CLASS · {result.classId?.name ?? 'Historical class unavailable'}</small></div><div><small>CLASS POSITION</small><strong>{result.position ?? '—'}</strong></div><div><small>TERM AVERAGE</small><strong>{result.average.toFixed(2)}%</strong></div></div>
        <div className="results-table-wrap"><table className="results-table"><thead><tr><th>Subject</th><th>Average</th><th>Grade</th><th>Remark</th></tr></thead><tbody>{result.subjects.map((subject) => <tr key={subject.subjectName}><td>{subject.subjectName}{subject.cbt?.map((c,i)=><div key={i}><small>CBT · {c.title} · {Number(c.score.toFixed(2))}/{c.maxScore} ({c.type})</small></div>)}{subject.components?.map(c=><div key={c.type}><small>{c.type} · {c.earned} / {c.weight}</small></div>)}</td><td>{subject.average.toFixed(2)}%</td><td><strong>{subject.grade}</strong></td><td>{subject.gradeRemark ?? "—"}</td></tr>)}</tbody></table></div>
        {(result.teacherComment || result.principalComment) && <div className="results-comments">{result.teacherComment && <p><small>CLASS TEACHER</small>{result.teacherComment}</p>}{result.principalComment && <p><small>PRINCIPAL</small>{result.principalComment}</p>}</div>}
        <div className="print-signatures"><div><span>Class Teacher</span><i /></div>{marks.stamp&&<img src={marks.stamp} alt="School stamp" style={{width:72,height:72,objectFit:'contain'}}/>}<div><span>Administrator</span>{marks.signature&&<img src={marks.signature} alt="Signature" style={{width:120,height:44,objectFit:'contain',margin:'auto'}}/>}<i /></div></div>
      </> : selectedBlockedResult ? <div className="results-empty"><h3>Result temporarily unavailable</h3><p className="muted">This published result is held under the school’s fee-clearance policy. Contact the school finance office if you need help.</p></div> : <div className="results-empty"><h3>Result not published</h3><p className="muted">There is no published result for this session and term.</p></div>}
      </>}
    </>}
  </section>;
}