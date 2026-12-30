import { useState, useEffect } from 'react';
import { communications, type Communication } from './api';
import { ConfirmationReport } from './ConfirmationReport';
import { reportCsv } from './reportCsv';
import { NoticeBadges } from './NoticeBadges';
import './communications.css';

const stamp = (date: string) =>
  new Date(date).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Lagos',
  }) + ' WAT';
const audience = (r: Communication) =>
  r.audience === 'classes'
    ? (r.classTarget === 'both' ? 'Students and parents' : r.classTarget) +
      ' · ' +
      r.classNames?.join(', ')
    : r.audience;
function download(rows: Communication[]) {
  reportCsv('announcement-engagement', [
    [
      'Notice',
      'Audience',
      'Published (WAT)',
      'Eligible accounts',
      'Marked as read',
      'Unread',
      'Confirmed',
      'Pending',
    ],
    ...rows.map((r) => [
      r.title,
      audience(r),
      stamp(r.publishAt),
      r.total,
      r.read,
      r.unread,
      r.acknowledged,
      r.pending,
    ]),
  ]);
}
export function Communications({ canReport }: { canReport: boolean }) {
  const [data, set] = useState<Awaited<ReturnType<typeof communications>>>();
  const [error, fail] = useState('');
  const [version, reload] = useState(0);
  const [query, search] = useState('');
  const [filter, choose] = useState('all');
  useEffect(() => {
    let active = true;
    fail('');
    set(undefined);
    communications()
      .then((d) => {
        if (active) set(d);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [version]);
  const rows = (data?.rows ?? []).filter(
    (r) =>
      (filter === 'all' || (filter === 'pending' ? !!r.pending : !!r.unread)) &&
      (r.title + ' ' + audience(r))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const sum = (field: 'total' | 'read' | 'pending' | 'acknowledged') =>
    rows.reduce((a, r) => a + (r[field] ?? 0), 0);
  const total = sum('total'),
    read = sum('read'),
    pending = sum('pending'),
    confirmed = sum('acknowledged');
  return (
    <section className="comms">
      <header>
        <div>
          <h3>Communication overview</h3>
          {data && (
            <small>Live announcements · Updated {stamp(data.asOf)}</small>
          )}
        </div>
        <button disabled={!data && !error} onClick={() => reload(version + 1)}>
          Refresh
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p role="status">Loading reports…</p>
      ) : (
        <>
          <div className="comms-controls">
            <input
              type="search"
              aria-label="Search announcements"
              placeholder="Search notices or classes"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Filter announcements"
              value={filter}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="all">All live notices</option>
              <option value="pending">Pending confirmations</option>
              <option value="unread">Unread notices</option>
            </select>
            <button disabled={!rows.length} onClick={() => download(rows)}>
              Download summary CSV
            </button>
          </div>
          <div className="comms-totals">
            <div>
              Live notices<strong>{rows.length}</strong>
              <small>Matching filters</small>
            </div>
            <div>
              Marked as read
              <strong>
                {total ? Math.round((read * 100) / total) + '%' : '—'}
              </strong>
              <small>
                {read} of {total} · {total - read} unread
              </small>
            </div>
            <div>
              Pending confirmations<strong>{pending}</strong>
              <small>
                {confirmed} confirmed · {pending + confirmed} requested
              </small>
            </div>
          </div>
          <small>
            Each active account counts once per eligible notice. Marking all as
            read does not confirm receipt.
          </small>
          {!rows.length && (
            <p>
              {data.rows.length
                ? 'No notices match these filters.'
                : 'No live announcements yet.'}
            </p>
          )}
          {rows.map((r) => (
            <article key={r._id}>
              <div className="comms-row">
                <div>
                  <NoticeBadges item={r} />
                  <strong>{r.title}</strong>
                  <small>
                    {audience(r)} · {stamp(r.publishAt)}
                  </small>
                </div>
                <div>
                  {r.read} of {r.total} marked as read
                  <progress
                    aria-label="Read progress"
                    value={r.read}
                    max={r.total || 1}
                  />
                </div>
                <div>
                  {r.requireAcknowledgement ? (
                    <>
                      <strong>{r.pending} pending</strong>
                      <small>{r.acknowledged} confirmed</small>
                    </>
                  ) : (
                    'No confirmation requested'
                  )}
                </div>
              </div>
              {canReport && r.requireAcknowledgement && (
                <ConfirmationReport notice={r} />
              )}
            </article>
          ))}
        </>
      )}
    </section>
  );
}
