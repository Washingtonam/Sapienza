import {planTechnology} from './planTechnology';
import { useState, useEffect, useRef } from 'react';
import {
  recordOfflinePayment,
  request,
  type TechnologyFee,
  type FinanceInvoice,
  type PaymentTransaction,
  type FeeStructureRecord,
} from './api';
import { feeDate } from './fee-dates';
import './finance-desk.css';

export const ngn = (value: number) =>
  '₦' + value.toLocaleString('en-NG', { maximumFractionDigits: 2 });
type Invoice = FinanceInvoice;
type Review = (id: string, status: 'approved' | 'rejected') => void;
export function InvoiceDesk({
  missing,
  amount,
  invoices,
  payments,
  fees,
  review,
  reviewPayment,
  print,
  manage,
  direct,
  busy,
  complete,
  refresh,
}: {
  missing: Set<string>;
  amount: number;
  invoices: Invoice[];
  payments: PaymentTransaction[];
  fees: Map<string, FeeStructureRecord>;
  review?: Review;
  reviewPayment?: Review;
  print: (i: Invoice) => void;
  manage: boolean;
  direct: boolean;
  busy: boolean;
  complete: (message: string) => void;
  refresh: () => void;
}) {
  const [bill, select] = useState<Invoice>();
  const [status, filter] = useState('');
  const [limit, show] = useState(30);
  const pending = new Map<string, PaymentTransaction[]>();
  for (const p of payments)
    if (p.approvalStatus === 'pending' && p.invoiceId) {
      const id = p.invoiceId._id;
      const list = pending.get(id) ?? [];
      list.push(p);
      pending.set(id, list);
    }
  const state = (i: Invoice) =>
    i.approvalStatus === 'rejected'
      ? 'Rejected'
      : i.approvalStatus === 'pending'
        ? 'Approve invoice'
        : pending.has(i._id)
          ? 'Review payment'
          : i.balance <= 0
            ? missing.has(i._id)
              ? 'Technology pending'
              : 'Paid'
            : i.amountPaid
              ? 'Part paid'
              : 'Unpaid';
  const rows = invoices.filter(
    (i) =>
      !status ||
      state(i) === status ||
      (status === 'Technology pending' &&
        (missing.has(i._id) ||
          (!!i.technologyFee &&
            i.balance > 0 &&
            i.approvalStatus !== 'rejected'))),
  );
  return (
    <>
      <div className="fd-tabs">
        {[
          '',
          'Approve invoice',
          'Unpaid',
          'Part paid',
          'Review payment',
          'Technology pending',
          'Paid',
          'Rejected',
        ].map((s) => (
          <button
            key={s}
            aria-pressed={status === s}
            onClick={() => {
              filter(s);
              show(30);
            }}
          >
            {s || 'All'} ·{' '}
            {s
              ? invoices.filter((i) =>
                  s === 'Technology pending'
                    ? missing.has(i._id) ||
                      (!!i.technologyFee &&
                        i.balance > 0 &&
                        i.approvalStatus !== 'rejected')
                    : state(i) === s,
                ).length
              : invoices.length}
          </button>
        ))}
      </div>
      <div className="fd-list">
        {rows.slice(0, limit).map((i) => {
          const fee = fees.get(i.feeStructureId._id);
          const approved = !i.approvalStatus || i.approvalStatus === 'approved';
          return (
            <article key={i._id}>
              <div>
                <strong>
                  {i.studentId.userId.firstName} {i.studentId.userId.lastName}
                </strong>
                <small>
                  {fee?.classId?.name || i.studentId.classId?.name} ·{' '}
                  {i.studentId.admissionNumber}
                </small>
                <small>
                  {i.feeStructureId.name} · {fee?.termId?.name} ·{' '}
                  {fee?.schoolYearId.name}
                </small>
                <small>
                  Due {feeDate(i.dueDate)}
                  {i.createdBy &&
                    ' · By ' +
                      i.createdBy.firstName +
                      ' ' +
                      i.createdBy.lastName}
                </small>
              </div>
              <div>
                <strong>{ngn(i.balance+(missing.has(i._id)?amount:0))} outstanding</strong>
                {missing.has(i._id) && (
                  <small>Technology fee pending · {ngn(amount)}</small>
                )}
                <small>
                  {ngn(i.amountPaid)} paid of {ngn(i.amount+(missing.has(i._id)?amount:0))}
                </small>
                {!!i.technologyFee && (
                  <small>Includes {ngn(i.technologyFee)} technology fee</small>
                )}
                <span
                  className={
                    'fd-status ' + (state(i) === 'Paid' ? 'settled' : '')
                  }
                >
                  {state(i)}
                </span>
              </div>
              <div className="fd-actions">
                {pending.get(i._id)?.map((p) => (
                  <div key={p._id}>
                    <strong>
                      {ngn(p.amount)} · {p.provider.replace('_', ' ')}
                    </strong>
                    <small>{p.transactionReference}</small>
                    {reviewPayment && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => reviewPayment(p._id, 'approved')}
                        >
                          Approve payment
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => reviewPayment(p._id, 'rejected')}
                        >
                          Reject payment
                        </button>
                      </>
                    )}
                  </div>
                ))}
                {manage &&
                  i.balance > 0 &&
                  !pending.has(i._id) &&
                  (approved || (direct && i.approvalStatus === 'pending')) && (
                    <button
                      className="fd-main"
                      disabled={busy}
                      onClick={() => select(i)}
                    >
                      {approved ? 'Record payment' : 'Approve & record payment'}
                    </button>
                  )}
                {i.approvalStatus === 'pending' && review && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() => review(i._id, 'approved')}
                    >
                      Approve invoice
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => review(i._id, 'rejected')}
                    >
                      Reject
                    </button>
                  </>
                )}
                {approved && !missing.has(i._id) && (
                  <button onClick={() => print(i)}>Print / Save PDF</button>
                )}
              </div>
            </article>
          );
        })}
        {!rows.length && <p>No matching invoices.</p>}
        {limit < rows.length && (
          <button onClick={() => show(limit + 30)}>Show more invoices</button>
        )}
      </div>
      {bill && (
        <Receipt
          bill={bill}
          direct={direct}
          close={() => select(undefined)}
          finish={(msg) => {
            select(undefined);
            complete(msg);
          }}
          refresh={refresh}
        />
      )}
    </>
  );
}

export function Receipt({
  bill,
  direct,
  close,
  finish,
  refresh,
}: {
  bill: Invoice;
  direct: boolean;
  close: () => void;
  finish: (msg: string) => void;
  refresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [amount, setAmount] = useState(String(bill.balance));
  const [method, setMethod] = useState<'cash' | 'bank_transfer' | 'other'>(
    'cash',
  );
  const [reference, setReference] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const [working, setBusy] = useState(false);
  const [error, fail] = useState('');
  const approveInvoice = bill.approvalStatus === 'pending';
  return (
    <dialog
      ref={dialog}
      className="fd-dialog"
      aria-label="Record payment"
      onCancel={(e) => (working ? e.preventDefault() : close())}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (working || error) return;
          const input = {
            invoiceId: bill._id,
            provider: method,
            amount: Number(amount),
          };
          setBusy(true);
          try {
            if (direct) {
              const result = await request<{ transactionReference: string }>(
                '/finance/payments/confirm',
                {
                  method: 'POST',
                  body: JSON.stringify({
                    ...input,
                    approveInvoice,
                    expectedBalance: bill.balance,
                    key,
                    reference,
                  }),
                },
              );
              finish('Payment confirmed · ' + result.transactionReference);
            } else {
              await recordOfflinePayment(input);
              finish('Payment submitted for approval.');
            }
          } catch (e) {
            fail(
              (e instanceof Error ? e.message : 'Unable to confirm receipt.') +
                ' Close and check the latest invoice before retrying.',
            );
            refresh();
            setBusy(false);
          }
        }}
      >
        <small>
          {bill.feeStructureId.name} · {bill.studentId.admissionNumber}
        </small>
        <h3>
          {bill.studentId.userId.firstName} {bill.studentId.userId.lastName}
        </h3>
        <strong>{ngn(bill.balance)} outstanding</strong>
        <label>
          Amount received (₦)
          <input
            type="number"
            min="0.01"
            step="0.01"
            max={bill.balance}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <label>
          Payment method
          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as typeof method)}
          >
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="other">Other</option>
          </select>
        </label>
        {direct && (
          <label>
            Receipt or bank reference (optional)
            <input
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
        )}
        <p>
          {direct
            ? 'Only confirm money already received. Remaining balance ' +
              ngn(bill.balance - Number(amount)) +
              '.'
            : 'A payment approver will review this receipt.'}
        </p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button type="button" disabled={working} onClick={close}>
            Cancel
          </button>{' '}
          <button className="fd-main" disabled={working || !!error}>
            {working
              ? 'Saving…'
              : !direct
                ? 'Submit for approval'
                : approveInvoice
                  ? 'Approve invoice & confirm payment'
                  : 'Confirm payment'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function Bulletin({
  fees,
  technology,
  school,
}: {
  fees: FeeStructureRecord[];
  technology?: TechnologyFee;
  school: string;
}) {
  const [term, choose] = useState('');
  const [group, select] = useState('');
  const [note, edit] = useState('');
  const [message, notify] = useState('');
  const periods = new Map(
    fees
      .filter((f) => f.termId)
      .map((f) => [
        f.termId!._id,
        f.schoolYearId.name + ' · ' + f.termId!.name,
      ]),
  );
  const planned = planTechnology(fees,technology);
  const schedules = fees.filter((f) => term && f.termId?._id === term);
  const groups = [
    ...new Map(schedules.map((f) => [f.classId._id, f.classId.name])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], 'en', { numeric: true }));
  const target = useRef<HTMLElement>(null);
  const title = 'School fees · ' + periods.get(term);
  return (
    <section className="fd-bulletin">
      <div className="fd-filters">
        <label>
          Session and term
          <select
            value={term}
            onChange={(e) => {
              choose(e.target.value);
              select('');
              notify('');
            }}
          >
            <option value="">Choose a term</option>
            {[...periods].map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Class
          <select
            value={group}
            onChange={(e) => {
              select(e.target.value);
              notify('');
            }}
          >
            <option value="">All classes</option>
            {groups.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Message to parents
          <input
            value={note}
            onChange={(e) => edit(e.target.value)}
            placeholder="Optional payment instructions"
          />
        </label>
      </div>
      {!term ? (
        <p>Select a term to preview the saved fee structures for parents.</p>
      ) : (
        <>
          <div className="fd-tabs">
            <button className="fd-main" onClick={() => window.print()}>
              Print / Save PDF
            </button>
            <button
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([target.current!.innerText], {
                    type: 'text/plain;charset=utf-8',
                  }),
                );
                const a = document.createElement('a');
                a.href = url;
                a.download = 'School-fees-' + term + '.txt';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              Download text
            </button>
            <button
              onClick={async () => {
                const text = target.current!.innerText;
                try {
                  if (navigator.share) await navigator.share({ text, title });
                  else {
                    await navigator.clipboard.writeText(text);
                    notify('Copied for sharing.');
                  }
                } catch (e) {
                  if ((e as Error).name !== 'AbortError')
                    notify('Download the notice to share it.');
                }
              }}
            >
              {typeof navigator.share === 'function'
                ? 'Share notice'
                : 'Copy for WhatsApp'}
            </button>
            <span role="status">{message}</span>
          </div>
          <article ref={target} id="fee-letter">
            <h2>{school}</h2>
            <h3>{title}</h3>
            <p>Dear parents and guardians,</p>
            <p>
              {note ||
                'Please review the charges and due dates for your child’s class. Check the student invoice for the exact balance.'}
            </p>
            {technology && (
              <p>
                Technology fee · {ngn(technology.amount)} once per student per{' '}
                {technology.frequency}. If already billed for this{' '}
                {technology.frequency}, it will not be added again.
              </p>
            )}
            {groups
              .filter(([id]) => !group || id === group)
              .map(([id, name]) => {
                const entries = schedules.filter((f) => f.classId._id === id);
                const included = entries.reduce((n,f)=>n+(planned.get(f._id)??0),0);
                const total = entries.reduce(
                  (sum, f) => sum + f.totalAmount,
                  0,
                );
                return (
                  <section key={id}>
                    <h3>{name}</h3>
                    {entries.map((f) => (
                      <div key={f._id}>
                        <strong>
                          {f.name} · due {feeDate(f.dueDate)}
                        </strong>
                        {f.items.map((item, n) => (
                          <p key={n}>
                            {item.name} — {ngn(item.amount)}
                          </p>
                        ))}
                        <p>Subtotal — {ngn(f.totalAmount)}</p>
                      </div>
                    ))}
                    {!!included && <p>Technology fee — {ngn(included)}</p>}
                    <strong>Total per student — {ngn(total + included)}</strong>
                  </section>
                );
              })}
          </article>
        </>
      )}
    </section>
  );
}
