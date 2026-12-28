import { classLabel } from './class-groups';
import { useEffect, useState } from 'react';
import { createBulkFinanceInvoices, createFinanceInvoice, financeInvoiceOptions, myInvoiceSubmissions, type FinanceInvoice, type InvoiceOptionEnrollment, type FeeStructureRecord } from './api';
import './bursar-finance.css';

const money = (amount: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);

export function TeacherInvoiceWorkspace() {
  const [technology, setTechnology] = useState<import('./api').TechnologyFee>();
  const [fees, setFees] = useState<FeeStructureRecord[]>([]);
  const [enrollments, setEnrollments] = useState<InvoiceOptionEnrollment[]>([]);
  const [invoices, setInvoices] = useState<FinanceInvoice[]>([]);
  const [feeStructureId, setFeeStructureId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [options, submissions] = await Promise.all([financeInvoiceOptions(), myInvoiceSubmissions()]);
      setTechnology(options.technologyFee);
      setFees(options.feeStructures.filter((fee) => fee.termId));
      setEnrollments(options.enrollments);
      setInvoices(submissions.invoices);
      setFeeStructureId((current) => current || options.feeStructures.find((fee) => fee.termId)?._id || '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load invoices for your classes');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const selectedFee = fees.find((fee) => fee._id === feeStructureId);
  const classRoster = selectedFee
    ? enrollments.filter((entry) =>
      entry.classId._id === selectedFee.classId._id
      && entry.schoolYearId._id === selectedFee.schoolYearId._id
      && entry.termId?._id === selectedFee.termId?._id
    )
    : [];

  async function createInvoices(bulk: boolean) {
    if (!selectedFee || (!bulk && !studentId)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (bulk) {
        const result = await createBulkFinanceInvoices(selectedFee._id);
        setNotice(`${result.createdCount} invoice${result.createdCount === 1 ? '' : 's'} submitted for approval; ${result.skippedCount} already existed.`);
      } else {
        await createFinanceInvoice(studentId, selectedFee._id);
        setNotice('Invoice submitted for approval.');
        setStudentId('');
      }
      await load();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Unable to submit invoice');
    } finally {
      setSaving(false);
    }
  }

  return <section className="bursar-workspace">
    <div className="bursar-heading"><div><small>TEACHER WORKSPACE</small><h2>Student invoices</h2></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    <p className="muted">Submit invoices for students in your assigned classes. Finance approvers must approve invoices before families can view or pay them.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="bursar-notice" role="status">{notice}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading your class fee schedules...</p> : <>
      <form className="bursar-form bursar-invoice-form" onSubmit={(event) => { event.preventDefault(); void createInvoices(false); }}>
        <header><small>TERM BILLING</small><h3>Submit a class invoice</h3></header>
        {technology && <div className="bursar-context-note"><strong>Technology fee · ₦{money(technology.amount)}</strong><br />Automatically added once per student per {technology.frequency}. Set by Marthington. {selectedFee && <>Total with fee: ₦{money(selectedFee.totalAmount + technology.amount)}. If already billed, only ₦{money(selectedFee.totalAmount)} applies.</>}</div>}
        <label>Fee schedule<select value={feeStructureId} onChange={(event) => { setFeeStructureId(event.target.value); setStudentId(''); }} required><option value="">Select fee schedule</option>{fees.map((fee) => <option key={fee._id} value={fee._id}>{fee.name} · {fee.schoolYearId.name} · {classLabel(fee.classId)} · {fee.termId?.name}</option>)}</select></label>
        <label>Student (optional individual submission)<select value={studentId} onChange={(event) => setStudentId(event.target.value)}><option value="">Select a student</option>{classRoster.map((entry) => <option key={entry.studentId._id} value={entry.studentId._id}>{entry.studentId.userId.firstName} {entry.studentId.userId.lastName} · {entry.studentId.admissionNumber}</option>)}</select></label>
        <div className="invoice-actions">
          <button type="button" className="primary" onClick={() => void createInvoices(true)} disabled={saving || !feeStructureId}>{saving ? 'Submitting...' : `Submit all ${classRoster.length} invoices`}</button>
          <button type="submit" disabled={saving || !feeStructureId || !studentId}>Submit one invoice</button>
        </div>
      </form>
      <div className="bursar-table-wrap"><table className="bursar-table"><thead><tr><th>Student</th><th>Class</th><th>Fee</th><th>Term</th><th>Amount</th><th>Approval</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice._id}><td><strong>{invoice.studentId.userId.firstName} {invoice.studentId.userId.lastName}</strong><small>{invoice.studentId.admissionNumber}</small></td><td>{invoice.studentId.classId?.name ?? 'Unassigned'}</td><td>{invoice.feeStructureId.name}</td><td>{typeof invoice.feeStructureId.termId === 'object' ? invoice.feeStructureId.termId.name : 'Term invoice'}</td><td>{money(invoice.amount)}{invoice.technologyFee ? <small style={{display:'block'}}>Includes ₦{money(invoice.technologyFee)} technology fee</small> : null}</td><td>{invoice.approvalStatus ?? 'approved'}</td></tr>)}</tbody></table>{invoices.length === 0 && <p className="muted">You have not submitted any invoices yet.</p>}</div>
    </>}
  </section>;
}
