import { useSearchParams } from 'react-router-dom';
import { useState, useEffect } from 'react';
import {
  calendarPreview,
  schoolCalendars,
  shareCalendar,
  type SchoolDate,
  type SchoolCalendarData,
} from './api';
import './school-calendar.css';

const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Lagos' }).format(
    new Date(),
  );
const format = (s: string) =>
  new Date(s).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const covers = (e: SchoolDate, d: string) => e.start <= d && d <= e.end;
function Dates({ items }: { items: SchoolDate[] }) {
  const now = today();
  return (
    <div className="sc-dates">
      {items.map((e, i) => (
        <article key={i}>
          <small>
            {format(e.start)}
            {e.end !== e.start ? ' – ' + format(e.end) : ''}
            {covers(e, now) && ' · Today'}
          </small>
          <strong>{e.label || e.kind}</strong>
          <span>
            {e.term}
            {e.label ? ' · ' + e.kind : ''}
          </span>
        </article>
      ))}
      {!items.length && <p>No dates match this view.</p>}
    </div>
  );
}
export function CalendarSharing({ year }: { year: string }) {
  const [draft, set] = useState<Awaited<ReturnType<typeof calendarPreview>>>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  async function run(publish?: boolean) {
    if (busy) return;
    if (
      publish !== undefined &&
      (!draft ||
        !confirm(
          publish
            ? 'Publish all saved dates for ' +
                draft.name +
                ' to everyone signed in at this school?'
            : 'Withdraw this session calendar from all portals? Saved dates will remain.',
        ))
    )
      return;
    wait(true);
    fail('');
    tell('');
    try {
      if (publish !== undefined && draft) {
        await shareCalendar(year, draft.token, publish);
        tell(publish ? 'Calendar published.' : 'Calendar withdrawn.');
      }
      set(await calendarPreview(year));
    } catch (e) {
      set(undefined);
      fail(e instanceof Error ? e.message : 'Unable to load calendar.');
    } finally {
      wait(false);
    }
  }
  return (
    <details open className="sc-share">
      <summary>Publish school calendar</summary>
      <p>
        Save your dates in the calendar planner first. Everyone signed in at
        this school can see published dates. Later edits stay private until you
        publish again.
      </p>
      <button disabled={busy} onClick={() => run()}>
        {draft ? 'Refresh preview' : 'Preview saved dates'}
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {draft && (
        <>
          <h3>
            {draft.name} · {draft.items.length} dates
          </h3>
          <p>
            {draft.publishedAt
              ? 'Last published ' + format(draft.publishedAt)
              : 'Unpublished'}
          </p>
          <Dates items={draft.items} />
          <div className="sc-tools">
            <button
              disabled={busy || !draft.items.length}
              onClick={() => run(true)}
            >
              Publish dates
            </button>
            {draft.publishedAt && (
              <button disabled={busy} onClick={() => run(false)}>
                Withdraw calendar
              </button>
            )}
          </div>
        </>
      )}
    </details>
  );
}

export function SchoolCalendar() {
  const [params] = useSearchParams();
  const session = params.get('session');
  const requested = params.get('date') ?? '';
  const [data, set] = useState<SchoolCalendarData[]>();
  const [index, select] = useState(0);
  const [error, fail] = useState(false);
  const [refresh, reload] = useState(0);
  useEffect(() => {
    let active = true;
    schoolCalendars()
      .then((r) => {
        if (active) {
          set(r.calendars);
          select(
            Math.max(
              0,
              r.calendars.findIndex((c) => (c._id ?? c.name) === session),
            ),
          );
        }
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [refresh, session]);
  return (
    <section className="sc-page">
      <div className="sc-tools">
        <h2>School calendar</h2>
        {data && data.length > 0 && (
          <label>
            Session
            <select
              value={index}
              onChange={(e) => select(Number(e.target.value))}
            >
              {data.map((c, i) => (
                <option key={i} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          onClick={() => {
            set(undefined);
            select(0);
            fail(false);
            reload((x) => x + 1);
          }}
        >
          Refresh
        </button>
      </div>
      {error ? (
        <p role="alert">Unable to load school dates. Refresh to try again.</p>
      ) : !data ? (
        <p>Loading dates…</p>
      ) : data[index] ? (
        <Agenda
          key={index + requested}
          items={data[index].items}
          initialDay={
            (data[index]._id ?? data[index].name) === session &&
            /^\d{4}-\d{2}-\d{2}$/.test(requested) &&
            data[index].items.some((e) => covers(e, requested))
              ? requested
              : ''
          }
        />
      ) : (
        <p>No school calendar has been published yet.</p>
      )}
    </section>
  );
}

function Agenda({
  items,
  initialDay,
}: {
  items: SchoolDate[];
  initialDay: string;
}) {
  const now = today();
  const first = items.find((e) => e.end >= now) ?? items[0];
  const [month, move] = useState(
    (
      initialDay || (first && covers(first, now) ? now : (first?.start ?? now))
    ).slice(0, 7),
  );
  const [term, filter] = useState('');
  const [kind, choose] = useState('');
  const [scope, view] = useState(
    items.some((e) => e.end >= now) ? 'Upcoming' : 'All dates',
  );
  const [day, pick] = useState(initialDay);
  const cursor = new Date(month + '-01');
  const offset = (cursor.getUTCDay() + 6) % 7;
  const count = new Date(
    Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0),
  ).getUTCDate();
  function shift(n: number) {
    cursor.setUTCMonth(cursor.getUTCMonth() + n);
    move(cursor.toISOString().slice(0, 7));
    pick('');
    view('Month');
  }
  const dates = items.filter(
    (e) => (!term || term === e.term) && (!kind || kind === e.kind),
  );
  const visible = dates.filter((e) =>
    day
      ? covers(e, day)
      : scope === 'All dates' ||
        (scope === 'Upcoming'
          ? e.end >= now
          : e.start.slice(0, 7) <= month && e.end.slice(0, 7) >= month),
  );
  return (
    <>
      <div className="sc-tools">
        <label>
          Term
          <select
            value={term}
            onChange={(e) => {
              const next = items.find(
                (i) =>
                  (!e.target.value || i.term === e.target.value) &&
                  (!kind || kind === i.kind),
              );
              if (next) move(next.start.slice(0, 7));
              filter(e.target.value);
              view('All dates');
              pick('');
            }}
          >
            <option value="">All terms</option>
            {[...new Set(items.map((e) => e.term))].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Event type
          <select
            value={kind}
            onChange={(e) => {
              const next = items.find(
                (i) =>
                  (!e.target.value || i.kind === e.target.value) &&
                  (!term || term === i.term),
              );
              if (next) move(next.start.slice(0, 7));
              choose(e.target.value);
              view('All dates');
              pick('');
            }}
          >
            <option value="">All events</option>
            {[...new Set(items.map((e) => e.kind))].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="sc-layout">
        <section className="sc-month">
          <div className="sc-tools">
            <button aria-label="Previous month" onClick={() => shift(-1)}>
              ‹
            </button>
            <strong>
              {cursor.toLocaleDateString('en-GB', {
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </strong>
            <button aria-label="Next month" onClick={() => shift(1)}>
              ›
            </button>
          </div>
          <div className="sc-grid">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <small key={i}>{d}</small>
            ))}
            {Array.from({ length: offset }, (_, i) => (
              <span key={'empty' + i} />
            ))}
            {Array.from({ length: count }, (_, i) => {
              const d = month + '-' + String(i + 1).padStart(2, '0');
              const hits = dates.filter((e) => covers(e, d));
              return (
                <button
                  key={d}
                  aria-label={format(d) + ' · ' + hits.length + ' events'}
                  aria-current={d === now ? 'date' : undefined}
                  aria-pressed={day === d}
                  className={hits.length ? 'sc-mark' : ''}
                  onClick={() => {
                    pick(d === day ? '' : d);
                    view('Month');
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p>Highlighted dates have events. Select a day to see details.</p>
        </section>
        <section>
          <div className="sc-tools">
            {['Upcoming', 'Month', 'All dates'].map((s) => (
              <button
                key={s}
                aria-pressed={!day && scope === s}
                onClick={() => {
                  view(s);
                  pick('');
                }}
              >
                {s}
              </button>
            ))}
          </div>
          {day && <h3>{format(day)}</h3>}
          <Dates items={visible} />
        </section>
      </div>
    </>
  );
}
