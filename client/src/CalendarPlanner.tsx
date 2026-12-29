import { useState } from 'react';
import {
  saveCalendar,
  type CalendarEvent,
  type CalendarTerm,
  type SchoolYear,
  type SchoolTerm,
} from './api';
import './calendar-planner.css';

const names = ['First Term', 'Second Term', 'Third Term'];
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const iso = (date: Date) => date.toISOString().slice(0, 10);
const shift = (day: string, n: number) =>
  iso(new Date(Date.parse(day) + n * 86400000));
function monday(year: number, month: number, date: number) {
  const day = new Date(Date.UTC(year, month - 1, date));
  return shift(iso(day), (8 - day.getUTCDay()) % 7);
}
function template(year: number): CalendarTerm[] {
  return [
    monday(year, 9, 7),
    monday(year + 1, 1, 5),
    monday(year + 1, 4, 14),
  ].map((start, i) => {
    const end = shift(start, [95, 81, 95][i]);
    const mid = shift(start, i === 1 ? 35 : 42);
    const events: CalendarEvent[] = [
      { kind: 'Midterm break', start: mid, end: shift(mid, 4), label: '' },
      { kind: 'Exams', start: shift(end, -11), end: shift(end, -2), label: '' },
    ];
    if (i !== 1) {
      const holiday = i === 0 ? year + '-10-01' : year + 1 + '-05-01';
      events.unshift({
        kind: 'Holiday',
        start: holiday,
        end: holiday,
        label: i === 0 ? 'Independence Day' : 'Workers’ Day',
      });
    }
    return { start, end, events };
  });
}
function count(t: CalendarTerm, weekdays: number[]) {
  let total = 0;
  if (
    !t.start ||
    !t.end ||
    t.start >= t.end ||
    Date.parse(t.end) - Date.parse(t.start) > 366 * 86400000
  )
    return '—';
  for (let day = t.start; day <= t.end; day = shift(day, 1)) {
    if (
      weekdays.includes(new Date(day).getUTCDay()) &&
      !t.events.some(
        (e) => (e.kind === 'Holiday' || e.kind === 'Midterm break') && e.start <= day && day <= e.end,
      )
    )
      total++;
  }
  return total;
}
export function CalendarPlanner({
  selected,
  terms,
  saved,
  wizard,
}: {
  selected?: SchoolYear;
  terms: SchoolTerm[];
  saved?: (id: string) => void;
  wizard?: {
    initial: number;
    next: (draft: import('./api').SessionDraft) => void;
  };
}) {
  const now = new Date();
  const current = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  const base = Number(selected?.startsAt?.slice(0, 4)) || current;
  const [mode, setMode] = useState<'new' | 'edit' | undefined>(wizard ? 'new' : undefined);
  const [year, setYear] = useState(wizard?.initial ?? current);
  const [rows, setRows] = useState<CalendarTerm[]>(() =>
    wizard ? template(wizard.initial) : [],
  );
  const [week, choose] = useState<number[]>(wizard ? [1, 2, 3, 4, 5] : []);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const editing = mode === 'edit';
  function begin(edit: boolean, y: number) {
    const data = template(y);
    setRows(
      data.map((t, i) => {
        const old = edit ? terms.find((s) => s.order === i + 1) : undefined;
        return old
          ? {
              id: old._id,
              updatedAt: old.updatedAt,
              start: old.startsAt?.slice(0, 10) ?? t.start,
              end: old.endsAt?.slice(0, 10) ?? t.end,
              events: old.events ?? [],
            }
          : t;
      }),
    );
    setMode(edit ? 'edit' : 'new');
    setYear(y);
    choose(edit && selected?.weekdays ? selected.weekdays : [1, 2, 3, 4, 5]);
    fail('');
  }
  function update(i: number, patch: Partial<CalendarTerm>) {
    setRows(rows.map((t, j) => (i === j ? { ...t, ...patch } : t)));
    fail('');
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !week.length) return;
    if (wizard) {
      if (
        rows.some(
          (t, i) =>
            t.end <= t.start ||
            (i > 0 && rows[i - 1].end >= t.start) ||
            t.events.some(
              (e, j) =>
                e.start < t.start ||
                e.end > t.end ||
                e.start > e.end ||
                t.events
                  .slice(0, j)
                  .some((o) => e.kind !== 'School event' && o.kind !== 'School event' && o.start <= e.end && o.end >= e.start),
            ),
        )
      ) {
        fail(
          'Check term order, overlapping events and events outside their term.',
        );
        return;
      }
      fail('');
      wizard.next({ year, terms: rows, weekdays: week });
      return;
    }
    const title = editing ? selected?.name : year + '/' + (year + 1);
    if (
      !window.confirm(
        (editing
          ? 'Save all three terms for '
          : 'Create a planned session with three terms for ') +
          title +
          '? The active session will stay unchanged.',
      )
    )
      return;
    wait(true);
    fail('');
    try {
      const result = await saveCalendar({
        year,
        sessionId: editing ? selected?._id : undefined,
        terms: rows,
        weekdays: week,
      });
      saved?.(result.schoolYearId);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save calendar.');
    } finally {
      wait(false);
    }
  }
  return (
    <section id={wizard ? undefined : 'calendar'} className="ng-plan">
      <header>
        <div>
          <small>ACADEMIC CALENDAR</small>
          <h2>Nigerian three-term calendar</h2>
        </div>
        {!mode && (
          <div className="ng-actions">
            <button
              className="primary"
              onClick={() =>
                begin(
                  false,
                  selected
                    ? Math.min(2098, Math.max(current, base + 1))
                    : current,
                )
              }
            >
              Plan new session
            </button>
            {selected && selected.status !== 'closed' && (
              <button onClick={() => begin(true, base)}>
                Review {selected.name}
              </button>
            )}
          </div>
        )}
      </header>
      {!mode ? (
        <p>
          Plan September to July in one step, or review the selected session’s
          terms and working days.
        </p>
      ) : (
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <p>
              Suggested dates only. Check your state and school calendar,
              including public holidays. Editing dates here does not change
              existing attendance records.
            </p>
            {editing ? (
              <strong>
                {selected?.name} · {selected?.startsAt?.slice(0, 10)} –{' '}
                {selected?.endsAt?.slice(0, 10)}
              </strong>
            ) : (
              <label>
                Session
                <select
                  value={year}
                  onChange={(e) => begin(false, Number(e.target.value))}
                >
                  {Array.from({ length: 99 }, (_, i) => 2000 + i).map((y) => (
                    <option key={y} value={y}>
                      {y}/{y + 1}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <strong>Attendance days</strong>
            <div className="ng-week">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d}>
                  <input
                    type="checkbox"
                    checked={week.includes(d)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...week, d]
                          : week.filter((n) => n !== d),
                      )
                    }
                  />
                  {days[d]}
                </label>
              ))}
            </div>
            <small>
              Planned days exclude holidays and midterm breaks. Exams count as
              school days.
            </small>
            {rows.map((t, i) => {
              function editEvent(index: number, patch: Partial<CalendarEvent>) {
                update(i, {
                  events: t.events.map((event, k) =>
                    k === index ? { ...event, ...patch } : event,
                  ),
                });
              }
              return (
                <section key={i} className="ng-term">
                  <header>
                    <strong>
                      {terms.find((s) => editing && s.order === i + 1)?.name ||
                        names[i]}{' '}
                      {editing && !t.id ? '· New' : ''}
                    </strong>
                    <span>{count(t, week)} planned days</span>
                  </header>
                  <div className="ng-dates">
                    <label>
                      Resumption
                      <input
                        required
                        type="date"
                        value={t.start}
                        onChange={(e) => update(i, { start: e.target.value })}
                      />
                    </label>
                    <label>
                      Closing
                      <input
                        required
                        type="date"
                        value={t.end}
                        onChange={(e) => update(i, { end: e.target.value })}
                      />
                    </label>
                  </div>
                  <details>
                    <summary>
                      School events, breaks, exams and holidays ({t.events.length})
                    </summary>
                    {t.events.map((event, k) => (
                      <div className="ng-event" key={k}>
                        <label>
                          Event
                          <select
                            value={event.kind}
                            onChange={(e) =>
                              editEvent(k, {
                                kind: e.target.value as CalendarEvent['kind'],
                              })
                            }
                          >
                            {['Holiday', 'Midterm break', 'Exams', 'School event'].map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Label
                          <input
                            maxLength={80}
                            value={event.label}
                            placeholder="Optional"
                            onChange={(e) =>
                              editEvent(k, { label: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          From
                          <input
                            required
                            type="date"
                            value={event.start}
                            onChange={(e) =>
                              editEvent(k, { start: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          Through
                          <input
                            required
                            type="date"
                            value={event.end}
                            onChange={(e) =>
                              editEvent(k, { end: e.target.value })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            update(i, {
                              events: t.events.filter((_, j) => k !== j),
                            })
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        update(i, {
                          events: [
                            ...t.events,
                            {
                              kind: 'Holiday',
                              label: '',
                              start: t.start,
                              end: t.start,
                            },
                          ],
                        })
                      }
                    >
                      Add event
                    </button>
                  </details>
                </section>
              );
            })}
            {!week.length && (
              <p role="alert">Select at least one attendance day.</p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="ng-actions">
              <button className="primary" disabled={busy || !week.length}>
                {wizard
                  ? 'Continue to classes'
                  : busy
                    ? 'Saving…'
                    : editing
                      ? 'Save calendar'
                      : 'Create planned session'}
              </button>
              {!wizard && (
                <button type="button" onClick={() => setMode(undefined)}>
                  Cancel
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
