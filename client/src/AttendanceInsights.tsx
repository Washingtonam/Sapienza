import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AttendanceCommand } from './api';
import type { Group } from './attendance-summary';
import { totals, trends } from './attendance-trends';
import './attendance-insights.css';

const pct = (n: number | null) =>
  n === null ? '—' : Math.round(n * 10) / 10 + '%';
const label = (day: string) =>
  new Date(day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
export function AttendanceInsights({
  date,
  groups,
  insights,
}: {
  date: string;
  groups: Group[];
  insights: NonNullable<AttendanceCommand['insights']>;
}) {
  const [windowDays, period] = useState(7);
  const [mode, filter] = useState('all');
  const [search, find] = useState('');
  const selected = new Map(groups.map((g) => [g._id, g.name]));
  const inScope = (r: { classId: string }) => selected.has(r.classId);
  const records = insights.daily.filter(inScope);
  const terms = insights.terms.filter(inScope);
  const { days, current, prior, change } = trends(date, records);
  const visible = days.slice(-windowDays);
  const rate = totals(
    records.filter((r) => r.date >= visible[0].date && r.date <= date),
  );
  const alerts = insights.followUps
    .filter(inScope)
    .sort(
      (a, b) =>
        b.absent.length - a.absent.length ||
        b.late.length - a.late.length ||
        a.name.localeCompare(b.name),
    );
  const threshold = insights.threshold;
  const results = alerts.filter(
    (s) =>
      (mode === 'all' ||
        (mode === 'late' ? s.late : s.absent).length >= threshold) &&
      [s.name, s.admissionNumber, selected.get(s.classId)]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  return (
    <div className="ati">
      <details>
        <summary>
          Attendance trends <span>{pct(current.rate)} · 7 days</span>
        </summary>
        <div className="ati-body">
          <div className="ca-controls">
            <label>
              Trend period
              <select
                value={windowDays}
                onChange={(e) => period(Number(e.target.value))}
              >
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </label>
            <strong>
              {label(visible[0].date)} – {label(date)} · {pct(rate.rate)}
            </strong>
          </div>
          <p>
            {rate.marked
              ? rate.attended +
                ' attended out of ' +
                rate.marked +
                ' eligible daily marks.'
              : 'No eligible marks in this period.'}{' '}
            Dashes indicate no eligible marks.
          </p>
          <div
            className={'ati-chart ' + (windowDays === 30 ? 'ati-month' : '')}
          >
            {visible.map((d) => (
              <div
                key={d.date}
                title={label(d.date) + ' · ' + pct(d.rate)}
                aria-label={label(d.date) + ' · ' + pct(d.rate)}
              >
                <span>
                  {d.rate === null
                    ? '—'
                    : windowDays === 7
                      ? Math.round(d.rate) + '%'
                      : ''}
                </span>
                <div>
                  <i style={{ height: (d.rate ?? 0) + '%' }} />
                </div>
                <small>{windowDays === 7 ? label(d.date) : ''}</small>
              </div>
            ))}
          </div>
          <p>
            Last 7 days <b>{pct(current.rate)}</b> · Previous 7 days{' '}
            <b>{pct(prior.rate)}</b>
            {change !== null && (
              <>
                {' '}
                · {change > 0 ? '+' : ''}
                {change} percentage points
              </>
            )}
          </p>
          <p>
            {terms.length ? (
              <>
                {terms[0].name} since {label(terms[0].start)} ·{' '}
                <b>{pct(totals(terms).rate)}</b>
              </>
            ) : (
              'No term-to-date rate available for this date.'
            )}
          </p>
          <details>
            <summary>Daily breakdown</summary>
            {visible
              .slice()
              .reverse()
              .map((d) => (
                <div className="ati-line" key={d.date}>
                  <span>{label(d.date)}</span>
                  <span>
                    {d.attended} / {d.marked} attended
                  </span>
                  <strong>{pct(d.rate)}</strong>
                </div>
              ))}
          </details>
        </div>
      </details>
      <details className={alerts.length ? 'ati-alert' : ''}>
        <summary>
          Students needing follow-up <span>{alerts.length} · 30 days</span>
        </summary>
        <div className="ati-body">
          <p>
            {threshold} or more recorded absences or late arrivals from{' '}
            {label(days[0].date)} to {label(date)}. Excused and unmarked days
            are excluded. This list does not send messages.
          </p>
          <div className="ca-controls">
            <label>
              Follow-up reason
              <select value={mode} onChange={(e) => filter(e.target.value)}>
                <option value="all">All reasons</option>
                <option value="absent">Repeated absences</option>
                <option value="late">Frequent lateness</option>
              </select>
            </label>
            <label>
              Search follow-ups
              <input
                type="search"
                placeholder="Student, number or class"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
            </label>
          </div>
          {!results.length && <p>No students match these criteria.</p>}
          {results.map((s) => (
            <details key={s.studentId}>
              <summary>
                <b>
                  {s.name} · {selected.get(s.classId)}
                </b>
                <span>
                  {s.absent.length} absent · {s.late.length} late
                </span>
              </summary>
              <p>
                {s.admissionNumber} · Select a date to check the class register.
              </p>
              {(['absent', 'late'] as const).map(
                (k) =>
                  s[k].length > 0 && (
                    <div key={k} className="ati-dates">
                      <strong>{k === 'absent' ? 'Absent' : 'Late'}</strong>
                      {s[k].map((d) => (
                        <Link
                          key={d}
                          to={
                            '?' +
                            new URLSearchParams({ classId: s.classId, date: d })
                          }
                        >
                          {label(d)}
                        </Link>
                      ))}
                    </div>
                  ),
              )}
              {s.guardianContacts.map((g, i) => (
                <p key={i}>
                  {g.name} · {g.relationship}
                  {g.isPrimaryContact ? ' · Primary contact' : ''}{' '}
                  {g.phoneNumber && (
                    <a href={'tel:' + g.phoneNumber}>{g.phoneNumber}</a>
                  )}{' '}
                  <a href={'mailto:' + g.email}>{g.email}</a>
                </p>
              ))}
              {!s.guardianContacts.length && <p>No active guardian linked.</p>}
            </details>
          ))}
        </div>
      </details>
    </div>
  );
}
