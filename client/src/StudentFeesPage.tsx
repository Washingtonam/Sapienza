import {FeeNotice} from './FeeDates';
import {feeDate} from './fee-dates';
import { useEffect, useState } from 'react';
import { currentSchoolSettings, initializeInvoicePayment, myInvoices, verifyInvoicePayment, type SchoolSettings, type StudentInvoice } from './api';
import { InvoicePrintDocument, type InvoicePrintData } from './InvoicePrintDocument';
import { subscribeToFinanceDataChanges } from './finance-sync';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: {
        key: string;
        email: string;
        amount: number;
        currency?: string;
        ref: string;
        callback: (response: { reference: string }) => void | Promise<void>;
        onClose: () => void;
      }) => { openIframe: () => void };
    };
  }
}

const money = (amount: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);

function loadPaystackScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.PaystackPop) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Unable to load the Paystack checkout script'));
    document.body.appendChild(script);
  });
}

export function StudentFeesPage() {
  const [pendingByInvoice,pendingFor]=useState<Record<string,number>>({});
  const [pendingTech,setPendingTech]=useState(0);
  const [invoices, setInvoices] = useState<StudentInvoice[]>([]);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const [printInvoice, setPrintInvoice] = useState<InvoicePrintData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  async function loadInvoices(quiet = false) {
    if (!quiet) setLoading(true);
    setError('');
    try {
      const [result, settingsData] = await Promise.all([myInvoices(), currentSchoolSettings()]);
      setInvoices(result.invoices);
      pendingFor(result.pendingByInvoice??{});
      setPendingTech(result.pendingTechnology??0);
      setSchoolSettings(settingsData.settings);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load your invoice history');
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => { void loadInvoices(); }, []);
  useEffect(() => {
    const refresh = () => { void loadInvoices(true); };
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

  const totalOutstanding = pendingTech+invoices.reduce((sum, invoice) => sum + invoice.balance, 0);

  async function handlePayment(invoice: StudentInvoice) {
    setProcessingId(invoice._id);
    setError('');
    setNotice('');
    try {
      const result = await initializeInvoicePayment(invoice._id, invoice.balance);
      if (!result.authorizationUrl) {
        setNotice(result.message ?? 'The payment gateway is not configured yet.');
        return;
      }
      await loadPaystackScript();
      const paystack = window.PaystackPop;
      if (!paystack) {
        throw new Error('The Paystack checkout library is not available right now.');
      }

      const popup = paystack.setup({
        key: result.publicKey ?? '',
        email: result.email ?? 'student@sapienza.edu',
        amount: Math.round(invoice.balance * 100),
        currency: 'NGN',
        ref: result.reference,
        callback: async (response) => {
          setNotice('Payment accepted. Verifying your transaction...');
          const verification = await verifyInvoicePayment(response.reference);
          if (verification.verified && verification.status === 'successful') {
            setNotice('Payment confirmed. Your invoice has been updated.');
          } else {
            setNotice('Your payment was received, but the final status is still being verified.');
          }
          await loadInvoices();
        },
        onClose: () => {
          setNotice('The payment window closed. Your invoice remains available for payment when you are ready.');
        }
      });
      popup.openIframe();
    } catch (payError) {
      setError(payError instanceof Error ? payError.message : 'Unable to start the payment flow');
    } finally {
      setProcessingId(null);
    }
  }

  return <section className="bursar-workspace">
    <div className="bursar-heading">
      <div><small>STUDENT FINANCE</small><h2>School fees</h2></div>
      <button type="button" onClick={() => void loadInvoices()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="bursar-notice" role="status">{notice}</p>}
    {schoolSettings?.bankName && schoolSettings.bankAccountName && schoolSettings.bankAccountNumber && <aside className="fees-bank-details"><strong>School bank transfer details</strong><span>{schoolSettings.bankName}</span><span>{schoolSettings.bankAccountName}</span><span>{schoolSettings.bankAccountNumber}</span></aside>}
    {pendingTech>0&&<p className="bursar-context-note"><strong>Technology fee pending · ₦{money(pendingTech)}</strong> · Included in your outstanding balance. The school needs to apply this fee to your existing invoice before you can pay it. Your previous payments remain credited.</p>}
    <FeeNotice invoices={invoices}/>
    <div className="bursar-summary">
      <div><small>OUTSTANDING</small><strong>{money(totalOutstanding)}</strong></div>
      <div><small>INVOICES</small><strong>{invoices.length}</strong></div>
      <div><small>STATUS</small><strong>{totalOutstanding>0 ? 'Pending' : 'Up to date'}</strong></div>
    </div>
    {loading ? <p className="muted" aria-live="polite">Loading your fees...</p> : <div className="bursar-table-wrap"><table className="bursar-table"><thead><tr><th>Fee structure</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th><th>Action</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice._id}><td><strong>{invoice.feeStructureId?.name ?? 'School fee'}</strong></td><td>{feeDate(invoice.dueDate)}</td><td>{money(invoice.amount+(pendingByInvoice[invoice._id]??0))}{invoice.technologyFee ? <small style={{display:'block'}}>Includes ₦{money(invoice.technologyFee)} technology fee</small> : null}</td><td>{money(invoice.amountPaid)}</td><td>{money(invoice.balance+(pendingByInvoice[invoice._id]??0))}</td><td>{pendingByInvoice[invoice._id]?<strong>Technology fee pending</strong>:<span className={`invoice-status status-${invoice.status}`}>{invoice.status}</span>}</td><td><div className="invoice-actions">{invoice.balance > 0 && <button type="button" className="primary" disabled={processingId === invoice._id} onClick={() => void handlePayment(invoice)}>{processingId === invoice._id ? 'Processing...' : 'Pay now'}</button>}<button type="button" disabled={!!pendingByInvoice[invoice._id]} onClick={() => setPrintInvoice({ invoiceNumber: invoice._id, studentName: 'Student account', feeName: invoice.feeStructureId?.name ?? 'School fee', dueDate: invoice.dueDate, technologyFee: invoice.technologyFee, amount: invoice.amount, amountPaid: invoice.amountPaid, balance: invoice.balance })}>Print / Save PDF</button></div></td></tr>)}</tbody></table>{invoices.length === 0 && <p className="muted">No tuition invoices have been assigned to you yet.</p>}</div>}
    {printInvoice && schoolSettings && <InvoicePrintDocument invoice={printInvoice} settings={schoolSettings} />}
  </section>;
}
