import { useEffect, useState } from 'react';
import {
  financeClasses,
  financeStudents,
  grantResultGatingException,
  resultGatingExceptions,
  resultGatingPolicy,
  revokeResultGatingException,
  saveResultGatingPolicy,
  schoolTerms,
  schoolYears,
  type FinanceClass,
  type FinanceStudent,
  type ResultGateExceptionRecord,
  type ResultGateRule,
  type SchoolTerm,
  type SchoolYear
} from './api';
import './result-gating.css';

type ScopedRuleDraft = { id: string; scope: 'class' | 'category' | 'class_category'; classId: string; category: string; minimumPaidPercent: string };

export function ResultGatingSettings() {
  const [classes, setClasses] = useState<FinanceClass[]>([]);
  const [students, setStudents] = useState<FinanceStudent[]>([]);
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [exceptions, setExceptions] = useState<ResultGateExceptionRecord[]>([]);
  const [globalThreshold, setGlobalThreshold] = useState('0');
  const [scopedRules, setScopedRules] = useState<ScopedRuleDraft[]>([]);
  const [studentId, setStudentId] = useState('');
  const [schoolYearId, setSchoolYearId] = useState('');
  const [term, setTerm] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [classData, studentData, yearData, termData, policyData, exceptionData] = await Promise.all([
        financeClasses(), financeStudents(), schoolYears(), schoolTerms(), resultGatingPolicy(), resultGatingExceptions()
      ]);
      setClasses(classData.classes);
      setStudents(studentData.students);
      setYears(yearData.schoolYears);
      setTerms(termData.terms);
      setExceptions(exceptionData.exceptions);
      const global = policyData.rules.find((rule) => rule.scope === 'global');
      setGlobalThreshold(global?.minimumPaidPercent.toString() ?? '0');
      setScopedRules(policyData.rules.filter((rule) => rule.scope !== 'global').map((rule, index) => ({
        id: `${rule.scope}-${index}`,
        scope: rule.scope,
        classId: 'classId' in rule ? rule.classId : '',
        category: 'category' in rule ? rule.category : '',
        minimumPaidPercent: rule.minimumPaidPercent.toString()
      })));
      const activeYear = yearData.schoolYears.find((year) => year.status === 'active') ?? yearData.schoolYears[0];
      setSchoolYearId((current) => current || activeYear?._id || '');
      setTerm((current) => current || termData.terms.find((item) => item.schoolYearId === activeYear?._id)?.name || '');
      setStudentId((current) => current || studentData.students[0]?._id || '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load result-gating settings');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const termsForYear = terms.filter((item) => item.schoolYearId === schoolYearId);

  function addRule() {
    setScopedRules((current) => [...current, {
      id: `${Date.now()}-${current.length}`,
      scope: 'category',
      classId: '',
      category: '',
      minimumPaidPercent: '0'
    }]);
  }

  function policyPayload(): ResultGateRule[] {
    const threshold = Number(globalThreshold);
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) throw new Error('Global threshold must be between 0 and 100.');
    const configuredRules: ResultGateRule[] = [{ scope: 'global', minimumPaidPercent: threshold }];
    for (const draft of scopedRules) {
      const minimumPaidPercent = Number(draft.minimumPaidPercent);
      if (!Number.isFinite(minimumPaidPercent) || minimumPaidPercent < 0 || minimumPaidPercent > 100) throw new Error('Each threshold must be between 0 and 100.');
      if (draft.scope === 'class') {
        if (!draft.classId) throw new Error('Choose a class for each class rule.');
        configuredRules.push({ scope: 'class', classId: draft.classId, minimumPaidPercent });
      } else if (draft.scope === 'category') {
        if (!draft.category.trim()) throw new Error('Enter a fee category for each category rule.');
        configuredRules.push({ scope: 'category', category: draft.category.trim(), minimumPaidPercent });
      } else {
        if (!draft.classId || !draft.category.trim()) throw new Error('Choose a class and enter a fee category for each class/category rule.');
        configuredRules.push({ scope: 'class_category', classId: draft.classId, category: draft.category.trim(), minimumPaidPercent });
      }
    }
    return configuredRules;
  }

  async function savePolicy(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await saveResultGatingPolicy(policyPayload());
      setNotice('Result-gating policy saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save result-gating policy');
    } finally {
      setSaving(false);
    }
  }

  async function grantException(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      await grantResultGatingException({ studentId, schoolYearId, term, reason: reason.trim() });
      setReason('');
      setNotice('Result exception granted and audit logged.');
      await load();
    } catch (grantError) {
      setError(grantError instanceof Error ? grantError.message : 'Unable to grant result exception');
    } finally {
      setSaving(false);
    }
  }

  async function revokeException(exception: ResultGateExceptionRecord) {
    setSaving(true); setError(''); setNotice('');
    try {
      await revokeResultGatingException(exception._id);
      setNotice('Result exception revoked and audit logged.');
      await load();
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : 'Unable to revoke result exception');
    } finally {
      setSaving(false);
    }
  }

  const studentLabel = (student: FinanceStudent) => `${student.userId.firstName} ${student.userId.lastName} · ${student.admissionNumber}`;

  return <section className="result-gating">
    <header className="result-gating-heading"><div><small>FINANCE / RESULT POLICY</small><h2>Result clearance settings</h2><p>No fee rule is assumed by the system. Set the school's threshold when its policy is approved.</p></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="gating-notice" role="status">{notice}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading result policy...</p> : <>
      <form className="gating-panel" onSubmit={savePolicy}>
        <header><small>POLICY</small><h3>Payment thresholds</h3></header>
        <p>Zero means OFF. A percentage applies to each applicable fee group. Precedence is class + category, class, category, then global.</p>
        <label>Global minimum paid (%)<input type="number" min="0" max="100" step="1" value={globalThreshold} onChange={(event) => setGlobalThreshold(event.target.value)} /><small>Set to 0 to disable the global rule.</small></label>
        <div className="gating-rules">
          {scopedRules.map((rule) => <div className="gating-rule" key={rule.id}>
            <label>Scope<select value={rule.scope} onChange={(event) => setScopedRules((current) => current.map((item) => item.id === rule.id ? { ...item, scope: event.target.value as ScopedRuleDraft['scope'] } : item))}><option value="class">Class</option><option value="category">Fee category</option><option value="class_category">Class + fee category</option></select></label>
            {(rule.scope === 'class' || rule.scope === 'class_category') && <label>Class<select value={rule.classId} onChange={(event) => setScopedRules((current) => current.map((item) => item.id === rule.id ? { ...item, classId: event.target.value } : item))}><option value="">Select class</option>{classes.map((schoolClass) => <option key={schoolClass._id} value={schoolClass._id}>{schoolClass.name}</option>)}</select></label>}
            {(rule.scope === 'category' || rule.scope === 'class_category') && <label>Fee category<input value={rule.category} onChange={(event) => setScopedRules((current) => current.map((item) => item.id === rule.id ? { ...item, category: event.target.value } : item))} placeholder="Use the category set on fee structures" /></label>}
            <label>Minimum paid (%)<input type="number" min="0" max="100" step="1" value={rule.minimumPaidPercent} onChange={(event) => setScopedRules((current) => current.map((item) => item.id === rule.id ? { ...item, minimumPaidPercent: event.target.value } : item))} /></label>
            <button type="button" onClick={() => setScopedRules((current) => current.filter((item) => item.id !== rule.id))}>Remove</button>
          </div>)}
        </div>
        <div className="gating-actions"><button type="button" onClick={addRule}>Add scoped rule</button><button className="primary" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save policy'}</button></div>
      </form>

      <form className="gating-panel" onSubmit={grantException}>
        <header><small>INDIVIDUAL EXCEPTION</small><h3>Grant result access</h3></header>
        <p>Exception is limited to one student, school year, and term. A reason is required and recorded in the audit log.</p>
        <div className="gating-exception-form">
          <label>Student<select value={studentId} onChange={(event) => setStudentId(event.target.value)} required><option value="">Select student</option>{students.map((student) => <option key={student._id} value={student._id}>{studentLabel(student)}</option>)}</select></label>
          <label>School year<select value={schoolYearId} onChange={(event) => { setSchoolYearId(event.target.value); setTerm(terms.find((item) => item.schoolYearId === event.target.value)?.name ?? ''); }} required><option value="">Select year</option>{years.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}</select></label>
          <label>Term<select value={term} onChange={(event) => setTerm(event.target.value)} required><option value="">Select term</option>{termsForYear.map((item) => <option key={item._id} value={item.name}>{item.name}</option>)}</select></label>
          <label className="gating-full">Reason<textarea value={reason} onChange={(event) => setReason(event.target.value)} minLength={5} maxLength={1000} required rows={3} /></label>
        </div>
        <button className="primary" type="submit" disabled={saving || !studentId || !schoolYearId || !term || reason.trim().length < 5}>{saving ? 'Saving...' : 'Grant exception'}</button>
      </form>

      <section className="gating-panel">
        <header><small>CONTROL LOG</small><h3>Student result exceptions</h3></header>
        <div className="gating-exceptions">{exceptions.map((exception) => <article key={exception._id}>
          <div><strong>{exception.studentId.userId.firstName} {exception.studentId.userId.lastName} · {exception.studentId.admissionNumber}</strong><small>{exception.schoolYearId.name} · {exception.term}</small><p>{exception.reason}</p><small>Granted by {exception.grantedBy.firstName} {exception.grantedBy.lastName} on {new Date(exception.createdAt).toLocaleString()}</small></div>
          {exception.revokedAt ? <span>Revoked {new Date(exception.revokedAt).toLocaleDateString()}</span> : <button type="button" disabled={saving} onClick={() => void revokeException(exception)}>Revoke</button>}
        </article>)}{!exceptions.length && <p className="muted">No student exceptions have been created.</p>}</div>
      </section>
    </>}
  </section>;
}
