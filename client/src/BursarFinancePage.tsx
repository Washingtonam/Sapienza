import {DuePicker,FeeNotice} from './FeeDates';
import {deadline,feeDate} from './fee-dates';
import {FeePlanner} from './FeePlanner';
import { classLabel } from './class-groups';
import { ClassOptions } from './ClassOptions';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { createBulkFinanceInvoices, createFeeStructure, createFinanceInvoice, currentSchoolSettings, financeInvoiceOptions, financeInvoices, financePayments, recordOfflinePayment, reviewFinanceInvoice, reviewOfflinePayment, type FeeStructureRecord, type FinanceClass, type FinanceInvoice, type InvoiceOptionEnrollment, type PaymentTransaction, type SchoolSettings, type SchoolTerm } from './api';
import { subscribeToFinanceDataChanges } from './finance-sync';
import { InvoicePrintDocument, type InvoicePrintData } from './InvoicePrintDocument';
import type { FinancePermissions } from './finance-permissions';
import './bursar-finance.css';

type FinanceView = 'fees' | 'invoices' | 'payments';
type FeeItemDraft = { name: string; amount: string };

const money = (amount: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);

export function BursarFinancePage({ view, canManageFinance, canCreateInvoices, canApproveInvoices, canApprovePayments }: { view: FinanceView } & FinancePermissions) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const studentFilterId = searchParams.get('studentId') ?? '';
  const requestedInvoiceId = searchParams.get('invoiceId') ?? '';
  const [classes, setClasses] = useState<FinanceClass[]>([]);
  const [terms, setTerms] = useState<SchoolTerm[]>([]);
  const [invoiceEnrollments, setInvoiceEnrollments] = useState<InvoiceOptionEnrollment[]>([]);
  const [technology, setTechnology] = useState<import('./api').TechnologyFee>();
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
  const [offlineAmount, setOfflineAmount] = useState('');
  const [offlineProvider, setOfflineProvider] = useState<'cash' | 'bank_transfer' | 'other'>('cash');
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

  async function loadData(quiet = false) {
    if (!quiet) setLoading(true);
    try {
      const [optionData, invoiceData, paymentData, settingsData] = await Promise.all([financeInvoiceOptions(), financeInvoices(), financePayments(), currentSchoolSettings()]);
      setError('');
      setClasses(optionData.classes);
      setTerms(optionData.terms);
      setInvoiceEnrollments(optionData.enrollments);
      setTechnology(optionData.technologyFee);
      setFees(optionData.feeStructures);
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
      setError(loadError instanceof Error ? loadError.message : 'Unable to load finance records');
    } finally {
      if (!quiet) setLoading(false);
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
  const selectedFee = fees.find((fee) => fee._id === feeStructureId);
  const studentsForSelectedFee = selectedFee
    ? invoiceEnrollments.filter((enrollment) =>
      enrollment.classId._id === selectedFee.classId._id
      && enrollment.schoolYearId._id === selectedFee.schoolYearId._id
      && enrollment.termId._id === selectedFee.termId?._id
    )
    : [];
  const studentsMissingInvoice = selectedFee
    ? studentsForSelectedFee.filter((enrollment) => !invoices.some((invoice) =>
      invoice.studentId._id === enrollment.studentId._id
      && invoice.feeStructureId._id === selectedFee._id
    ))
    : [];
  const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const visibleInvoices = invoices.filter((invoice) => !studentFilterId || invoice.studentId._id === studentFilterId);
  const visiblePayments = payments.filter((payment) => !studentFilterId || payment.studentId?._id === studentFilterId);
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
    const invoice = visibleInvoices.find((item) => item._id === requestedInvoiceId);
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
    if (!canCreateInvoices || !studentId || !feeStructureId) return;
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

  async function submitOfflinePayment(event: React.FormEvent) {
    event.preventDefault();
    if (!canManageFinance || !offlineInvoiceId || !offlineAmount) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await recordOfflinePayment({ invoiceId: offlineInvoiceId, amount: Number(offlineAmount), provider: offlineProvider });
      setNotice('Offline payment recorded and submitted for approval.');
      setOfflineAmount('');
      setOfflineInvoiceId('');
      const query = new URLSearchParams(location.search);
      query.delete('invoiceId');
      navigate({ pathname: location.pathname, search: query.toString() ? `?${query.toString()}` : '' }, { replace: true });
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to record offline payment');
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
  const matchingFees = fees.filter(f=>[f.name,f.category,f.classId?.name,f.classId?.section,f.classId?.level,f.schoolYearId?.name,f.termId?.name,...f.items.map(i=>i.name)].join(' ').toLowerCase().includes(feeQuery.trim().toLowerCase()));
  const title = view === 'fees' ? 'Fee structures' : view === 'invoices' ? 'Invoices' : 'Payment status';
  const confirmedAmount = visiblePayments.filter((payment) => payment.status === 'successful').reduce((sum, payment) => sum + payment.amount, 0);
  const pendingInvoiceCount = visibleInvoices.filter((invoice) => invoice.approvalStatus === 'pending').length;

  return <section className="bursar-workspace">
    <div className="bursar-heading"><div><small>FINANCE OFFICE</small><h2>{title}</h2></div><button type="button" onClick={() => void loadData()} disabled={loading}>Refresh</button></div>
    <nav className="bursar-view-tabs" aria-label="Finance workspaces">{([
      ['fees', 'Fee structures'],
      ['invoices', 'Invoices'],
      ['payments', 'Payments']
    ] as const).map(([route, label]) => <Link key={route} to={{ pathname: `${basePath}/${route}`, search: location.search }} className={view === route ? 'active' : ''} aria-current={view === route ? 'page' : undefined}>{label}</Link>)}{basePath === "/admin/finance" && canManageFinance && !localStorage.getItem("sapienza.officeMode") && <Link to="/admin/finance/remittances">Remittances</Link>}</nav>
    {studentFilterId && <p className="bursar-student-context" role="status">Showing records for {contextStudent ? `${contextStudent.userId.firstName} ${contextStudent.userId.lastName}` : 'the selected student'} · <Link to={location.pathname}>Clear student filter</Link></p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="bursar-notice" role="status">{notice}</p>}
    {loading && !hasLoaded ? <p className="muted" aria-live="polite">Loading finance records...</p>
      : error && !hasLoaded ? <p className="muted" role="status">Finance records could not be loaded, so this list is not being shown as empty. Resolve the error above and refresh.</p>
        : <>
      {view !== 'payments' && <FeeNotice invoices={visibleInvoices}/>}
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
          {technology && <p className="bursar-context-note"><strong>Technology fee · ₦{money(technology.amount)} per {technology.frequency}</strong><br />Marthington adds this automatically to the first invoice for each student. Leave it out of the charge items above. Total with fee: ₦{money(total + technology.amount)}.</p>}
          <div className="bursar-form-footer"><strong>{technology ? 'School charges' : 'Total'}: {money(total)}</strong><button className="primary" type="submit" disabled={saving || !classId || !termId || !dueDate}>{saving ? 'Saving...' : 'Create term fee structure'}</button></div>
        </form>}
        </details><h3>Saved fee structures ({matchingFees.length})</h3>
        <input className="fp-search" type="search" aria-label="Search fee structures" placeholder="Search by class, session, term or item" value={feeQuery} onChange={e=>{searchFees(e.target.value);showFees(20)}} />
        {feeQuery&&!matchingFees.length&&<p>No matching fee structures.</p>}
        <div className="bursar-table-wrap"><table className="bursar-table"><thead><tr><th>Fee structure</th><th>Category</th><th>School year</th><th>Term</th><th>Class</th><th>Due date</th><th>Total</th></tr></thead><tbody>{matchingFees.slice(0,feeLimit).map((fee) => <tr key={fee._id}><td><strong>{fee.name}</strong><small>{fee.items.map((item) => `${item.name}: ${money(item.amount)}`).join(' · ')}</small></td><td>{fee.category || 'General'}</td><td>{fee.schoolYearId.name}</td><td>{fee.termId?.name ?? 'Legacy'}</td><td>{classLabel(fee.classId)}</td><td>{feeDate(fee.dueDate)}</td><td>{money(fee.totalAmount)}</td></tr>)}</tbody></table>{fees.length === 0 && <p className="muted">No fee structures created yet. Student invoices appear separately under Invoices.</p>}</div>
        {matchingFees.length>feeLimit&&<button onClick={()=>showFees(feeLimit+20)}>Load more ({matchingFees.length-feeLimit} remaining)</button>}
          </>}
      {view === 'invoices' && <>
        <p className="bursar-context-note">Invoices are student-specific bills linked to fee structures. Teacher submissions appear here for authorized Bursars and administrators, including while awaiting approval{pendingInvoiceCount ? ` (${pendingInvoiceCount} pending in this view)` : ''}.</p>
        {canCreateInvoices && <form className="bursar-form bursar-invoice-form" onSubmit={submitInvoice}>
          <header><small>BILLING</small><h3>Automatic enrollment billing</h3><p>New enrollments generate invoices from the matching class, school year, and term fee structure. Use this recovery workflow only for existing enrollments that are missing an invoice.</p></header>
        {technology && <div className="bursar-context-note"><strong>Technology fee · ₦{money(technology.amount)}</strong><br />Automatically added once per student per {technology.frequency}. Set by Marthington. {selectedFee && <>Total with fee: ₦{money(selectedFee.totalAmount + technology.amount)}. If already billed, only ₦{money(selectedFee.totalAmount)} applies.</>}</div>}
          <label>Term fee structure<select value={feeStructureId} onChange={(event) => { setFeeStructureId(event.target.value); setStudentId(''); }} required><option value="">Select fee structure</option>{fees.filter((fee) => fee.termId).map((fee) => <option key={fee._id} value={fee._id}>{fee.name} · {fee.schoolYearId.name} · {classLabel(fee.classId)} · {fee.termId?.name} · {money(fee.totalAmount)}</option>)}</select></label>
          <label>Student (manual fallback)<select value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select a student</option>{studentsForSelectedFee.map((enrollment) => <option key={enrollment.studentId._id} value={enrollment.studentId._id}>{enrollment.studentId.userId.firstName} {enrollment.studentId.userId.lastName} · {enrollment.studentId.admissionNumber}</option>)}</select></label>
          <p className="bursar-context-note" role="status">{selectedFee ? `${studentsMissingInvoice.length} of ${studentsForSelectedFee.length} active students in this class, school year, and term are missing this invoice.` : 'Select a fee structure to preview missing invoices.'}</p>
          <div className="invoice-actions">
            <button type="button" className="primary" onClick={() => void submitBulkInvoices()} disabled={saving || !feeStructureId || !studentsMissingInvoice.length}>{saving ? 'Generating...' : `Generate ${studentsMissingInvoice.length} missing invoice${studentsMissingInvoice.length === 1 ? '' : 's'}`}</button>
            <button type="submit" disabled={saving || !feeStructureId || !studentId || !studentsMissingInvoice.some((enrollment) => enrollment.studentId._id === studentId)}>{saving ? 'Submitting...' : 'Create one missing invoice'}</button>
          </div>
        </form>}
        <InvoiceTable invoices={visibleInvoices} showPayments onRecordPayment={canManageFinance ? (invoiceId) => {
          const query = new URLSearchParams(location.search);
          query.set('invoiceId', invoiceId);
          navigate({ pathname: `${basePath}/payments`, search: `?${query.toString()}` });
        } : undefined} onReview={canApproveInvoices ? (invoiceId, status) => void reviewInvoice(invoiceId, status) : undefined} onPrint={(invoice) => setPrintInvoice({
          invoiceNumber: invoice._id,
          studentName: `${invoice.studentId.userId.firstName} ${invoice.studentId.userId.lastName}`,
          admissionNumber: invoice.studentId.admissionNumber,
          className: invoice.studentId.classId?.name,
          feeName: invoice.feeStructureId.name,
          dueDate: invoice.dueDate,
          technologyFee: invoice.technologyFee, amount: invoice.amount,
          amountPaid: invoice.amountPaid,
          balance: invoice.balance
        })} />
      </>}
      {view === 'payments' && <>
        <div className="bursar-summary"><div><small>CONFIRMED RECEIPTS</small><strong>{money(confirmedAmount)}</strong></div><div><small>OUTSTANDING</small><strong>{money(visibleInvoices.reduce((sum, invoice) => sum + invoice.balance, 0))}</strong></div><div><small>TRANSACTIONS</small><strong>{visiblePayments.length}</strong></div></div>
        {!canManageFinance && <p className="bursar-context-note" role="status">Recording offline payments requires finance management access.</p>}
        {canManageFinance && <form className="bursar-form bursar-invoice-form" onSubmit={(event) => void submitOfflinePayment(event)}>
          <header><small>OFFLINE RECEIPT</small><h3>Record money received</h3><p>This records an offline payment. It does not edit the invoice amount. A payment approver must approve it before the invoice balance and payment status update.</p></header>
          <label>Approved invoice<select value={offlineInvoiceId} onChange={(event) => setOfflineInvoiceId(event.target.value)} required><option value="">Select invoice</option>{visibleInvoices.filter((invoice) => (!invoice.approvalStatus || invoice.approvalStatus === 'approved') && invoice.balance > 0).map((invoice) => <option key={invoice._id} value={invoice._id}>{invoice.studentId.userId.firstName} {invoice.studentId.userId.lastName} · {invoice.feeStructureId.name} · balance {money(invoice.balance)}</option>)}</select></label>
          <label>Amount received<input type="number" min="0.01" step="0.01" value={offlineAmount} onChange={(event) => setOfflineAmount(event.target.value)} required /></label>
          <label>Method<select value={offlineProvider} onChange={(event) => setOfflineProvider(event.target.value as typeof offlineProvider)}><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label>
          <button className="primary" type="submit" disabled={saving || !offlineInvoiceId}>{saving ? 'Submitting...' : 'Submit payment for approval'}</button>
        </form>}
        {!canApprovePayments && visiblePayments.some((payment) => payment.approvalStatus === 'pending') && <p className="bursar-context-note" role="status">There are offline payments awaiting review. Approving or rejecting them requires finance payment approval access.</p>}
        <PaymentTable payments={visiblePayments} onReview={canApprovePayments ? (paymentId, status) => void reviewPayment(paymentId, status) : undefined} />
      </>}
    </>}
    {printInvoice && schoolSettings && <InvoicePrintDocument invoice={printInvoice} settings={schoolSettings} />}
  </section>;
}

function PaymentTable({ payments, onReview }: { payments: PaymentTransaction[]; onReview?: (paymentId: string, status: 'approved' | 'rejected') => void }) {
  return <div className="bursar-table-wrap"><table className="bursar-table payment-table"><thead><tr><th>Transaction</th><th>Student</th><th>Fee / invoice</th><th>Provider</th><th>Amount</th><th>Recorded</th><th>Status</th>{onReview && <th>Review</th>}</tr></thead><tbody>{payments.map((payment) => <tr key={payment._id}><td><strong>{payment.transactionReference}</strong><small>{payment.paidAt ? `Confirmed ${new Date(payment.paidAt).toLocaleString()}` : `Created ${new Date(payment.createdAt).toLocaleString()}`}</small></td><td>{payment.studentId ? <><strong>{payment.studentId.userId.firstName} {payment.studentId.userId.lastName}</strong><small>{payment.studentId.admissionNumber}</small></> : 'Student record unavailable'}</td><td>{payment.invoiceId?.feeStructureId?.name ?? 'Invoice unavailable'}{payment.invoiceId && <small>{payment.invoiceId.status} · balance {money(payment.invoiceId.balance)}</small>}</td><td>{payment.provider}</td><td>{money(payment.amount)}</td><td>{new Date(payment.createdAt).toLocaleDateString()}</td><td><span className={`invoice-status status-${payment.status}`}>{payment.approvalStatus === 'pending' ? 'awaiting approval' : payment.status}</span></td>{onReview && <td>{payment.approvalStatus === 'pending' && <div className="invoice-actions"><button type="button" onClick={() => onReview(payment._id, 'approved')}>Approve</button><button type="button" onClick={() => onReview(payment._id, 'rejected')}>Reject</button></div>}</td>}</tr>)}</tbody></table>{payments.length === 0 && <p className="muted">No payment transactions have been recorded.</p>}</div>;
}

function InvoiceTable({ invoices, showPayments = false, onPrint, onReview, onRecordPayment }: { invoices: FinanceInvoice[]; showPayments?: boolean; onPrint?: (invoice: FinanceInvoice) => void; onReview?: (invoiceId: string, status: 'approved' | 'rejected') => void; onRecordPayment?: (invoiceId: string) => void }) {
  return <div className="bursar-table-wrap"><table className="bursar-table"><thead><tr><th>Student</th><th>Class</th><th>Fee structure</th><th>Submitted by</th><th>Due date</th><th>Amount</th>{showPayments && <><th>Paid</th><th>Balance</th></>}<th>Invoice approval</th><th>Payment status</th>{(onPrint || onRecordPayment) && <th>Actions</th>}</tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice._id}><td><strong>{invoice.studentId.userId.firstName} {invoice.studentId.userId.lastName}</strong><small>{invoice.studentId.admissionNumber}</small></td><td>{invoice.studentId.classId?.name ?? 'Unassigned'}</td><td>{invoice.feeStructureId.name}</td><td>{invoice.createdBy ? `${invoice.createdBy.firstName} ${invoice.createdBy.lastName}` : 'Not recorded'}</td><td>{feeDate(invoice.dueDate)}</td><td>{money(invoice.amount)}{invoice.technologyFee ? <small style={{display:'block'}}>Includes ₦{money(invoice.technologyFee)} technology fee</small> : null}</td>{showPayments && <><td>{money(invoice.amountPaid)}</td><td>{money(invoice.balance)}</td></>}<td>{(invoice.approvalStatus ?? 'approved') === 'pending' && onReview ? <div className="invoice-actions"><button type="button" onClick={() => onReview(invoice._id, 'approved')}>Approve</button><button type="button" onClick={() => onReview(invoice._id, 'rejected')}>Reject</button></div> : <span className={`invoice-status status-${invoice.approvalStatus ?? 'approved'}`}>{invoice.approvalStatus ?? 'approved'}</span>}</td><td><span className={`invoice-status status-${invoice.status}`}>{invoice.status}</span></td>{(onPrint || onRecordPayment) && <td><div className="invoice-actions">{onRecordPayment && (invoice.approvalStatus ?? 'approved') === 'approved' && invoice.balance > 0 && <button type="button" onClick={() => onRecordPayment(invoice._id)}>Record payment</button>}{onPrint && (invoice.approvalStatus ?? 'approved') === 'approved' && <button type="button" onClick={() => onPrint(invoice)}>Print / Save PDF</button>}</div></td>}</tr>)}</tbody></table>{invoices.length === 0 && <p className="muted">No invoices to show.</p>}</div>;
}