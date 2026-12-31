import { useState } from 'react';
import { request, type MissingTechnology, type FinanceInvoice } from './api';
import { ngn } from './FinanceDesk';
import { notifyFinanceDataChanged } from './finance-sync';

export function TechnologyPending({
  policy,
  rows,
  canIssue,
  refresh,
}: {
  policy: MissingTechnology;
  rows: FinanceInvoice[];
  canIssue: boolean;
  refresh: () => Promise<void>;
}) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  if (!rows.length) return null;
  const batch = rows.slice(0, 500);
  async function apply() {
    if (
      !window.confirm(
        'Add ' +
          ngn(policy.amount) +
          ' to each of ' +
          batch.length +
          ' existing invoices in this selection? Earlier payments stay credited. No payments will be recorded.',
      )
    )
      return;
    wait(true);
    fail('');
    try {
      await request('/finance/technology-balances/apply', {
        method: 'POST',
        body: JSON.stringify({
          amount: policy.amount,
          revision: policy.revision,
          invoiceIds: batch.map((i) => i._id),
        }),
      });
      notifyFinanceDataChanged();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update invoices.');
      await refresh();
    } finally {
      wait(false);
    }
  }
  return (
    <section className="bursar-context-note">
      <strong>
        Technology fees outstanding · {ngn(rows.length * policy.amount)}
      </strong>
      <p>
        {rows.length} existing{' '}
        {rows.length === 1 ? 'invoice needs' : 'invoices need'} the{' '}
        {ngn(policy.amount)} fee. Balances below include it. Apply the fee
        before collecting it or printing updated invoices.
      </p>
      {canIssue ? (
        <button
          className="fd-main"
          disabled={busy}
          onClick={() => void apply()}
        >
          {busy
            ? 'Updating…'
            : 'Apply to ' +
              batch.length +
              ' existing invoice' +
              (batch.length === 1 ? '' : 's')}
        </button>
      ) : (
        <p>Ask a finance approver to apply these fees.</p>
      )}
      {rows.length > 500 && (
        <p>
          Update up to 500 at a time. Filter by class or term to narrow the
          selection.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
