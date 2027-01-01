import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { FinanceInvoice, FeeStructureRecord } from './api';
import { ngn } from './FinanceDesk';
import './finance-overview.css';

export function FinanceTabs({
  base,
  view,
  manage,
  search,
}: {
  base: string;
  view: string;
  manage: boolean;
  search: string;
}) {
  const links = [
    ['overview', 'Overview'],
    ['fees', 'Fee structures'],
    ['invoices', 'Invoices'],
    ['payments', 'Payments'],
    ['newsletter', 'Fee newsletter'],
  ];
  if (
    base === '/admin/finance' &&
    manage &&
    !localStorage.getItem('sapienza.officeMode')
  )
    links.push(['remittances', 'Remittances']);
  return (
    <nav className="bursar-view-tabs" aria-label="Finance workspaces">
      {links.map(([key, label]) => (
        <Link
          key={key}
          className={view === key ? 'active' : ''}
          aria-current={view === key ? 'page' : undefined}
          to={{ pathname: base + '/' + key, search }}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
export function FinanceOverview({
  invoices,
  base,
  search,
  fees,
}: {
  invoices: FinanceInvoice[];
  base: string;
  search: string;
  fees: Map<string, FeeStructureRecord>;
}) {
  const [limit, show] = useState(10);
  const approved = invoices.filter(
    (i) => !i.approvalStatus || i.approvalStatus === 'approved',
  );
  const pending = invoices.filter((i) => i.approvalStatus === 'pending').length;
  const totals = approved.reduce(
    (s, i) => ({
      expected: s.expected + i.amount,
      paid: s.paid + i.amountPaid,
      left: s.left + i.balance,
    }),
    { expected: 0, paid: 0, left: 0 },
  );
  const students = new Map<
    string,
    { name: string; group: string; balance: number }
  >();
  for (const i of approved) {
    if (i.balance <= 0) continue;
    const student = i.studentId;
    const row = students.get(student._id) ?? {
      name: student.userId.firstName + ' ' + student.userId.lastName,
      group: fees.get(i.feeStructureId._id)?.classId.name ?? '',
      balance: 0,
    };
    row.balance += i.balance;
    students.set(student._id, row);
  }
  const rate = totals.expected
    ? Math.round((100 * totals.paid) / totals.expected)
    : 0;
  return (
    <section className="finance-overview">
      <div className="bursar-summary">
        {[
          ['Expected', totals.expected],
          ['Collected', totals.paid],
          ['Outstanding', totals.left],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{ngn(Number(value))}</strong>
          </div>
        ))}
      </div>
      <article>
        <strong>{rate}% collected</strong> · {approved.length} approved invoices
        <progress max={100} value={rate} aria-label="Share collected" />
        <Link to={base + '/invoices' + search}>
          View invoices · {pending} awaiting approval →
        </Link>
      </article>
      <article>
        <h3>Students with a balance · {students.size}</h3>
        {!students.size && <p>No outstanding balances in this selection.</p>}
        {[...students]
          .sort((a, b) => b[1].balance - a[1].balance)
          .slice(0, limit)
          .map(([id, row]) => {
            const q = new URLSearchParams(search);
            q.set('studentId', id);
            q.delete('invoiceId');
            return (
              <Link
                className="finance-debtor"
                key={id}
                to={base + '/invoices?' + q}
              >
                <span>
                  {row.name} · {row.group}
                </span>
                <strong>{ngn(row.balance)} →</strong>
              </Link>
            );
          })}
        {students.size > limit && (
          <button onClick={() => show(limit + 20)}>
            Load more balances ({students.size - limit} remaining)
          </button>
        )}
      </article>
    </section>
  );
}
