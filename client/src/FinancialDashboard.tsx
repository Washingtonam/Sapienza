import { useEffect, useState } from 'react';
import { ownerRequest, type SchoolSummary } from './api';
import { Agreements } from './Agreements';
import './financial-dashboard.css';

type Figures = {
  billed: number;
  fee: number;
  school: number;
  platform: number;
  confirmed: number;
  pending: number;
  pendingCount: number;
  outstanding: number;
  credit: number;
  overdue: number;
  undated: number;
  exceptions: number;
  available: number;
  invoices: number;
};
type Report = Figures & { agreement: string };
type Row = { school: SchoolSummary; report?: Report };
const currency = new Intl.NumberFormat('en-NG', {
  currency: 'NGN',
  style: 'currency',
  minimumFractionDigits: 2,
});
const money = (n: number) => currency.format(n / 100);
const needsReview = (r?: Report) => !r || r.exceptions > 0 || r.undated > 0;
const filters = [
  'All schools',
  'Pending proofs',
  'Outstanding',
  'Past grace',
  'Check records',
  'Credits',
] as const;
function matches(r: Report | undefined, filter: (typeof filters)[number]) {
  switch (filter) {
    case 'Pending proofs':
      return !!r?.pendingCount;
    case 'Outstanding':
      return !!r?.outstanding;
    case 'Past grace':
      return !!r?.overdue;
    case 'Check records':
      return needsReview(r);
    case 'Credits':
      return !!r?.credit;
    default:
      return true;
  }
}
function priority(r?: Report) {
  return !r
    ? 5
    : r.pendingCount
      ? 4
      : r.overdue
        ? 3
        : needsReview(r)
          ? 2
          : r.outstanding
            ? 1
            : 0;
}
export function FinancialDashboard({
  token,
  schools,
  back,
}: {
  token: string;
  schools: SchoolSummary[];
  back: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, open] = useState<SchoolSummary>();
  const [stamp, updated] = useState<Date>();
  const [refresh, reload] = useState(0);
  const [search, query] = useState('');
  const [filter, choose] = useState<(typeof filters)[number]>('All schools');
  useEffect(() => {
    if (selected) return;
    window.scrollTo(0, 0);
    let live = true;
    updated(undefined);
    setRows([]);
    const queue = [...schools];
    async function worker() {
      while (live) {
        const school = queue.shift();
        if (!school) return;
        const report = await ownerRequest<Report>(
          'financial-summary',
          { code: school.code },
          token,
        ).catch(() => undefined);
        if (live) setRows((prev) => [...prev, { school, report }]);
      }
    }
    void Promise.all([worker(), worker(), worker()]).then(() => {
      if (live) updated(new Date());
    });
    return () => {
      live = false;
    };
  }, [schools, token, refresh, selected]);
  if (selected)
    return (
      <Agreements
        token={token}
        school={selected}
        dashboard
        back={() => open(undefined)}
      />
    );
  const totals: Figures = {
    billed: 0,
    fee: 0,
    school: 0,
    platform: 0,
    confirmed: 0,
    pending: 0,
    pendingCount: 0,
    outstanding: 0,
    credit: 0,
    overdue: 0,
    undated: 0,
    exceptions: 0,
    available: 0,
    invoices: 0,
  };
  for (const { report } of rows)
    if (report)
      for (const key of Object.keys(totals) as (keyof Figures)[])
        totals[key] += report[key];
  const failed = rows.filter((r) => !r.report).length;
  const results = rows
    .filter(
      ({ school, report }) =>
        matches(report, filter) &&
        [school.code, school.name]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        priority(b.report) - priority(a.report) ||
        (b.report?.outstanding ?? 0) - (a.report?.outstanding ?? 0) ||
        a.school.name.localeCompare(b.school.name),
    );
  const pct = totals.billed
    ? Math.round((totals.fee / totals.billed) * 1000) / 10
    : 0;
  return (
    <section className="owner-summary ledger">
      <button onClick={back}>← School overview</button>
      <div className="ledger-head">
        <div>
          <h2>Financial dashboard</h2>
          <span>
            All periods · {schools.length} schools{' '}
            {stamp &&
              ' · Updated ' +
                stamp.toLocaleTimeString('en-GB', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
          </span>
        </div>
        <button
          className="sms-action"
          disabled={!stamp}
          onClick={() => reload((n) => n + 1)}
        >
          Refresh
        </button>
      </div>
      {!stamp ? (
        <p role="status">
          Loading school reports · {rows.length} of {schools.length}
        </p>
      ) : (
        <>
          {failed > 0 && (
            <p role="alert">
              Partial totals. {failed} school reports could not load. Refresh to
              retry.
            </p>
          )}
          {totals.exceptions > 0 && (
            <p role="alert">
              {totals.exceptions} invoices excluded from totals. Use Check
              records to review them.
            </p>
          )}
          <div className="ledger-grid">
            <div>
              <span>Marthington earned</span>
              <strong>{money(totals.platform)}</strong>
              <small>{money(totals.credit)} in school credits</small>
            </div>
            <div>
              <span>Confirmed transfers</span>
              <strong>{money(totals.confirmed)}</strong>
              <small>Verified by Super Admin</small>
            </div>
            <div>
              <span>Outstanding</span>
              <strong>{money(totals.outstanding)}</strong>
              <small>{money(totals.pending)} awaiting review</small>
            </div>
            <div>
              <span>Estimated past grace</span>
              <strong>{money(totals.overdue)}</strong>
              <small>Excludes pending transfers</small>
            </div>
          </div>
          <div className="ledger-collection">
            <div>
              <b>Technology fees collected</b>
              <p>
                {money(totals.fee)} of {money(totals.billed)} billed
              </p>
              <progress
                value={totals.fee}
                max={totals.billed || 1}
                aria-label="Technology fee collection"
              />{' '}
              {totals.billed ? pct + '%' : 'No bills'}
            </div>
            <div>
              School commissions<strong>{money(totals.school)}</strong>
            </div>
            <div>
              Pending proofs<strong>{totals.pendingCount}</strong>
            </div>
          </div>
          <details className="ledger-info">
            <summary>How balances and grace periods work</summary>
            <p>
              Outstanding is calculated separately for each school. Pending
              proofs reduce the amount to follow up, but only confirmed
              transfers reduce outstanding balances. Credits stay with the
              school.
            </p>
            <p>
              Past grace estimates use the end of the agreement’s final
              statement week, or the payment date if later, plus grace days in
              Lagos time. Transfers cover the oldest dues first. Missing dates
              are flagged. No penalties apply.
            </p>
            <p>
              Totals cover recorded technology fees on approved invoices,
              including historical activity for schools with suspended access.
              Filters change the list only.
            </p>
          </details>
          <div className="ledger-head">
            <h3>School balances · {results.length}</h3>
            <input
              type="search"
              aria-label="Search schools"
              placeholder="School name or code"
              value={search}
              onChange={(e) => query(e.target.value)}
            />
          </div>
          <div className="ledger-tabs">
            {filters.map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => choose(f)}
              >
                {f} · {rows.filter((r) => matches(r.report, f)).length}
              </button>
            ))}
          </div>
          {!results.length && <p>No schools match this view.</p>}
          {results.map(({ school, report: r }) => (
            <div className="ledger-row" key={school.code}>
              <div>
                <b>{school.name}</b>
                <small>
                  {school.code} ·{' '}
                  {school.active === false
                    ? 'Access suspended'
                    : r
                      ? 'Agreement ' + r.agreement.toLowerCase()
                      : 'Unavailable'}
                </small>
                {r && (
                  <div className="ledger-badges">
                    {!!r.pendingCount && <span>{r.pendingCount} pending</span>}
                    {!!r.overdue && (
                      <span>Past grace ≈ {money(r.overdue)}</span>
                    )}
                    {!!r.undated && (
                      <span>Missing dates · {money(r.undated)}</span>
                    )}
                    {!!r.exceptions && <span>{r.exceptions} excluded</span>}
                    {!!r.credit && <span>Credit · {money(r.credit)}</span>}
                    {!r.pendingCount &&
                      !r.overdue &&
                      !needsReview(r) &&
                      !r.credit && (
                        <small>
                          {r.outstanding
                            ? 'Within grace or statement period'
                            : r.platform
                              ? 'Settled'
                              : r.invoices
                                ? 'No collections'
                                : 'No invoices'}
                        </small>
                      )}
                  </div>
                )}
              </div>
              {r ? (
                <>
                  <div>
                    Marthington<strong>{money(r.platform)}</strong>
                    <small>Commission {money(r.school)}</small>
                  </div>
                  <div>
                    Confirmed<strong>{money(r.confirmed)}</strong>
                    <small>Pending {money(r.pending)}</small>
                  </div>
                  <div>
                    Outstanding<strong>{money(r.outstanding)}</strong>
                    <small>Follow up {money(r.available)}</small>
                  </div>
                </>
              ) : (
                <p>Unavailable · excluded from totals</p>
              )}
              {school.active !== false && (
                <button onClick={() => open(school)}>
                  {r?.pendingCount ? 'Review proofs' : 'View details'}
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
