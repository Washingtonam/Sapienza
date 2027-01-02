import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  schoolInsights,
  type SchoolInsights,
  type AdminDashboard,
  type AttendanceCommand,
} from './api';
import './school-overview.css';

const cash = (n: number) =>
  '₦' + n.toLocaleString('en-NG', { maximumFractionDigits: 2 });
const zone = 'Africa/Lagos';
export const schoolDay = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
const stamp = (d: string) =>
  new Date(d).toLocaleDateString('en-GB', {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const iso = (d: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date(d));
const paths = {
  fees: '/admin/finance/invoices',
  paid: '/admin/finance/payments',
  roll: '/admin/attendance',
};
const shift = (d: string, n: number) =>
  new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
function Trends({ data: d }: { data: SchoolInsights }) {
  const [period, setPeriod] = useState('7');
  const start =
    period === 'term' && d.term?.startsAt
      ? iso(d.term.startsAt)
      : shift(d.day, 1 - Number(period === 'term' ? 7 : period));
  const previous = shift(
    start,
    -Math.round((Date.parse(d.day) - Date.parse(start)) / 86400000) - 1,
  );
  return (
    <section className="so-panel">
      <div className="so-line">
        <h3>School trends</h3>
        <select
          aria-label="Trend period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option value="1">Today</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          {d.term?.startsAt && iso(d.term.startsAt) >= shift(d.day, -364) && (
            <option value="term">Current term</option>
          )}
        </select>
      </div>
      <p>
        {stamp(start)} – {stamp(d.day)} · Lagos
      </p>
      <div className="so-trends">
        {(['attendance', 'receipts', 'enrolments', 'hires'] as const).map(
          (key) => {
            const points = d[key];
            if (!points) return null;
            const format = (rows: typeof points) => {
              const n = rows.reduce((a, b) => a + b.value, 0);
              const total = rows.reduce((a, b) => a + (b.total || 0), 0);
              return key === 'attendance'
                ? total
                  ? Math.round((100 * n) / total) + '%'
                  : 'No records'
                : key === 'receipts'
                  ? cash(n)
                  : n.toLocaleString();
            };
            const current = points.filter(
              (p) => p._id >= start && p._id <= d.day,
            );
            const groups = new Map<string, typeof points>();
            for (const row of current) {
              const id = period === 'term' ? row._id.slice(0, 7) : row._id;
              groups.set(id, [...(groups.get(id) || []), row]);
            }
            const bars = Array.from(groups.keys())
              .sort()
              .map((id) => {
                const rows = groups.get(id)!;
                return {
                  id,
                  label: format(rows),
                  height:
                    rows.reduce((n, r) => n + r.value, 0) /
                    (key === 'attendance'
                      ? rows.reduce((n, r) => n + (r.total || 0), 0)
                      : 1),
                };
              });
            const max = Math.max(...bars.map((b) => b.height), 1);
            return (
              <div key={key}>
                <span>
                  {
                    {
                      attendance: 'Present or late · marked entries',
                      receipts: 'Payments received',
                      enrolments: 'New admissions',
                      hires: 'New staff · by hire date',
                    }[key]
                  }
                </span>
                <strong>{format(current)}</strong>
                {previous >= shift(d.day, -364) && (
                  <small>
                    Prior equal period ·{' '}
                    {format(
                      points.filter((p) => p._id >= previous && p._id < start),
                    )}
                  </small>
                )}
                {bars.length > 0 ? (
                  <>
                    <div className="so-bars">
                      {bars.map((b) => (
                        <i
                          key={b.id}
                          title={b.id + ' · ' + b.label}
                          style={{
                            height: Math.max(3, (100 * b.height) / max) + '%',
                          }}
                        />
                      ))}
                    </div>
                    <details>
                      <summary>
                        {period === 'term' ? 'Monthly' : 'Daily'} breakdown
                      </summary>
                      {bars.map((b) => (
                        <p key={b.id}>
                          {b.id} · {b.label}
                        </p>
                      ))}
                    </details>
                  </>
                ) : (
                  <p>No entries recorded</p>
                )}
              </div>
            );
          },
        )}
      </div>
    </section>
  );
}
function SchoolAccess({ code }: { code: string }) {
  const [feedback, setFeedback] = useState('');
  const [fallback, setFallback] = useState('');
  const link =
    window.location.origin + '/login?school=' + encodeURIComponent(code);
  async function copy(value: string, label: string) {
    setFallback('');
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label + ' copied');
    } catch {
      setFeedback('Select and copy manually');
      setFallback(value);
    }
  }
  return (
    <div className="so-access">
      <div>
        <span>School code</span> <b>{code}</b>
      </div>
      <button type="button" onClick={() => copy(code, 'Code')}>
        Copy code
      </button>
      <button type="button" onClick={() => copy(link, 'Sign-in link')}>
        Copy sign-in link
      </button>
      <span role="status">{feedback}</span>
      {fallback && (
        <input
          aria-label="Copy manually"
          readOnly
          value={fallback}
          onFocus={(e) => e.target.select()}
        />
      )}
    </div>
  );
}
export function SchoolOverview({
  dashboard: d,
  pulse,
  permissions,
  refresh,
}: {
  dashboard: AdminDashboard;
  pulse: AttendanceCommand | null;
  permissions: string[];
  refresh: number;
}) {
  const [data, set] = useState<SchoolInsights>();
  const [failed, fail] = useState(false);
  const [retry, reload] = useState(0);
  const day = schoolDay();
  const can = (p: string) => permissions.includes(p);
  useEffect(() => {
    let active = true;
    schoolInsights()
      .then((r) => {
        if (active) {
          set(r);
          fail(false);
        }
      })
      .catch(() => {
        if (active) {
          set(undefined);
          fail(true);
        }
      });
    return () => {
      active = false;
    };
  }, [retry, day, Math.floor(refresh / 4)]);
  const classes = pulse?.classes.filter((c) => c.enrolled > 0) || [];
  const missing = classes.filter((c) => c.counts.unmarked);
  const total = classes.reduce((a, b) => a + b.enrolled, 0);
  const left = classes.reduce((a, b) => a + b.counts.unmarked, 0);
  const here = classes.reduce(
    (a, b) => a + b.counts.present + b.counts.late,
    0,
  );
  const weekend = [0, 6].includes(new Date(day).getUTCDay());
  const finance = can('finance:read');
  const [feePeriod, choosePeriod] = useState('term');
  const termOnly = feePeriod === 'term' && !!data?.termFees;
  const f = termOnly ? data!.termFees! : d.finance;
  const remaining = data?.term?.endsAt
    ? Math.round(
        (Date.parse(iso(data.term.endsAt)) - Date.parse(day)) / 86400000,
      )
    : null;
  const recent = (rows?: { _id: string; value: number }[]) =>
    rows
      ?.filter((r) => r._id >= shift(day, -29) && r._id <= day)
      .reduce((sum, r) => sum + r.value, 0);
  const joins = recent(data?.hires);
  const admissions = recent(data?.enrolments);
  const actions: [string, string, number][] = [];
  function add(label: string, path: string, count?: number) {
    if (count) actions.push([label, path, count]);
  }
  if (!weekend || left < total)
    add('Incomplete registers', paths.roll, missing.length);
  if (can('academics:manage') && data) {
    if (!data.year)
      add('Set an active academic session', '/admin/academics', 1);
    else if (!data.terms.length)
      add('Add terms to the active session', '/admin/academics', 1);
    else
      add(
        'Terms missing dates',
        '/admin/academics',
        data.terms.filter((t) => !t.startsAt || !t.endsAt).length,
      );
    add(
      'Classes without a class teacher',
      '/admin/academics#classes',
      data.unassigned,
    );
  }
  if (finance) {
    if (data?.overdue)
      add(
        'Overdue bills · ' +
          cash(data.overdue.amount) +
          ' · oldest due ' +
          stamp(data.overdue.oldest),
        paths.fees,
        data.overdue.count,
      );
    add('Payments awaiting approval', paths.paid, data?.payments);
    add('Invoices awaiting approval', paths.fees, data?.invoices);
  }
  add(
    'Draft report cards · this term',
    '/admin/report-cards',
    data?.performance?.reduce((n, c) => n + c.drafts, 0),
  );
  if (can('support:manage'))
    add('Open support tickets', '/support', d.support.openTickets);
  if (can('maintenance:manage'))
    add(
      'Open maintenance requests',
      '/operations/maintenance',
      d.maintenance.openRequests,
    );
  if (can('admissions:manage'))
    add(
      'New admissions inquiries',
      '/admin/admissions',
      d.admissions.newInquiries,
    );
  const dates: [string, string][] = [];
  data?.terms.forEach((t) => {
    if (t.startsAt) dates.push([iso(t.startsAt), t.name + ' begins']);
    if (t.endsAt) dates.push([iso(t.endsAt), t.name + ' ends']);
  });
  data?.events?.forEach((e) =>
    dates.push([iso(e.publishAt), 'Notice · ' + e.title]),
  );
  data?.deadlines?.forEach((e) =>
    dates.push([e._id, 'Invoices due · ' + e.count]),
  );
  const upcoming = dates
    .filter(([date]) => date >= day)
    .sort(([a], [b]) => a.localeCompare(b));
  const { hash } = useLocation();
  const reports = hash === '#reports';
  const tools = hash === '#tools';
  const today = !reports && !tools;
  const [showAll, expand] = useState(false);
  return (
    <div className="school-overview">
      {today && (
        <div className="home-context">
          <div className="so-session">
            <strong>
              {data ? data.year || 'No active session' : 'School overview'}
              {data?.term ? ' · ' + data.term.name : ''}
            </strong>
            {remaining !== null && data?.term?.endsAt ? (
              <span>
                {remaining === 0
                  ? 'Term ends today'
                  : 'Ends ' +
                    stamp(data.term.endsAt) +
                    ' · ' +
                    remaining +
                    ' day' +
                    (remaining === 1 ? '' : 's') +
                    ' left'}
              </span>
            ) : (
              data?.year && <span>No current term for today</span>
            )}
          </div>
        </div>
      )}
      {failed && (
        <p role="status">
          Additional reports unavailable.{' '}
          <button onClick={() => reload(retry + 1)}>Retry</button>
        </p>
      )}
      {today && (
        <>
          <section className="so-panel today-tasks">
            <h3>{actions.length ? 'Needs attention' : 'Today’s checks'}</h3>
            {can('records:read') && !weekend && (!pulse || left > 0) && (
              <p>
                {!pulse
                  ? 'Today’s register is unavailable. Open Attendance to check.'
                  : left === total
                    ? 'Attendance has not been marked.'
                    : 'Partial attendance.'}{' '}
                {missing
                  .slice(0, 3)
                  .map((c) => c.name)
                  .join(' · ')}
              </p>
            )}
            {actions
              .slice(0, showAll ? actions.length : 3)
              .map(([label, path, n]) => (
                <Link className="so-row" key={label} to={path}>
                  <b>{n}</b>
                  {label}
                  <span>→</span>
                </Link>
              ))}
            {actions.length > 3 && (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => expand(!showAll)}
              >
                {showAll
                  ? 'Show fewer'
                  : 'Show all ' + actions.length + ' items'}
              </button>
            )}
            {!actions.length && (
              <p>
                {failed
                  ? 'Some checks could not be completed.'
                  : !data
                    ? 'Waiting for complete reports'
                    : 'No open items in the available reports.'}
              </p>
            )}
          </section>
          <div className="so-stats">
            {can('academics:read') && (
              <Link to="/admin/student-profiles">
                Active students<strong>{d.students}</strong>
                {!admissions
                  ? 'School enrolment'
                  : admissions + ' admitted in 30 days'}
              </Link>
            )}
            {can('users:read') && (
              <Link to="/admin/staff-contacts">
                Active staff<strong>{data?.staff ?? '—'}</strong>
                {!joins ? 'Staff directory' : joins + ' hired in 30 days'}
                {can('staff:attendance:read') &&
                  d.staff.currentlyClockedIn > 0 && (
                    <div>{d.staff.currentlyClockedIn} active shifts</div>
                  )}
              </Link>
            )}
            {can('records:read') && pulse && total > 0 && left < total && (
              <>
                <Link to={paths.roll}>
                  Classes marked
                  <strong>
                    {pulse
                      ? classes.length - missing.length + ' / ' + classes.length
                      : '—'}
                  </strong>
                  Enrolled classes
                </Link>
                <Link to={paths.roll}>
                  Present or late
                  <strong>
                    {!pulse || left === total ? '—' : here + ' / ' + total}
                  </strong>
                  {!pulse
                    ? 'Awaiting data'
                    : !total
                      ? 'No enrolments'
                      : left
                        ? left + ' unmarked'
                        : pulse.absentStudents.length + ' absent'}
                </Link>
              </>
            )}
          </div>
          {finance && (
            <Link
              className="dash-cash"
              to="/admin#reports"
              onClick={() => {
                choosePeriod('term');
                window.scrollTo(0, 0);
              }}
            >
              <span>
                {data?.termFees ? 'Collected this term' : 'Collected to date'}
              </span>
              <strong>
                {cash(data?.termFees?.collected ?? f.collected)} →
              </strong>
            </Link>
          )}
        </>
      )}
      {reports && finance && (
        <section className="so-panel so-fees">
          <div className="so-line">
            <h3>Fee collection</h3>
            {data?.termFees && (
              <select
                aria-label="Fee period"
                value={feePeriod}
                onChange={(e) => choosePeriod(e.target.value)}
              >
                <option value="all">All time</option>
                <option value="term">Current term</option>
              </select>
            )}
          </div>
          <p>
            {termOnly
              ? data?.term?.name + ' · Term-specific bills only'
              : 'All time'}{' '}
            · excludes pending and rejected bills
          </p>
          <strong>{cash(f.collected)}</strong> of {cash(f.billed)} billed
          <progress
            aria-label="Fees collected"
            max={f.billed || 1}
            value={f.collected}
          />
          <div className="so-line">
            <span>
              {f.billed
                ? Math.round((100 * f.collected) / f.billed) + '% collected'
                : 'No bills'}
            </span>
            <Link to={paths.fees}>{cash(f.outstanding)} outstanding →</Link>
          </div>
          {!termOnly && data?.receipts && (
            <Link className="so-row" to={paths.paid}>
              Received today{' '}
              <span>
                {cash(data.receipts.find((r) => r._id === day)?.value ?? 0)}
              </span>
            </Link>
          )}
        </section>
      )}
      {tools && (
        <>
          {data?.code && (
            <section className="home-access">
              <SchoolAccess code={data.code} />
            </section>
          )}
          <nav aria-label="Quick actions">
            {(
              [
                ['academics:enroll', 'Enrol student', '/admin/students'],
                ['users:manage', 'Manage users', '/admin/users'],
                ['finance:manage', 'Record payment', paths.paid],
                ['finance:manage', 'Create invoice', paths.fees],
                ['content:manage', 'Announcements', '/content-management'],
                ['reports:read', 'Run report', '/admin/reports'],
              ] as const
            ).map(
              ([p, label, path]) =>
                can(p) && (
                  <Link key={label} to={path}>
                    {label} →
                  </Link>
                ),
            )}
          </nav>
        </>
      )}
      {reports && data && (
        <>
          <details className="so-panel">
            <summary>School trends</summary>
            <Trends data={data} />
          </details>
          <div className="so-grid">
            <details className="so-panel">
              <summary>School calendar</summary>
              {upcoming.length ? (
                upcoming.slice(0, 6).map(([date, label], i) => (
                  <p key={i}>
                    <b>{stamp(date)}</b> {label}
                  </p>
                ))
              ) : (
                <p>No upcoming dates in the available records.</p>
              )}
            </details>
            {data.activity && (
              <details className="so-panel">
                <summary>Recent activity</summary>
                {!data.activity.length && <p>No recent changes recorded.</p>}
                {data.activity.map((r, i) => (
                  <p key={i}>
                    <b>
                      {r.action
                        .replace(/[._]/g, ' ')
                        .replace(/^./, (c) => c.toUpperCase())}
                    </b>{' '}
                    ·{' '}
                    {new Date(r.createdAt).toLocaleString('en-GB', {
                      timeZone: zone,
                    })}
                  </p>
                ))}
                <Link to="/admin/audit-logs">Audit trail →</Link>
              </details>
            )}
          </div>
        </>
      )}
      {reports && !!classes.length && (
        <details className="so-panel">
          <summary>Class sizes and published results</summary>
          {!data?.performance?.length && (
            <p>No current-term results available.</p>
          )}
          {classes.map((c) => {
            const result = data?.performance?.find((r) => r._id === c._id);
            return (
              <p key={c._id}>
                {c.name} · {c.enrolled} enrolled{' '}
                {result &&
                  ' · ' +
                    result.published +
                    ' published · Average ' +
                    (result.average?.toFixed(1) ?? '—')}
                <progress
                  aria-label={c.name + ' share of enrolment'}
                  max={total}
                  value={c.enrolled}
                />
              </p>
            );
          })}
        </details>
      )}
    </div>
  );
}
