import { useState } from 'react';
import { ownerRequest } from './api';

type Split = { fee: number; school: number; platform: number };
type Report = Split & {
  billed: number;
  count: number;
  invoices: number;
  exceptions: number;
  review: string[];
  recent: (Split & {
    reference: string;
    date: string;
    payment: number;
    invoice: string;
    provider: string;
  })[];
};
const currency = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
});
const money = (kobo: number) => currency.format(kobo / 100);

export function Allocations({ code, token }: { code: string; token: string }) {
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function refresh() {
    setBusy(true);
    setError('');
    try {
      setReport(await ownerRequest<Report>('allocations', { code }, token));
    } catch (e) {
      setReport(undefined);
      setError(
        e instanceof Error ? e.message : 'Could not load payment allocations.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fa-card">
      <h3>Payment allocations</h3>
      <p>
        All periods · Approved payments against technology fee invoices. Each
        instalment earns the same proportion of the fee as the share of the
        invoice paid.
      </p>
      <button type="button" disabled={busy} onClick={() => void refresh()}>
        {busy ? 'Loading…' : report ? 'Refresh payments' : 'View payment split'}
      </button>
      {report && (
        <button
          type="button"
          disabled={busy}
          onClick={() => setReport(undefined)}
        >
          Hide
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {report && (
        <>
          {report.exceptions > 0 && (
            <div role="alert">
              <strong>{report.exceptions} invoices excluded</strong>
              <p>
                Check the agreement, invoice balance and payment records.
                Refresh after any pending updates.
              </p>
              <details>
                <summary>Invoice IDs for review (up to 10)</summary>
                {report.review.map((id) => (
                  <p key={id}>{id}</p>
                ))}
              </details>
            </div>
          )}
          <div className="fa-split">
            <div>
              Technology fees collected<strong>{money(report.fee)}</strong>
            </div>
            <div>
              School commission<strong>{money(report.school)}</strong>
            </div>
            <div>
              Marthington earned<strong>{money(report.platform)}</strong>
            </div>
          </div>
          <p>
            {report.invoices} approved invoices · {report.count} payments
          </p>
          <p>
            Technology fees billed <strong>{money(report.billed)}</strong> ·
            Uncollected <strong>{money(report.billed - report.fee)}</strong>
          </p>
          <p>
            Marthington’s earnings are calculated before school remittances. No
            money is transferred here.
          </p>
          {report.recent.length === 0 ? (
            <p>No confirmed payments to split yet.</p>
          ) : (
            <>
              <h3>Latest payments</h3>
              <p>
                Showing {report.recent.length} of {report.count}. Expand a
                payment to see its split.
              </p>
              {report.recent.map((row) => (
                <details key={row.reference}>
                  <summary>
                    {new Date(row.date).toLocaleDateString('en-GB', {
                      timeZone: 'Africa/Lagos',
                    })}{' '}
                    · {row.provider.replace(/_/g, ' ')} · {money(row.payment)}{' '}
                    · {row.reference}
                  </summary>
                  <p>Invoice {row.invoice}</p>
                  <div className="fa-split">
                    <div>
                      Technology fee<strong>{money(row.fee)}</strong>
                    </div>
                    <div>
                      School<strong>{money(row.school)}</strong>
                    </div>
                    <div>
                      Marthington<strong>{money(row.platform)}</strong>
                    </div>
                  </div>
                </details>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
