import {feeDate} from './fee-dates';
import type { SchoolSettings } from './api';
import './invoice-print.css';

export type InvoicePrintData = {
  invoiceNumber: string;
  studentName: string;
  admissionNumber?: string;
  className?: string;
  feeName: string;
  dueDate: string;
  technologyFee?: number;
  amount: number;
  amountPaid: number;
  balance: number;
};

const money = (amount: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount);

export function InvoicePrintDocument({ invoice, settings }: { invoice: InvoicePrintData; settings: SchoolSettings }) {
  return <article className="invoice-print-document">
    <header>
      <small>SCHOOL FEE INVOICE</small>
      <h1>{settings.schoolName}</h1>
      <p>{settings.tagline}</p>
    </header>
    <dl>
      <div><dt>Invoice</dt><dd>{invoice.invoiceNumber}</dd></div>
      <div><dt>Student</dt><dd>{invoice.studentName || 'Student account'}</dd></div>
      {invoice.admissionNumber && <div><dt>Admission number</dt><dd>{invoice.admissionNumber}</dd></div>}
      {invoice.className && <div><dt>Class</dt><dd>{invoice.className}</dd></div>}
      <div><dt>Fee</dt><dd>{invoice.feeName}</dd></div>
      <div><dt>Due date</dt><dd>{feeDate(invoice.dueDate)}</dd></div>
    </dl>
    <section className="invoice-print-total">
      {invoice.technologyFee ? <>
        <div><span>{invoice.feeName}</span><strong>{money(invoice.amount - invoice.technologyFee)}</strong></div>
        <div><span>Technology fee</span><strong>{money(invoice.technologyFee)}</strong></div>
      </> : null}
      <div><span>Invoice total</span><strong>{money(invoice.amount)}</strong></div>
      <div><span>Paid</span><strong>{money(invoice.amountPaid)}</strong></div>
      <div><span>Balance due</span><strong>{money(invoice.balance)}</strong></div>
    </section>
    <footer>
      <h2>Payment details</h2>
      {settings.bankName && settings.bankAccountName && settings.bankAccountNumber
        ? <p>{settings.bankName}<br />Account name: {settings.bankAccountName}<br />Account number: {settings.bankAccountNumber}</p>
        : <p>Contact the school finance office for payment details.</p>}
    </footer>
  </article>;
}
