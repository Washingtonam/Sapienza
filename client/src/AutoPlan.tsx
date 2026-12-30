import { useEffect, useRef, useState } from 'react';
import {
  createTeachingAssignment,
  teachingAssignments,
  timetable,
  type SchoolClass,
  type SchoolSubject,
  type TeacherStaff,
  type TeachingAssignmentRecord as Assignment,
  type Week,
  type PeriodInput,
} from './api';
import './auto-plan.css';

function shuffle<T>(values: T[]) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
type Control = { busy: boolean; wait: (busy: boolean) => void };
function useBatch({ busy, wait }: Control) {
  const [message, say] = useState('');
  const stop = useRef(false);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );
  async function run(total: number, save: (index: number) => Promise<void>) {
    stop.current = false;
    wait(true);
    let done = 0;
    try {
      while (done < total && !stop.current) {
        say('Saving ' + (done + 1) + ' of ' + total + '… Keep this page open.');
        await save(done);
        done++;
      }
      say(
        done +
          ' saved. ' +
          (done < total
            ? 'Stopped early. Generate again for remaining gaps.'
            : ''),
      );
    } catch (e) {
      say(
        done +
          ' saved before the error. ' +
          (e instanceof Error ? e.message : 'Save failed.') +
          ' Refresh before generating again.',
      );
    } finally {
      wait(false);
    }
  }
  return {
    run,
    say,
    status: (
      <div role="status">
        {message}{' '}
        {busy && message && (
          <button onClick={() => (stop.current = true)}>
            Stop after current item
          </button>
        )}
      </div>
    ),
  };
}
type Pair = { classId: string; subjectId: string; staffId: string };
export function AutoTeachers(
  props: Control & {
    classes: SchoolClass[];
    teachers: TeacherStaff[];
    subjects: SchoolSubject[];
    assignments: Assignment[];
    reload: () => void;
  },
) {
  const { classes, teachers, subjects, assignments, busy } = props;
  const [rows, set] = useState<Pair[]>([]);
  const { run, say, status } = useBatch(props);
  const active = new Set(teachers.map((t) => t._id));
  const covered = (list: Assignment[], c: string, s: string) =>
    list.some(
      (a) =>
        a.classId?._id === c &&
        a.subjectId?._id === s &&
        active.has(a.staffId?._id),
    );
  const [query, search] = useState('');
  const [limit, more] = useState(20);
  const section = (c: SchoolClass) => c.section || c.level || c._id;
  const specialty = (c: SchoolClass, s: string) => section(c) + '/' + s;
  const profiles = new Map<string, Set<string>>();
  for (const a of assignments) {
    const c = classes.find((c) => c._id === a.classId?._id);
    if (!c || !a.staffId || !a.subjectId) continue;
    const list = profiles.get(a.staffId._id) ?? new Set<string>();
    list.add(specialty(c, a.subjectId._id));
    profiles.set(a.staffId._id, list);
  }
  const keyOf = (r: Pair) =>
    specialty(
      classes.find((c) => c._id === r.classId)!,
      r.subjectId,
    );
  const matches = rows.filter((r) => {
    const c = classes.find((c) => c._id === r.classId)!;
    const t = teachers.find((t) => t._id === r.staffId);
    return [
      section(c),
      c.name,
      subjects.find((s) => s._id === r.subjectId)?.name,
      t?.userId.firstName,
      t?.userId.lastName,
      t?.employeeNumber,
      !r.staffId ? 'unassigned' : '',
    ]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  });
  function generate() {
    if (!teachers.length) return say('Add active teachers first.');
    const next: Pair[] = [];
    const pending = new Map<string, Pair[]>();
    for (const c of classes)
      for (const subjectId of new Set(c.plannedSubjects)) {
        if (
          !subjects.some((s) => s._id === subjectId) ||
          covered(assignments, c._id, subjectId)
        )
          continue;
        const key = specialty(c, subjectId);
        const group = pending.get(key) ?? [];
        group.push({ classId: c._id, subjectId, staffId: '' });
        pending.set(key, group);
      }
    const free = shuffle(teachers.filter((t) => !profiles.has(t._id)));
    const load = new Map(
      teachers.map((t) => [
        t._id,
        assignments.filter((a) => a.staffId?._id === t._id).length,
      ]),
    );
    for (const [key, group] of shuffle([...pending])) {
      const pool = teachers.filter((t) => profiles.get(t._id)?.has(key));
      if (!pool.length && free.length) pool.push(free.pop()!);
      for (const row of shuffle(group)) {
        const t = shuffle(pool).sort(
          (a, b) => load.get(a._id)! - load.get(b._id)!,
        )[0];
        if (t) {
          row.staffId = t._id;
          load.set(t._id, load.get(t._id)! + 1);
        }
        next.push(row);
      }
    }
    search('');
    more(20);
    next.sort((a, b) => Number(!!b.staffId) - Number(!!a.staffId));
    set(next);
    say(
      next.length
        ? ''
        : classes.some((c) => c.plannedSubjects?.length)
          ? 'No open subjects found. Use Reassign below to change a teacher or Reset assignments to start over.'
          : 'Add subjects to your class plans first.',
    );
  }
  const chosen = rows.filter((r) => r.staffId);
  const proposedKeys = new Map<string, Set<string>>();
  for (const r of chosen) {
    const keys = proposedKeys.get(r.staffId) ?? new Set<string>();
    keys.add(keyOf(r));
    proposedKeys.set(r.staffId, keys);
  }
  function exception(r: Pair, id: string) {
    const p = profiles.get(id);
    return p
      ? !p.has(keyOf(r))
      : [...(proposedKeys.get(id) ?? [])].some((k) => k !== keyOf(r));
  }
  const exceptions = chosen.filter((r) => exception(r, r.staffId)).length;
  async function save() {
    if (
      exceptions &&
      !confirm(
        'Save ' +
          exceptions +
          ' assignments outside the suggested specialty? Verify the teachers are qualified for these subjects and sections.',
      )
    )
      return;
    let current: Assignment[] = [];
    await run(chosen.length, async (i) => {
      if (!i) {
        current = (await teachingAssignments()).assignments;
        const ids = new Set(classes.map((c) => c._id));
        const signature = (list: Assignment[]) =>
          list
            .filter((a) => ids.has(a.classId?._id))
            .map((a) => a._id + '-' + a.staffId?._id)
            .sort()
            .join(',');
        if (signature(current) !== signature(assignments))
          throw Error('Assignments changed. Refresh before generating again.');
      }
      const row = chosen[i];
      if (covered(current, row.classId, row.subjectId))
        throw Error('An assignment changed.');
      await createTeachingAssignment(row);
    });
    set([]);
    props.reload();
  }
  return (
    <section className="auto-plan">
      <strong>Fill unassigned subjects</strong>
      <p>
        Match saved subjects and sections first. Check new teachers’
        qualifications before saving.
      </p>
      <button disabled={busy} onClick={generate}>
        {rows.length ? 'Randomize' : 'Auto-assign teachers'}
      </button>
      {!!rows.length && (
        <>
          <p>
            {chosen.length} proposed · {rows.length - chosen.length} unassigned.
            Randomize replaces unsaved suggestions. Saving includes all proposed
            rows, even when filtered.
          </p>
          {rows.length > chosen.length && (
            <p>
              Some subjects have no available specialist.{' '}
              <button
                onClick={() => {
                  search('unassigned');
                  more(20);
                }}
              >
                Show unassigned
              </button>{' '}
              or choose another teacher manually.
            </p>
          )}
          {exceptions > 0 && (
            <p role="alert">
              {exceptions} outside the suggested specialty. Verify before
              saving.
            </p>
          )}
          <label>
            Search preview
            <input
              type="search"
              placeholder="Teacher, section, class, subject or unassigned"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                more(20);
              }}
            />
          </label>
          <div className="auto-list">
            {matches.slice(0, limit).map((r) => {
              const c = classes.find((c) => c._id === r.classId)!;
              return (
                <label key={r.classId + r.subjectId}>
                  {section(c)} · {c.name} ·{' '}
                  {subjects.find((s) => s._id === r.subjectId)?.name}
                  <select
                    disabled={busy}
                    value={r.staffId}
                    onChange={(e) =>
                      set(
                        rows.map((x) =>
                          x === r ? { ...x, staffId: e.target.value } : x,
                        ),
                      )
                    }
                  >
                    <option value="">Unassigned</option>
                    {[...teachers]
                      .sort(
                        (a, b) =>
                          Number(exception(r, a._id)) -
                          Number(exception(r, b._id)),
                      )
                      .map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.userId.firstName} {t.userId.lastName} ·{' '}
                          {t.employeeNumber}
                          {exception(r, t._id)
                            ? ' · Outside specialty'
                            : profiles.has(t._id)
                              ? ''
                              : ' · Verify specialty'}
                        </option>
                      ))}
                  </select>
                </label>
              );
            })}
            {!matches.length && <p>No matching suggestions.</p>}
            {matches.length > limit && (
              <button onClick={() => more(limit + 20)}>
                Load more ({matches.length - limit} remaining)
              </button>
            )}
          </div>
          <button disabled={busy || !chosen.length} onClick={save}>
            Save {chosen.length}{' '}
            {chosen.length === 1 ? 'assignment' : 'assignments'}
          </button>
          <button disabled={busy} onClick={() => set([])}>
            Discard preview
          </button>
        </>
      )}
      {status}
    </section>
  );
}
const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
type Lesson = PeriodInput & { classId: string; subjectId: string };
const conflict = (a: Lesson, b: Week['slots'][number] | Lesson) =>
  a.day === b.day &&
  a.start < b.end &&
  a.end > b.start &&
  (a.staffId === b.staffId || a.classId === b.classId);
function time(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, '0') +
    ':' +
    String(n % 60).padStart(2, '0')
  );
}
export function AutoWeek(
  props: Control & {
    days: number[];
    classes: SchoolClass[];
    available: Assignment[];
    week: Week;
    term: string;
    update: (week: Week) => void;
  },
) {
  const { days, classes, available, week, term, busy, update } = props;
  const [scope, choose] = useState('');
  const [times, change] = useState('08:00, 08:40, 09:20, 10:30, 11:10, 11:50');
  const [length, duration] = useState(40);
  const [rows, set] = useState<Lesson[]>([]);
  const [omitted, count] = useState(0);
  const { run, say, status } = useBatch(props);
  const starts = [...new Set(times.split(',').map((t) => t.trim()))].sort();
  function end(t: string) {
    return time(+t.slice(0, 2) * 60 + +t.slice(3) + length);
  }
  const groups = classes.filter((c) => !scope || scope === c._id);
  function generate() {
    if (
      !Number.isInteger(length) ||
      length < 1 ||
      starts.some(
        (t, i) =>
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ||
          end(t) >= '24:00' ||
          (i && end(starts[i - 1]) > t),
      )
    )
      return say(
        'Use non-overlapping start times in HH:MM format and a positive duration.',
      );
    const next: Lesson[] = [];
    const all: (Lesson | Week['slots'][number])[] = [...week.slots];
    const counts = new Map<string, number>();
    function track(b: (typeof all)[number]) {
      const key = b.classId + '/' + b.subjectId;
      for (const k of [key, key + '/' + b.day])
        counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    all.forEach(track);
    let missed = 0;
    for (const day of days)
      for (const start of starts)
        for (const c of shuffle(groups)) {
          if (
            all.some(
              (b) =>
                b.classId === c._id &&
                b.day === day &&
                start < b.end &&
                end(start) > b.start,
            )
          )
            continue;
          const candidates = shuffle(
            available.filter((a) => a.classId._id === c._id),
          )
            .map((a) => ({
              day,
              start,
              end: end(start),
              staffId: a.staffId._id,
              assignmentId: a._id,
              classId: c._id,
              subjectId: a.subjectId._id,
            }))
            .filter((x) => !all.some((b) => conflict(x, b)));
          const previous = rows.find(
            (x) => x.classId === c._id && x.day === day && x.start === start,
          );
          const score = (x: Lesson) => {
            const key = x.classId + '/' + x.subjectId;
            return (
              (counts.get(key + '/' + day) ?? 0) * 100 +
              (counts.get(key) ?? 0) +
              (previous?.assignmentId === x.assignmentId ? 0.5 : 0)
            );
          };
          const best = candidates.sort((a, b) => score(a) - score(b))[0];
          if (best) {
            next.push(best);
            all.push(best);
            track(best);
          } else missed++;
        }
    count(missed);
    set(next);
    say(
      next.length
        ? ''
        : missed
          ? 'No available teachers for these periods. Check teaching assignments and blocks.'
          : 'No open periods in this selection.',
    );
  }
  const clashes = rows.some(
    (r, i) =>
      week.slots.some((b) => conflict(r, b)) ||
      rows.some((b, j) => i !== j && conflict(r, b)),
  );
  async function save() {
    let latest = week;
    await run(rows.length, async (i) => {
      const { day, start, end, staffId, assignmentId } = rows[i];
      latest = await timetable(term, {
        revision: latest.revision,
        slot: { day, start, end, staffId, assignmentId },
      });
    });
    update(latest);
    set([]);
  }
  return (
    <section className="auto-plan">
      <strong>Fill open periods</strong>
      <p>
        Use saved teaching assignments across school days. Leave breaks out of
        the start times. Existing lessons and teacher blocks stay in place.
      </p>
      <fieldset disabled={busy || !!rows.length}>
        <label>
          Classes
          <select value={scope} onChange={(e) => choose(e.target.value)}>
            <option value="">All classes</option>
            {classes.map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period starts
          <input value={times} onChange={(e) => change(e.target.value)} />
        </label>
        <label>
          Minutes
          <input
            type="number"
            min="1"
            value={length}
            onChange={(e) => duration(+e.target.value)}
          />
        </label>
      </fieldset>
      <button disabled={busy} onClick={generate}>
        {rows.length ? 'Randomize' : 'Auto-assign lessons'}
      </button>
      {!!rows.length && (
        <>
          <p>
            {rows.length} proposed lessons · {omitted} periods without an
            available teacher. Change a lesson or remove it to leave the period
            free.
          </p>
          <div className="auto-list">
            {rows.map((r, i) => (
              <label
                data-clash={
                  week.slots.some((b) => conflict(r, b)) ||
                  rows.some((b, j) => i !== j && conflict(r, b))
                }
                key={r.classId + r.day + r.start}
              >
                {names[r.day]} {r.start} ·{' '}
                {classes.find((c) => c._id === r.classId)?.name}
                <select
                  disabled={busy}
                  value={r.assignmentId}
                  onChange={(e) => {
                    const a = available.find((x) => x._id === e.target.value);
                    set(
                      a
                        ? rows.map((x, j) =>
                            i === j
                              ? {
                                  ...x,
                                  assignmentId: a._id,
                                  staffId: a.staffId._id,
                                  subjectId: a.subjectId._id,
                                }
                              : x,
                          )
                        : rows.filter((_, j) => j !== i),
                    );
                  }}
                >
                  <option value="">Remove lesson</option>
                  {available
                    .filter((a) => a.classId._id === r.classId)
                    .map((a) => (
                      <option value={a._id} key={a._id}>
                        {a.subjectId.name} · {a.staffId.userId.firstName}{' '}
                        {a.staffId.userId.lastName}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
          {clashes && (
            <p role="alert">
              Teacher clash. Change the highlighted lessons or randomize again.
            </p>
          )}
          <button disabled={busy || clashes} onClick={save}>
            Save draft timetable
          </button>
          <button disabled={busy} onClick={() => set([])}>
            Discard preview
          </button>
        </>
      )}
      {status}
    </section>
  );
}
