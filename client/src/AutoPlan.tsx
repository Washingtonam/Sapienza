import { BellPicker, readBells } from './BellPicker';
import { clock, periods } from './bell-times';
import { band, distribute, family, type Mode } from './teacher-planner';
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
  const [mode, setMode] = useState<Mode>('Balanced');
  const [maximum, setMaximum] = useState('');
  const cap = maximum ? Number(maximum) : Infinity;
  const sections = new Map(classes.map((c) => [c._id, section(c)]));
  const families = new Map(subjects.map((s) => [s._id, family(s.name)]));
  const sectionOf = (r: Pair) => sections.get(r.classId) ?? r.classId;
  const area = (r: Pair) => families.get(r.subjectId) ?? r.subjectId;
  const saved: Pair[] = assignments.flatMap((a) =>
    a.staffId && a.classId && a.subjectId
      ? [
          {
            staffId: a.staffId._id,
            classId: a.classId._id,
            subjectId: a.subjectId._id,
          },
        ]
      : [],
  );
  const profiles = new Set(saved.map((r) => r.staffId));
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
    if (maximum && (!Number.isInteger(cap) || cap < 1))
      return say('Enter a whole number above zero or leave the limit blank.');
    const jobs: Pair[] = [];
    for (const c of classes)
      for (const subjectId of new Set(c.plannedSubjects)) {
        if (families.has(subjectId) && !covered(assignments, c._id, subjectId))
          jobs.push({ classId: c._id, subjectId, staffId: '' });
      }
    const next = distribute(
      jobs,
      saved,
      teachers.map((t) => t._id),
      mode,
      cap,
      sectionOf,
      area,
    );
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
  const totals = teachers
    .map((t) => ({
      ...t,
      total: [...saved, ...chosen].filter((r) => r.staffId === t._id).length,
    }))
    .sort((a, b) => b.total - a.total);
  const average = (saved.length + chosen.length) / Math.max(1, teachers.length);
  const high = (n: number) => n > cap || n > Math.ceil(average * 1.25);
  const gaps = [...new Set(rows.filter((r) => !r.staffId).map(sectionOf))];
  const history = new Map(
    teachers.map((t) => [t._id, saved.filter((r) => r.staffId === t._id)]),
  );
  for (const r of chosen)
    if (!history.get(r.staffId)?.length) history.set(r.staffId, [r]);
  function exception(r: Pair, id: string) {
    const prior = history.get(id) ?? [];
    return (
      !!prior.length &&
      !prior.some((h) =>
        mode === 'Strict'
          ? sectionOf(h) === sectionOf(r) && h.subjectId === r.subjectId
          : band(sectionOf(h)) === band(sectionOf(r)) && area(h) === area(r),
      )
    );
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
      <fieldset disabled={busy || !!rows.length}>
        <label>
          Assignment mode
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as Mode);
              say('');
            }}
          >
            <option>Balanced</option>
            <option>Strict</option>
            <option>Flexible</option>
          </select>
        </label>
        <label>
          Maximum assignments per teacher
          <input
            type="number"
            min="1"
            placeholder="No limit"
            value={maximum}
            onChange={(e) => setMaximum(e.target.value)}
          />
        </label>
      </fieldset>
      <p>
        {mode === 'Balanced'
          ? 'Prefer related subjects and share the workload. Review unrelated matches before saving.'
          : mode === 'Strict'
            ? 'Keep each teacher with one subject in one section.'
            : 'Give the lightest workload priority, even across unrelated subjects.'}{' '}
        {mode !== 'Strict' &&
          'Junior and senior secondary can share teachers. Primary stays separate.'}
      </p>
      {rows.length > 0 && (
        <small>Discard the preview to change these settings.</small>
      )}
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
          <details className="ta-load">
            <summary>
              Teacher workload · {totals[totals.length - 1]?.total}–
              {totals[0]?.total} assignments per teacher
            </summary>
            <p>
              Counts saved and proposed class–subject pairs. Review teachers
              more than 25% above the average, rounded up. Lesson hours may
              vary.
            </p>
            {totals.map((t) => (
              <div key={t._id}>
                <span>
                  {t.userId.firstName} {t.userId.lastName}
                </span>
                <strong>
                  {t.total} {high(t.total) && ' · Review'}
                </strong>
              </div>
            ))}
          </details>
          {totals.some((t) => high(t.total)) && (
            <p role="status">
              Uneven workload. Review the highest totals before saving or
              consider additional teaching staff.
            </p>
          )}
          {rows.length > chosen.length && (
            <p>
              Gaps in {gaps.join(', ')}.{' '}
              {mode === 'Strict'
                ? 'Try Balanced mode or add specialist teachers.'
                : 'Consider hiring more teachers for these sections or reviewing staff availability.'}{' '}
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
          {totals.some(
            (t) => t.total > cap && chosen.some((r) => r.staffId === t._id),
          ) && (
            <p role="alert">
              A manual selection exceeds your limit. Reassign it before saving.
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
          <button
            disabled={
              busy ||
              !chosen.length ||
              totals.some(
                (t) => t.total > cap && chosen.some((r) => r.staffId === t._id),
              )
            }
            onClick={save}
          >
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
export function AutoWeek(
  props: Control & {
    days: number[];
    classes: SchoolClass[];
    available: Assignment[];
    week: Week;
    term: string;
    update: (week: Week, group: string) => void;
    preview: (active: boolean) => void;
    selected: string;
  },
) {
  const { days, classes, available, week, term, busy, update } = props;
  const [scope, choose] = useState('');
  const [bells, setBells] = useState(() => readBells(term));
  const plan = periods(bells);
  const enabled = plan.blocks.filter(
    (p) => p.kind === 'lesson' && !bells.skip.includes(p.start),
  );
  const starts = enabled.map((p) => clock(p.start));
  function end(t: string) {
    return clock(enabled[starts.indexOf(t)].end);
  }
  const [rows, set] = useState<Lesson[]>([]);
  const [message, say] = useState('');
  const [dayFilter, filterDay] = useState<number>();
  const [focus, select] = useState('');
  const [saving, mark] = useState(false);
  const [removed, remove] = useState(0);
  function finish() {
    set([]);
    props.preview(false);
    remove(0);
  }
  const setPreview = (next: Lesson[]) => {
    set(next);
    props.preview(!!next.length);
  };
  const className = (id: string) => classes.find((c) => c._id === id)?.name;
  const focusClass = scope || focus || groupsDefault();
  function groupsDefault() {
    return props.selected || classes[0]?._id || '';
  }

  const groups = classes.filter((c) => !scope || scope === c._id);
  function generate() {
    if (plan.error || !days.length)
      return say(plan.error || 'Select school days in Session and terms.');
    try {
      localStorage.setItem('bells:' + term, JSON.stringify(bells));
    } catch {}
    const next: Lesson[] = [];
    const all: (Lesson | Week['slots'][number])[] = [...week.slots];
    const counts = new Map<string, number>();
    function track(b: (typeof all)[number]) {
      const key = b.classId + '/' + b.subjectId;
      for (const k of [key, key + '/' + b.day])
        counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    all.forEach(track);
    if (!groups.length) return say('Set up classes in this session first.');
    const prior = new Map(
      rows.map((r) => [
        r.classId + '/' + r.day + '/' + r.start,
        r.assignmentId,
      ]),
    );
    const coverage = new Map(
      groups.map((c) => [
        c._id,
        week.slots.filter((s) => s.classId === c._id).length,
      ]),
    );
    for (const day of days)
      for (const start of starts) {
        const stop = end(start);
        const occupied = week.slots.filter(
          (b) => b.day === day && start < b.end && stop > b.start,
        );
        const choices = new Map<string, Lesson[]>();
        for (const c of shuffle(groups)) {
          if (occupied.some((b) => b.classId === c._id)) continue;
          const candidates = shuffle(
            available.filter(
              (a) =>
                a.classId._id === c._id &&
                !occupied.some((b) => b.staffId === a.staffId._id),
            ),
          ).map((a) => ({
            day,
            start,
            end: stop,
            staffId: a.staffId._id,
            assignmentId: a._id,
            classId: c._id,
            subjectId: a.subjectId._id,
          }));
          const previous = prior.get(c._id + '/' + day + '/' + start);
          const score = (x: Lesson) => {
            const key = x.classId + '/' + x.subjectId;
            return (
              (counts.get(key + '/' + day) ?? 0) * 100 +
              (counts.get(key) ?? 0) +
              (previous === x.assignmentId ? 0.5 : 0)
            );
          };
          choices.set(
            c._id,
            candidates.sort((a, b) => score(a) - score(b)),
          );
        }
        // Re-route a flexible class to a free teacher before leaving another class empty.
        const used = new Map<string, Lesson>();
        function place(id: string, seen: Set<string>): boolean {
          const options = choices.get(id) ?? [];
          for (const x of options)
            if (!used.has(x.staffId)) {
              used.set(x.staffId, x);
              return true;
            }
          for (const x of options) {
            if (seen.has(x.staffId)) continue;
            seen.add(x.staffId);
            const old = used.get(x.staffId)!;
            if (place(old.classId, seen)) {
              used.set(x.staffId, x);
              return true;
            }
          }
          return false;
        }
        for (const id of [...choices.keys()].sort(
          (a, b) =>
            coverage.get(a)! - coverage.get(b)! ||
            choices.get(a)!.length - choices.get(b)!.length,
        ))
          place(id, new Set());
        for (const best of used.values()) {
          next.push(best);
          track(best);
          coverage.set(best.classId, coverage.get(best.classId)! + 1);
        }
      }
    remove(0);
    filterDay(undefined);
    setPreview(next);
    const preferred = scope || focus || props.selected;
    select(
      next.some((r) => r.classId === preferred)
        ? preferred
        : (next[0]?.classId ?? ''),
    );
    say(
      next.length
        ? ''
        : groups.some((c) =>
              starts.some((start) =>
                days.some(
                  (day) =>
                    !week.slots.some(
                      (s) =>
                        s.classId === c._id &&
                        s.day === day &&
                        start < s.end &&
                        end(start) > s.start,
                    ),
                ),
              ),
            )
          ? 'No available teacher for the remaining periods. Check subject assignments and teacher availability.'
          : 'All selected periods already have lessons. See the saved week below.',
    );
  }
  const conflicting = new Set(
    rows.filter(
      (r, i) =>
        week.slots.some((b) => conflict(r, b)) ||
        rows.some((b, j) => i !== j && conflict(r, b)),
    ),
  );
  const clashes = conflicting.size > 0;
  const gaps = rows.length
    ? groups
        .map((c) => {
          const missing = days.flatMap((d) =>
            starts
              .filter(
                (t) =>
                  !week.slots.some(
                    (s) =>
                      s.classId === c._id &&
                      s.day === d &&
                      t < s.end &&
                      end(t) > s.start,
                  ) &&
                  !rows.some(
                    (s) => s.classId === c._id && s.day === d && s.start === t,
                  ),
              )
              .map((t) => names[d] + ' ' + t),
          );
          return {
            name: c.name,
            missing,
            assigned: available.some((a) => a.classId._id === c._id),
          };
        })
        .filter((g) => g.missing.length)
    : [];
  async function save() {
    props.wait(true);
    mark(true);
    say('');
    try {
      if (rows.length > 5000)
        throw Error(
          'Choose individual classes to save up to 5,000 lessons at once.',
        );
      const result = await timetable(term, {
        revision: week.revision,
        lessons: rows.map(({ day, start, end, staffId, assignmentId }) => ({
          day,
          start,
          end,
          staffId,
          assignmentId,
        })),
      });
      update(result, focusClass);
      finish();
      say(
        'Saved ' +
          rows.length +
          ' lessons across ' +
          new Set(rows.map((r) => r.day)).size +
          ' days. Review the saved timetable below.',
      );
    } catch (e) {
      say(
        (e instanceof Error ? e.message : 'Could not confirm save.') +
          ' Preview retained. Retry or refresh the timetable to check the saved version.',
      );
    } finally {
      props.wait(false);
      mark(false);
    }
  }
  return (
    <section className="auto-plan">
      <strong>Plan the week · {days.map((d) => names[d]).join(' / ')}</strong>
      <p>
        Choose a preset or adjust the day below. Existing lessons and teacher
        blocks stay in place.
      </p>
      {days.length === 1 && (
        <p role="alert">
          Only {names[days[0]]} is enabled. Check{' '}
          <a href="#calendar">Session and terms</a> to add more school days.
        </p>
      )}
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
        <BellPicker
          value={bells}
          days={days.length}
          onChange={(v) => {
            setBells(v);
            say('');
          }}
        />
      </fieldset>
      {week.slots.some(
        (s) =>
          s.classId &&
          groups.some((c) => c._id === s.classId) &&
          !enabled.some(
            (p) => clock(p.start) === s.start && clock(p.end) === s.end,
          ),
      ) && (
        <p role="status">
          Some saved lessons fall outside the selected periods. Review them
          below if you need to move them. Auto-assign only fills open periods.
        </p>
      )}
      <button disabled={busy || !!plan.error} onClick={generate}>
        {rows.length ? 'Randomize' : 'Auto-assign lessons'}
      </button>
      <p role="status">
        {saving ? 'Saving the entire draft together…' : message}
      </p>
      {!!rows.length && (
        <>
          <h3>
            Preview · {rows.length} new lessons across {groups.length}{' '}
            {groups.length === 1 ? 'class' : 'classes'}
          </h3>
          <p>
            Choose a day to filter the preview. Select it again to see the full
            week.
          </p>
          <div className="week-counts">
            {days.map((d) => (
              <button
                type="button"
                aria-pressed={dayFilter === d}
                onClick={() => filterDay(dayFilter === d ? undefined : d)}
                key={d}
              >
                <b>{names[d]}</b>
                <span>{rows.filter((r) => r.day === d).length} new</span>
              </button>
            ))}
          </div>
          {!!gaps.length && (
            <details className="week-gaps">
              <summary>
                {gaps.reduce((n, g) => n + g.missing.length, 0)} open periods in{' '}
                {gaps.length} classes
              </summary>
              <p>
                Check teacher availability, subject assignments and any lessons
                removed from this preview.
              </p>
              {gaps.map((g) => (
                <p key={g.name}>
                  <b>{g.name}</b> ·{' '}
                  {g.assigned
                    ? g.missing.join(', ')
                    : 'No active teaching assignments'}
                </p>
              ))}
            </details>
          )}
          <label>
            Preview class
            <select value={focusClass} onChange={(e) => select(e.target.value)}>
              {groups.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} · {rows.filter((r) => r.classId === c._id).length}{' '}
                  new
                </option>
              ))}
            </select>
          </label>
          <p>
            {dayFilter === undefined ? 'Full week' : names[dayFilter]} · Saving
            includes all days and classes in this preview.
            {removed > 0
              ? ' Removed ' + removed + ' lessons from this preview.'
              : ''}
          </p>
          <div className="auto-list" key={focusClass + dayFilter}>
            {days
              .filter((d) => dayFilter === undefined || dayFilter === d)
              .map((d) => (
                <div key={d}>
                  <strong>
                    {names[d]} ·{' '}
                    {
                      rows.filter(
                        (r) => r.classId === focusClass && r.day === d,
                      ).length
                    }{' '}
                    new ·{' '}
                    {
                      week.slots.filter(
                        (r) => r.classId === focusClass && r.day === d,
                      ).length
                    }{' '}
                    saved
                  </strong>
                  {rows.map(
                    (r, i) =>
                      r.classId === focusClass &&
                      r.day === d && (
                        <label
                          data-clash={conflicting.has(r)}
                          key={r.classId + r.day + r.start}
                        >
                          {r.start}–{r.end}
                          <select
                            disabled={busy}
                            value={r.assignmentId}
                            onChange={(e) => {
                              const a = available.find(
                                (x) => x._id === e.target.value,
                              );
                              if (!a) remove(removed + 1);
                              setPreview(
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
                                  {a.subjectId.name} ·{' '}
                                  {a.staffId.userId.firstName}{' '}
                                  {a.staffId.userId.lastName}
                                </option>
                              ))}
                          </select>
                        </label>
                      ),
                  )}
                </div>
              ))}
          </div>
          {clashes && (
            <p role="alert">
              Teacher clash in{' '}
              {[
                ...new Set([...conflicting].map((r) => className(r.classId))),
              ].join(', ')}
              . Change the highlighted lessons or randomize again.
            </p>
          )}
          <button disabled={busy || clashes} onClick={save}>
            Save draft timetable
          </button>
          <button
            disabled={busy}
            onClick={() => {
              finish();
              say('');
            }}
          >
            Discard preview
          </button>
        </>
      )}
    </section>
  );
}
