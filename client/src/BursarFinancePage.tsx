import {FeeEditor} from './FeeEditor';
import {planTechnology} from './planTechnology';
import {TechnologyPending} from './TechnologyPending';
import {Bulletin,InvoiceDesk,ngn,Receipt} from './FinanceDesk';
import {DuePicker,FeeNotice} from './FeeDates';
import {deadline,feeDate} from './fee-dates';
import {FeePlanner} from './FeePlanner';
import { classLabel } from './class-groups';
import { ClassOptions } from './ClassOptions';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { createBulkFinanceInvoices, createFeeStructure, createFinanceInvoice, currentSchoolSettings, financeInvoiceOptions, financeInvoices, financeLedger, reviewFinanceInvoice, reviewOfflinePayment, type FeeStructureRecord, type FinanceClass, type FinanceInvoice, type InvoiceOptionEnrollment, type PaymentTransaction, type SchoolSettings, type SchoolTerm } from './api';
import { subscribeToFinanceDataChanges } from './finance-sync';
import { InvoicePrintDocument, type InvoicePrintData } from './InvoicePrintDocument';
import type { FinancePermissions } from './finance-permissions';
import './bursar-finance.css';

type FinanceView = 'fees' | 'invoices' | 'payments' | 'newsletter';
type FeeItemDraft = { name: string; amount: string };

const money = (amount: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);

export function BursarFinancePage({ direct, view, canManageFinance, canCreateInvoices, canApproveInvoices, canApprovePayments }: { view: FinanceView; direct:boolean } & FinancePermissions) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const studentFilterId = searchParams.get('studentId') ?? '';
  const requestedInvoiceId = searchParams.get('invoiceId') ?? '';
  const [classes, setClasses] = useState<FinanceClass[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [invoiceEnrollments, setInvoiceEnrollments] = useState<InvoiceOptionEnrollment[]>([]);
  const [technology, setTechnology] = useState<import('./api').TechnologyFee>();
  const [gaps,setGaps]=useState<import('./api').MissingTechnology>();
  const [supplements,setSupplements]=useState<FeeStructureRecord[]>([]);
  const [fees, setFees] = useState<FeeStructureRecord[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [payments, setPayments] = useState<PaymentTransaction[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [printInvoice, setPrintInvoice] = useState<InvoicePrintData | null>(null);
  const [schoolYearId, setSchoolYearId] = useState('');
  const [classId, setClassId] = useState('');
  const [termId, setTermId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [feeStructureId, setFeeStructureId] = useState('');
  const [offlineInvoiceId, setOfflineInvoiceId] = useState('');
  const [receipt,openReceipt]=useState<FinanceInvoice>();
  const [feeName, setFeeName] = useState('');
  const [feeCategory, setFeeCategory] = useState('General');
  const [dateOverride, setDateOverride] = useState<{id:string;value:string}>();
  const feeTerm=terms.find(t=>t._id===termId);
  const dueDate=dateOverride?.id===termId?dateOverride.value:deadline(feeTerm?.startsAt);
  const [items, setItems] = useState<FeeItemDraft[]>([{ name: '', amount: '' }]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const revision=useRef(0);
  async function loadData(quiet = false) {
    const version=++revision.current;
    if (!quiet) setLoading(true);
    try {
      const [optionData, invoiceData, paymentData, settingsData] = await Promise.all([financeInvoiceOptions(), financeInvoices(), financeLedger(), currentSchoolSettings()]);
      if(version!==revision.current)return;
      setError('');
      setClasses(optionData.classes);
      setTerms(optionData.terms);
      setInvoiceEnrollments(optionData.enrollments);
      setTechnology(optionData.technologyFee);
      setFees(optionData.feeStructures);
      setSupplements(optionData.supplements??[]);
      setGaps(invoiceData.technologyBalances);
      setInvoices(invoiceData.invoices);
      setPayments(paymentData.payments);
      setSchoolSettings(settingsData.settings);
      setHasLoaded(true);
      const query = new URLSearchParams(window.location.search);
      const requested = view === 'fees' && optionData.classes.find(c=>c._id===query.get('group'));
      const requestedTerm = requested && optionData.terms.find(t=>t.schoolYearId===requested.schoolYearId._id && t._id===query.get('term'));
      const activeClass = requested || optionData.classes.find((item) => item.schoolYearId.status === 'active') || optionData.classes[0];
      setSchoolYearId((current) => current || activeClass?.schoolYearId._id || '');
      setClassId((current) => current || activeClass?._id || '');
      setTermId((current) => current || (requestedTerm && requestedTerm._id) || optionData.terms.find((term) => term.schoolYearId === (activeClass?.schoolYearId._id ?? ''))?._id || '');
    } catch (loadError) {
      if(version!==revision.current)return;
      setError(loadError instanceof Error ? loadError.message : 'Unable to load finance records');
    } finally {
      if(version===revision.current)setLoading(false);
    }
  }

  useEffect(() => { void loadData(); }, []);
  useEffect(() => {
    const refresh = () => { void loadData(true); };
    const unsubscribe = subscribeToFinanceDataChanges(refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { unsubscribe(); window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!printInvoice) return;
    const timer = window.setTimeout(() => {
      window.print();
      setPrintInvoice(null);
    }, 50);
    return () => window.clearTimeout(timer);
  }, [printInvoice]);

  const years = [...new Map(classes.map((item) => [item.schoolYearId._id, item.schoolYearId])).values()];
  const classesForYear = classes.filter((item) => item.schoolYearId._id === schoolYearId);
  const termsForYear = terms.filter((item) => item.schoolYearId === schoolYearId);
  const selectedFee = fees.find((fee) => fee._id === feeStructureId&&(!searchParams.get('register')||fee.classId._id===searchParams.get('register'))&&(!searchParams.get('period')||fee.termId?._id===searchParams.get('period')));
  const studentsForSelectedFee = selectedFee
    ? invoiceEnrollments.filter((enrollment) =>
      enrollment.classId._id === selectedFee.classId._id
      && enrollment.schoolYearId._id === selectedFee.schoolYearId._id
      && enrollment.termId._id === selectedFee.termId?._id
    )
    : [];
  const studentsMissingInvoice = selectedFee
    ? studentsForSelectedFee.filter((enrollment) => !invoices.some((invoice) =>
      invoice.studentId?._id === enrollment.studentId._id
      && invoice.feeStructureId?._id === selectedFee._id
    ))
    : [];
  const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const [find,search]=useState('');
  const [paymentLimit,more]=useState(40);
  const group=searchParams.get('register')||'';
  const period=searchParams.get('period')||'';
  const missing=new Set(gaps?.invoiceIds);
  const feeMap=new Map([...fees,...supplements].map(f=>[f._id,f]));
  const invoiceMap=new Map(invoices.map(i=>[i._id,i]));
  const groupFor=(i:FinanceInvoice)=>feeMap.get(i.feeStructureId?._id)?.classId?._id||i.studentId?.classId?._id;
  const byPeriod=invoices.filter(i=>i.studentId?.userId&&i.feeStructureId&&(!studentFilterId||i.studentId._id===studentFilterId)&&(!period||feeMap.get(i.feeStructureId._id)?.termId?._id===period));
  const counts=new Map<string,{paid:number;total:number}>();
  for(const i of byPeriod){
    const key=groupFor(i);
    if(!key||i.approvalStatus==='rejected')continue;
    const n=counts.get(key)??{paid:0,total:0};n.total++;if(i.balance===0&&!missing.has(i._id))n.paid++;counts.set(key,n);
  }
  const matches=(student:FinanceInvoice['studentId']|null)=>!find.trim()||[student?.userId?.firstName,student?.userId?.lastName,student?.admissionNumber].join(' ').toLowerCase().includes(find.trim().toLowerCase());
  const visibleInvoices=byPeriod.filter(i=>(!group||groupFor(i)===group)&&matches(i.studentId));
  const missingRows=visibleInvoices.filter(i=>missing.has(i._id));
  const billedStudents=new Set(visibleInvoices.filter(i=>i.approvalStatus!=='rejected').map(i=>i.studentId._id));
  const unbilled=group&&period?invoiceEnrollments.filter(e=>e.classId?._id===group&&e.termId?._id===period&&(!studentFilterId||e.studentId._id===studentFilterId)&&matches(e.studentId)&&!billedStudents.has(e.studentId._id)):[];
  const awaiting=new Set(payments.filter(p=>p.approvalStatus==='pending').map(p=>p.invoiceId?._id));
  const allowed=new Set(visibleInvoices.map(i=>i._id));
  const visiblePayments=payments.filter(p=>(!studentFilterId||p.studentId?._id===studentFilterId)&&matches(p.studentId)&&(!(group||period)||allowed.has(p.invoiceId?._id||'')));
  function scope(key:string,value:string){
    const q=new URLSearchParams(location.search);
    q.delete('invoiceId');setOfflineInvoiceId('');setFeeStructureId('');more(40);
    if(value)q.set(key,value);else q.delete(key);
    if(key==='period'&&value&&classes.find(c=>c._id===group)?.schoolYearId._id!==terms.find(t=>t._id===value)?.schoolYearId)q.delete('register');
    navigate({pathname:location.pathname,search:q.toString()},{replace:true});
  }
  const contextStudent = invoiceEnrollments.find((enrollment) => enrollment.studentId._id === studentFilterId)?.studentId
    ?? visibleInvoices[0]?.studentId
    ?? visiblePayments[0]?.studentId;
  const basePath = location.pathname.startsWith('/bursar') ? '/bursar' : '/admin/finance';

  useEffect(() => {
    if (studentFilterId && invoiceEnrollments.some((enrollment) => enrollment.studentId._id === studentFilterId)) {
      setStudentId(studentFilterId);
    }
  }, [studentFilterId, invoiceEnrollments]);
  useEffect(() => {
    if (!requestedInvoiceId || !hasLoaded) return;
    const invoice = invoices.find((item) => item._id === requestedInvoiceId&&(!studentFilterId||item.studentId?._id===studentFilterId));
    if (!invoice) {
      setError('The selected invoice is not available in this finance view.');
      return;
    }
    if ((invoice.approvalStatus ?? 'approved') !== 'approved' || invoice.balance <= 0) {
      setError('Only approved invoices with an outstanding balance can receive a payment.');
      return;
    }
    setOfflineInvoiceId(invoice._id);
  }, [requestedInvoiceId, hasLoaded, invoices, studentFilterId]);

  async function submitFee(event: React.FormEvent) {
    event.preventDefault();
    if (!canManageFinance || !schoolYearId || !termId || !classId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createFeeStructure({
        name: feeName.trim(), category: feeCategory.trim(), schoolYearId, termId, classId,
        items: items.map((item) => ({ name: item.name.trim(), amount: Number(item.amount) })),
        dueDate: new Date(`${dueDate}T23:59:59+01:00`).toISOString()
      });
      setNotice('Term fee structure created.');
      setFeeName('');
      setFeeCategory('General');
      setItems([{ name: '', amount: '' }]);
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to create fee structure');
    } finally {
      setSaving(false);
    }
  }

  async function submitInvoice(event: React.FormEvent) {
    event.preventDefault();
    if (!canCreateInvoices || !studentId || !feeStructureId || !selectedFee) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await createFinanceInvoice(studentId, feeStructureId);
      setNotice('Invoice submitted for approval.');
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to create invoice');
    } finally {
      setSaving(false);
    }
  }

  async function submitBulkInvoices() {
    if (!canCreateInvoices || !feeStructureId || !selectedFee || !studentsMissingInvoice.length) return;
    const confirmed = window.confirm(
      `Generate invoices from "${selectedFee.name}" for ${studentsMissingInvoice.length} enrolled student${studentsMissingInvoice.length === 1 ? '' : 's'} who do not already have one? Existing invoices will not be changed.`
    );
    if (!confirmed) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await createBulkFinanceInvoices(feeStructureId);
      setNotice(`${result.createdCount} invoice${result.createdCount === 1 ? '' : 's'} submitted for approval; ${result.skippedCount} already existed and were left unchanged.`);
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to generate class invoices');
    } finally {
      setSaving(false);
    }
  }

  async function reviewInvoice(invoiceId: string, status: 'approved' | 'rejected') {
    if (!canApproveInvoices) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await reviewFinanceInvoice(invoiceId, status);
      setNotice(`Invoice ${status}.`);
      await loadData();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : `Unable to ${status} invoice`);
    } finally {
      setSaving(false);
    }
  }

  async function reviewPayment(paymentId: string, status: 'approved' | 'rejected') {
    if (!canApprovePayments) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await reviewOfflinePayment(paymentId, status);
      setNotice(`Offline payment ${status}.`);
      await loadData();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : `Unable to ${status} payment`);
    } finally {
      setSaving(false);
    }
  }

  const [feeQuery, searchFees] = useState('');
  const [feeLimit, showFees] = useState(20);
  const planned = planTechnology(fees,technology);
  const additional = fees.some(f=>f.classId._id===classId && f.schoolYearId._id===schoolYearId && f.termId && (technology?.frequency==='session'||f.termId._id===termId));
  const fixedFee = additional ? 0 : technology?.amount??0;
  const [editing,editFees]=useState<{rows:FeeStructureRecord[],remove:boolean}>();
  const [picked,pick]=useState<string[]>([]);
  const editable=canManageFinance&&canApproveInvoices&&!localStorage.getItem('sapienza.officeMode');
  const matchingFees = fees.filter(f=>[f.name,f.category,f.classId?.name,f.classId?.section,f.classId?.level,f.schoolYearId?.name,f.termId?.name,...f.items.map(i=>i.name)].join(' ').toLowerCase().includes(feeQuery.trim().toLowerCase()));
  const title = view==='newsletter'?'Fee newsletter':view === 'fees' ? 'Fee structures' : view === 'invoices' ? 'Invoices' : 'Payment status';
  const confirmedAmount = visiblePayments.filter((payment) => payment.status === 'successful').reduce((sum, payment) => sum + payment.amount, 0);


  return <section className="bursar-workspace">
    <div className="bursar-heading"><div><small>FINANCE OFFICE</small><h2>{title}</h2></div><button type="button" onClick={() => void loadData()} disabled={loading}>Refresh</button></div>
    <nav className="bursar-view-tabs" aria-label="Finance workspaces">{([
      ['fees', 'Fee structures'],
      ['invoices', 'Invoices'],
      ['payments', 'Payments'],['newsletter','Fee newsletter']
    ] as const).map(([route, label]) => <Link key={route} to={{ pathname: `${basePath}/${route}`, search: location.search }} className={view === route ? 'active' : ''} aria-current={view === route ? 'page' : undefined}>{label}</Link>)}{basePath === "/admin/finance" && canManageFinance && !localStorage.getItem("sapienza.officeMode") && <Link to="/admin/finance/remittances">Remittances</Link>}</nav>
    {studentFilterId && <p className="bursar-student-context" role="status">Showing records for {contextStudent ? `${contextStudent.userId.firstName} ${contextStudent.userId.lastName}` : 'the selected student'} · <Link to={location.pathname}>Clear student filter</Link></p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="bursar-notice" role="status">{notice}</p>}
    {loading && !hasLoaded ? <p className="muted" aria-live="polite">Loading finance records...</p>
      : error && !hasLoaded ? <p className="muted" role="status">Finance records could not be loaded, so this list is not being shown as empty. Resolve the error above and refresh.</p>
        : <>
      {view==='newsletter'&&<Bulletin school={schoolSettings?.schoolName||'School'} fees={fees} technology={technology}/>}
      {(view==='fees'||view==='newsletter')&&<p className="fd-policy">{technology?<><strong>Technology fee · {ngn(technology.amount)} per {technology.frequency}</strong> · Included in school fees. Extra charges do not repeat the fee.</>:<><strong>No active technology fee.</strong> The platform owner can activate it under Financial agreement for this school.</>}</p>}
      {(view==='invoices'||view==='payments')&&<>
      <div className="fd-filters">
        <label>Session and term<select value={period} onChange={e=>scope('period',e.target.value)}><option value="">All terms</option>{terms.map(t=><option key={t._id} value={t._id}>{years.find(y=>y._id===t.schoolYearId)?.name} · {t.name}</option>)}</select></label>
        <label>Class · paid invoices<select value={group} onChange={e=>scope('register',e.target.value)}><option value="">All classes</option>{classes.filter(c=>!period||c.schoolYearId._id===terms.find(t=>t._id===period)?.schoolYearId).sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true})).map(c=>{
          const n=counts.get(c._id);
          return <option key={c._id} value={c._id}>{c.name} · {c.schoolYearId.name} · {n?n.paid+'/'+n.total+' paid':'No invoices'}</option>
        })}</select></label>
        <label>Find student<input type="search" value={find} placeholder="Name or admission number" onChange={e=>{search(e.target.value);setOfflineInvoiceId('');setFeeStructureId('');more(40)}}/></label>
      </div>
      {gaps&&<TechnologyPending policy={gaps} rows={missingRows} canIssue={canManageFinance&&canApproveInvoices&&!localStorage.getItem('sapienza.officeMode')} refresh={()=>loadData(true)}/>}
      {unbilled.length>0&&<details className="fd-recovery"><summary>{unbilled.length} enrolled without a pending or approved invoice</summary>
        {unbilled.map(e=><p key={e._id}>{e.studentId.userId.firstName} {e.studentId.userId.lastName} · {e.studentId.admissionNumber}</p>)}
      </details>}
      {view==='invoices'&&<FeeNotice invoices={visibleInvoices.filter(i=>i.approvalStatus!=='rejected')}/>}
      </>}
      {view === 'fees' && <>
        {canManageFinance && <FeePlanner classes={classes} terms={terms} fees={fees} technology={technology} initial={schoolYearId} refresh={()=>loadData(true)}/>}
        <details hidden={!canManageFinance} open={!!searchParams.get("group")}><summary>Create one fee structure for a single class</summary>
        {canManageFinance && <form className="bursar-form" onSubmit={submitFee}>
          <header><small>FEE SETUP</small><h3>Create a fee structure</h3><p>Each additional structure can generate another invoice for every new enrolment in this class and term. Check saved fees first.</p></header>
          <div className="bursar-form-grid">
            <label>Fee schedule name<input value={feeName} onChange={(event) => setFeeName(event.target.value)} required /></label>
            <label>Fee category<input value={feeCategory} onChange={(event) => setFeeCategory(event.target.value)} placeholder="e.g. Tuition, PTA levy" required /></label>
            <label>School year<select value={schoolYearId} onChange={(event) => { const nextYearId = event.target.value; setSchoolYearId(nextYearId); setClassId(classes.find((item) => item.schoolYearId._id === nextYearId)?._id ?? ''); setTermId(terms.find((item) => item.schoolYearId === nextYearId)?._id ?? ''); }} required><option value="">Select year</option>{years.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}</select></label>
            <label>Class<select value={classId} onChange={(event) => setClassId(event.target.value)} required><option value="">Select class</option><ClassOptions classes={classesForYear} /></select></label>
            <label>Term<select value={termId} onChange={(event) => setTermId(event.target.value)} required><option value="">Select term</option>{termsForYear.map((term) => <option key={term._id} value={term._id}>{term.name}</option>)}</select></label>
            {feeTerm&&<DuePicker key={termId} term={feeTerm} value={dueDate} change={value=>setDateOverride({id:termId,value})}/>}
          </div>
          <div className="bursar-items-heading"><strong>Charge items</strong><button type="button" onClick={() => setItems((current) => [...current, { name: '', amount: '' }])}>Add item</button></div>
          <div className="bursar-items">{items.map((item, index) => <div className="bursar-item-row" key={index}><label>Item name<input value={item.name} onChange={(event) => setItems((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, name: event.target.value } : entry))} required /></label><label>Amount<input type="number" min="0" step="0.01" value={item.amount} onChange={(event) => setItems((current) => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, amount: event.target.value } : entry))} required /></label><button type="button" aria-label={`Remove ${item.name || 'charge item'}`} disabled={items.length === 1} onClick={() => setItems((current) => current.filter((_, entryIndex) => entryIndex !== index))}>Remove</button></div>)}</div>
          {technology && <div className="bursar-context-note"><strong>Technology fee · {ngn(technology.amount)} per {technology.frequency}</strong><br/>{additional?'Already included in the class plan.':'Included automatically for each student.'}</div>}
          <div className="bursar-form-footer"><strong>Total per student · {ngn(total+fixedFee)}</strong><button className="primary" type="submit" disabled={saving || !classId || !termId || !dueDate}>{saving ? 'Saving...' : 'Create term fee structure'}</button></div>
        </form>}
        </details><h3>Saved fee structures ({matchingFees.length})</h3>
        <input className="fp-search" type="search" aria-label="Search fee structures" placeholder="Search by class, session, term or item" value={feeQuery} onChange={e=>{pick([]);searchFees(e.target.value);showFees(20)}} />
        {editable&&matchingFees.length>0&&<div className="fe-buttons">
          <button onClick={()=>pick(matchingFees.filter(f=>f.schoolYearId.status!=='closed').slice(0,500).map(f=>f._id))}>Select matching structures (up to 500)</button>
          {!!picked.length&&<><button onClick={()=>pick([])}>Clear selection</button><button className="fe-delete" onClick={()=>editFees({rows:fees.filter(f=>picked.includes(f._id)),remove:true})}>Delete selected ({picked.length})</button></>}
        </div>}
        {editing&&<FeeEditor {...editing} technology={planned.get(editing.rows[0]._id)??0} close={()=>editFees(undefined)} done={msg=>{editFees(undefined);pick([]);setNotice(msg);setFeeStructureId('');void loadData(true)}}/>}
        {feeQuery&&!matchingFees.length&&<p>No matching fee structures.</p>}
        <div className="bursar-table-wrap"><table className="bursar-table"><thead><tr><th>Fee structure</th><th>Category</th><th>School year</th><th>Term</th><th>Class</th><th>Due date</th><th>School charges</th><th>Technology fee</th><th>Total per student</th></tr></thead><tbody>{matchingFees.slice(0,feeLimit).map((fee) => <tr key={fee._id}><td><strong>{fee.name}</strong>{editable&&fee.schoolYearId.status!=='closed'&&<div className="fe-buttons">
        <input type="checkbox" aria-label={'Select '+fee.name+' '+fee.classId.name} style={{width:18}} checked={picked.includes(fee._id)} disabled={picked.length>=500&&!picked.includes(fee._id)} onChange={e=>pick(e.target.checked?[...picked,fee._id]:picked.filter(id=>id!==fee._id))}/>
        <button onClick={()=>editFees({rows:[fee],remove:false})}>Edit</button>
        <button className="fe-delete" onClick={()=>editFees({rows:[fee],remove:true})}>Delete</button></div>}<small>{fee.items.map((item) => `${item.name}: ${money(item.amount)}`).join(' · ')}</small></td><td>{fee.category || 'General'}</td><td>{fee.schoolYearId.name}</td><td>{fee.termId?.name ?? 'Legacy'}</td><td>{classLabel(fee.classId)}</td><td>{feeDate(fee.dueDate)}</td><td>{ngn(fee.totalAmount)}</td><td>{planned.has(fee._id)?ngn(planned.get(fee._id)!):technology&&fee.termId?'Included elsewhere':'—'}</td><td><strong>{ngn(fee.totalAmount+(planned.get(fee._id)??0))}</strong></td></tr>)}</tbody></table>{fees.length === 0 && <p className="muted">No fee structures created yet. Student invoices appear separately under Invoices.</p>}</div>
        {matchingFees.length>feeLimit&&<button onClick={()=>showFees(feeLimit+20)}>Load more ({matchingFees.length-feeLimit} remaining)</button>}
          </>}
      {view === 'invoices' && <>
        {!technology&&<small>No active technology fee. New invoices will only include school charges.</small>}
        {canCreateInvoices && <details className="fd-recovery"><summary>Generate missing invoices</summary><form className="bursar-form bursar-invoice-form" onSubmit={submitInvoice}>
          <header><small>BILLING</small><h3>Automatic enrollment billing</h3><p>New enrollments generate invoices from the matching class, school year, and term fee structure. Use this recovery workflow only for existing enrollments that are missing an invoice.</p></header>
        {technology && <div className="bursar-context-note"><strong>Technology fee · ₦{money(technology.amount)}</strong><br />Included once per student per {technology.frequency}. {selectedFee && <>Plan total · {ngn(selectedFee.totalAmount+(planned.get(selectedFee._id)??0))}. Additional invoices do not repeat the fee.</>}</div>}
          <label>Term fee structure<select value={feeStructureId} onChange={(event) => { setFeeStructureId(event.target.value); setStudentId(''); }} required><option value="">Select fee structure</option>{fees.filter((fee) => fee.termId&&(!group||fee.classId._id===group)&&(!period||fee.termId._id===period)).map((fee) => <option key={fee._id} value={fee._id}>{fee.name} · {fee.schoolYearId.name} · {classLabel(fee.classId)} · {fee.termId?.name} · {money(fee.totalAmount)}</option>)}</select></label>
          <label>Student (manual fallback)<select value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select a student</option>{studentsForSelectedFee.map((enrollment) => <option key={enrollment.studentId._id} value={enrollment.studentId._id}>{enrollment.studentId.userId.firstName} {enrollment.studentId.userId.lastName} · {enrollment.studentId.admissionNumber}</option>)}</select></label>
          <p className="bursar-context-note" role="status">{selectedFee ? `${studentsMissingInvoice.length} of ${studentsForSelectedFee.length} active students in this class, school year, and term are missing this invoice.` : 'Select a fee structure to preview missing invoices.'}</p>
          <div className="invoice-actions">
            <button type="button" className="primary" onClick={() => void submitBulkInvoices()} disabled={saving || !feeStructureId || !studentsMissingInvoice.length}>{saving ? 'Generating...' : `Generate ${studentsMissingInvoice.length} missing invoice${studentsMissingInvoice.length === 1 ? '' : 's'}`}</button>
            <button type="submit" disabled={saving || !feeStructureId || !studentId || !studentsMissingInvoice.some((enrollment) => enrollment.studentId._id === studentId)}>{saving ? 'Submitting...' : 'Create one missing invoice'}</button>
          </div>
        </form></details>}
        <InvoiceDesk missing={missing} amount={gaps?.amount??0} invoices={visibleInvoices} payments={payments} fees={feeMap} manage={canManageFinance}
          direct={direct&&canApproveInvoices&&canApprovePayments} busy={saving}
          complete={msg=>{setNotice(msg);void loadData(true)}} refresh={()=>void loadData(true)}
          review={canApproveInvoices?reviewInvoice:undefined} reviewPayment={canApprovePayments?reviewPayment:undefined}
          print={(invoice) => setPrintInvoice({
          invoiceNumber: invoice._id,
          studentName: `${invoice.studentId.userId.firstName} ${invoice.studentId.userId.lastName}`,
          admissionNumber: invoice.studentId.admissionNumber,
          className: feeMap.get(invoice.feeStructureId._id)?.classId?.name??invoice.studentId.classId?.name,
          feeName: invoice.feeStructureId.name,
          dueDate: invoice.dueDate,
          technologyFee: invoice.technologyFee, amount: invoice.amount,
          amountPaid: invoice.amountPaid,
          balance: invoice.balance
        })} />
      </>}
      {view === 'payments' && <>
        <div className="bursar-summary"><div><small>CONFIRMED RECEIPTS</small><strong>{money(confirmedAmount)}</strong></div><div><small>OUTSTANDING</small><strong>{money(missingRows.length*(gaps?.amount??0)+visibleInvoices.filter(i=>i.approvalStatus!=='rejected').reduce((sum, invoice) => sum + invoice.balance, 0))}</strong></div><div><small>TRANSACTIONS</small><strong>{visiblePayments.length}</strong></div></div>
        {!canManageFinance && <p className="bursar-context-note" role="status">Recording offline payments requires finance management access.</p>}
        {canManageFinance && <form className="fd-filters" onSubmit={event=>{
          event.preventDefault();openReceipt(visibleInvoices.find(i=>i._id===offlineInvoiceId));
        }}>
          <label>Approved invoice<select value={offlineInvoiceId} onChange={(event) => setOfflineInvoiceId(event.target.value)} required><option value="">Select invoice</option>{visibleInvoices.filter((invoice) => (!invoice.approvalStatus || invoice.approvalStatus === 'approved') && invoice.balance > 0&&!awaiting.has(invoice._id)).map((invoice) => <option key={invoice._id} value={invoice._id}>{invoice.studentId.userId.firstName} {invoice.studentId.userId.lastName} · {invoice.feeStructureId.name} · balance {money(invoice.balance)}</option>)}</select></label>
          <div className="fd-tabs"><button className="fd-main" disabled={saving||awaiting.has(offlineInvoiceId)||!visibleInvoices.some(i=>i._id===offlineInvoiceId&&i.balance>0&&i.approvalStatus==='approved')}>Record payment</button></div>
        </form>}
        {receipt&&<Receipt bill={receipt} close={()=>openReceipt(undefined)} direct={direct&&canApproveInvoices&&canApprovePayments} refresh={()=>void loadData(true)} finish={msg=>{
          setNotice(msg);openReceipt(undefined);setOfflineInvoiceId('');
          const query=new URLSearchParams(location.search);query.delete('invoiceId');
          navigate({pathname:location.pathname,search:query.toString()},{replace:true});void loadData(true);
        }}/>}
        {!canApprovePayments && visiblePayments.some((payment) => payment.approvalStatus === 'pending') && <p className="bursar-context-note" role="status">There are offline payments awaiting review. Approving or rejecting them requires finance payment approval access.</p>}
        <PaymentTable missing={missing} amount={gaps?.amount??0} invoiceMap={invoiceMap} fees={feeMap} payments={visiblePayments.slice(0,paymentLimit)} onReview={canApprovePayments ? (paymentId, status) => void reviewPayment(paymentId, status) : undefined} />
        {visiblePayments.length>paymentLimit&&<button onClick={()=>more(paymentLimit+40)}>Show more payments</button>}
      </>}
    </>}
    {printInvoice && schoolSettings && <InvoicePrintDocument invoice={printInvoice} settings={schoolSettings} />}
  </section>;
}

function PaymentTable({missing,amount,invoiceMap,fees,payments,onReview}: {missing:Set<string>;amount:number;invoiceMap:Map<string,FinanceInvoice>;fees:Map<string,FeeStructureRecord>;payments: PaymentTransaction[]; onReview?: (paymentId: string, status: 'approved' | 'rejected') => void }) {
  function balance(payment:PaymentTransaction){
    const ref=payment.invoiceId;
    if(!ref)return null;
    const bill=invoiceMap.get(ref._id);
    const extra=missing.has(ref._id)?amount:0;
    const left=(bill?.balance??ref.balance)+extra;
    return <small>{left>0?'Outstanding '+ngn(left):'Paid in full'}{extra>0?' · Technology fee pending '+ngn(extra):bill?.technologyFee?' · Includes '+ngn(bill.technologyFee)+' technology fee':''}</small>;
  }
  return <div className="bursar-table-wrap"><table className="bursar-table payment-table"><thead><tr><th>Transaction</th><th>Student</th><th>Class</th><th>Fee / invoice</th><th>Provider</th><th>Amount</th><th>Recorded</th><th>Status</th>{onReview && <th>Review</th>}</tr></thead><tbody>{payments.map((payment) => <tr key={payment._id}><td><strong>{payment.transactionReference}</strong><small>{payment.paidAt ? `Confirmed ${new Date(payment.paidAt).toLocaleString()}` : `Created ${new Date(payment.createdAt).toLocaleString()}`}</small></td><td>{payment.studentId ? <><strong>{payment.studentId.userId.firstName} {payment.studentId.userId.lastName}</strong><small>{payment.studentId.admissionNumber}</small></> : 'Student record unavailable'}</td><td>{fees.get(invoiceMap.get(payment.invoiceId?._id||'')?.feeStructureId?._id||'')?.classId?.name||payment.studentId?.classId?.name||'—'}</td><td>{payment.invoiceId?.feeStructureId?.name ?? 'Invoice unavailable'}{balance(payment)}</td><td>{payment.provider}</td><td>{money(payment.amount)}</td><td>{new Date(payment.createdAt).toLocaleDateString()}</td><td><span className={`invoice-status status-${payment.status}`}>{payment.approvalStatus === 'pending' ? 'awaiting approval' : payment.status}</span></td>{onReview && <td>{payment.approvalStatus === 'pending' && <div className="invoice-actions"><button type="button" onClick={() => onReview(payment._id, 'approved')}>Approve</button><button type="button" onClick={() => onReview(payment._id, 'rejected')}>Reject</button></div>}</td>}</tr>)}</tbody></table>{payments.length === 0 && <p className="muted">No payment transactions have been recorded.</p>}</div>;
}
