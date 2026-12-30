import { AutoWeek } from './AutoPlan';
import { useState, useEffect, useRef } from 'react';
import { ClassOptions } from './ClassOptions';
import {
  timetable,
  publishTimetable,
  type SchoolYear,
  type SchoolClass,
  type SchoolTerm,
  type TeacherStaff,
  type TeachingAssignmentRecord,
  type WeeklyPeriod,
  type Week,
  type PeriodInput,
  type SchoolSubject,
} from './api';
import './weekly.css';

type Props = {
  initialTerm?: string;
  year: SchoolYear;
  terms: SchoolTerm[];
  classes: SchoolClass[];
  teachers: TeacherStaff[];
  assignments: TeachingAssignmentRecord[];
  subjects: SchoolSubject[];
};
const names = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
function teacherName(t?: TeacherStaff) {
  return t?.userId
    ? t.userId.firstName + ' ' + t.userId.lastName
    : 'Unavailable teacher';
}
export function WeeklyTimetable(props: Props) {
  const [selected, select] = useState(props.initialTerm ?? '');
  const terms = [...props.terms].sort((a, b) => a.order - b.order);
  const term = terms.find((t) => t._id === selected) ?? terms[0];
  return (
    <details open className="week-plan">
      <summary>
        Weekly timetable <span>Classes &amp; teacher availability</span>
      </summary>
      {!term ? (
        <p>
          <a href="#setup-terms">Add a term</a> to start scheduling.
        </p>
      ) : (
        <>
          <label>
            Timetable term
            <select value={term._id} onChange={(e) => select(e.target.value)}>
              {terms.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <Schedule key={term._id} {...props} term={term._id} />
        </>
      )}
    </details>
  );
}

function Schedule({
  year,
  classes,
  teachers,
  assignments,
  subjects,
  term,
}: Props & { term: string }) {
  const days = year.weekdays ?? [1, 2, 3, 4, 5];
  const [preview, setPreview] = useState(false);
  const [week, setWeek] = useState<Week>();
  const [reload, refresh] = useState(0);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [mode, view] = useState('class');
  const [group, choose] = useState(classes[0]?._id ?? '');
  const [teacher, pick] = useState(teachers[0]?._id ?? '');
  const [draft, edit] = useState<PeriodInput & { key?: string }>();
  const [message, tell] = useState('');
  const staff = (id: string) => teachers.find((t) => t._id === id);
  const available = assignments.filter(
    (a) =>
      a.classId &&
      a.subjectId &&
      a.staffId &&
      staff(a.staffId._id) &&
      classes.some((c) => c._id === a.classId._id),
  );
  const options = available.filter((a) =>
    mode === 'class' ? a.classId._id === group : teacher === a.staffId._id,
  );
  const chosen = options.find((a) => a._id === draft?.assignmentId);
  const blocked = draft && !draft.assignmentId;
  const editable = year.status !== 'closed' && !week?.submittedBy;
  const submitTo =
    week?.mode === 'head'
      ? 'head teacher'
      : week?.mode === 'admin'
        ? 'administrator'
        : '';
  useEffect(() => {
    let active = true;
    fail('');
    setWeek(undefined);
    timetable(term)
      .then((w) => {
        if (active) setWeek(w);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [term, reload]);
  function reset() {
    edit(undefined);
    tell('');
    fail('');
  }
  const editor = useRef<HTMLFormElement>(null);
  function begin(day: number, block = false, item?: WeeklyPeriod) {
    reset();
    const a = options[0];
    requestAnimationFrame(() =>
      editor.current?.scrollIntoView({ block: 'center' }),
    );
    edit(
      item
        ? {
            day,
            start: item.start,
            end: item.end,
            staffId: item.staffId,
            key: item.key,
            assignmentId: item.assignmentId,
          }
        : {
            day,
            start: '08:00',
            end: '08:40',
            staffId: block ? teacher : a?.staffId._id,
            assignmentId: block ? undefined : a?._id,
          },
    );
  }
  async function save(replace?: string, slot?: PeriodInput) {
    if (!week || busy) return;
    wait(true);
    fail('');
    tell('');
    try {
      setWeek(
        await timetable(term, { revision: week.revision, replace, slot }),
      );
      edit(undefined);
      tell(slot ? 'Weekly period saved.' : 'Weekly period removed.');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not save period.');
    } finally {
      wait(false);
    }
  }
  async function release(publish: boolean, recall = false) {
    if (
      !week ||
      busy ||
      !window.confirm(
        recall
          ? 'Return this submission to draft?'
          : publish && submitTo
            ? 'Submit all saved lessons to the ' +
              submitTo +
              ' for review? Editing will pause until review or recall.'
            : publish
              ? 'Publish all saved lessons for this term across every class? Teachers, students and linked parents will see this version.'
              : 'Withdraw the entire term timetable from all portals? Saved periods will remain.',
      )
    )
      return;
    wait(true);
    fail('');
    tell('');
    try {
      const next = await publishTimetable(
        term,
        week.revision,
        publish,
        recall ? 'return' : undefined,
        recall ? 'Recalled for editing.' : undefined,
      );
      setWeek(next);
      if (recall || next.submittedBy) return;
      tell(publish ? 'Term timetable published.' : 'Timetable withdrawn.');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update publication.');
    } finally {
      wait(false);
    }
  }
  const visible =
    week?.slots
      .filter((s) =>
        mode === 'class' ? s.classId === group : s.staffId === teacher,
      )
      .sort((a, b) => a.start.localeCompare(b.start)) ?? [];
  const conflict =
    draft &&
    week?.slots.find(
      (s) =>
        s.key !== draft.key &&
        s.day === draft.day &&
        s.start < draft.end &&
        s.end > draft.start &&
        (s.staffId === draft.staffId ||
          (chosen?.classId._id && s.classId === chosen.classId._id)),
    );
  const invalid =
    draft &&
    (!draft.start ||
      !draft.end ||
      draft.start >= draft.end ||
      !days.includes(draft.day) ||
      !staff(draft.staffId) ||
      (!blocked && !chosen));
  const columns = [...new Set([...days, ...visible.map((s) => s.day)])].sort(
    (a, b) => ((a + 6) % 7) - ((b + 6) % 7),
  );
  return (
    <>
      <div className="week-tools">
        {week && !preview && (
          <>
            <label>
              View by
              <select
                disabled={busy}
                value={mode}
                onChange={(e) => {
                  reset();
                  view(e.target.value);
                }}
              >
                <option value="class">Class</option>
                <option value="teacher">Teacher</option>
              </select>
            </label>
            {mode === 'class' ? (
              <label>
                Timetable class
                <select
                  disabled={busy}
                  value={group}
                  onChange={(e) => {
                    reset();
                    choose(e.target.value);
                  }}
                >
                  <ClassOptions classes={classes} />
                </select>
              </label>
            ) : (
              <label>
                Teacher
                <select
                  disabled={busy}
                  value={teacher}
                  onChange={(e) => {
                    reset();
                    pick(e.target.value);
                  }}
                >
                  {teachers.map((t) => (
                    <option key={t._id} value={t._id}>
                      {teacherName(t)} · {t.employeeNumber}
                    </option>
                  ))}
                  {[
                    ...new Set(
                      week.slots
                        .filter((s) => !staff(s.staffId))
                        .map((s) => s.staffId),
                    ),
                  ].map((id) => (
                    <option key={id} value={id}>
                      Inactive · {id.slice(-5)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </>
        )}
        <button
          disabled={busy}
          onClick={() => {
            reset();
            if (
              preview &&
              !confirm('Discard the preview and reload the saved week?')
            )
              return;
            setPreview(false);
            refresh((n) => n + 1);
          }}
        >
          Refresh timetable
        </button>
      </div>
      {week?.submittedBy && (
        <div className="week-tools">
          <strong>Awaiting review</strong>
          <span>Editing paused. The published timetable stays unchanged.</span>
          {week.admin && <a href="/timetable-reviews">Review queue</a>}
          <button disabled={busy} onClick={() => release(true, true)}>
            Recall draft
          </button>
        </div>
      )}
      {week?.feedback && <p role="status">Returned · {week.feedback}</p>}
      {week && editable && !draft && (
        <AutoWeek
          days={days}
          classes={classes}
          available={available}
          week={week}
          term={term}
          busy={busy}
          wait={wait}
          selected={group}
          preview={setPreview}
          update={(data, id) => {
            setWeek(data);
            choose(id);
            view('class');
            reset();
            requestAnimationFrame(() =>
              document
                .getElementById('saved-week')
                ?.scrollIntoView({ block: 'start' }),
            );
          }}
        />
      )}
      {week && editable && !preview && (
        <div className="week-tools">
          <strong>
            {week.publishedAt
              ? week.publishedRevision === week.revision
                ? 'Published'
                : 'Published · draft changes pending'
              : 'Draft only'}
          </strong>
          <span>
            {week.slots.filter((s) => s.assignmentId).length} lessons across all
            classes
          </span>
          <button
            className="week-save"
            disabled={
              busy ||
              !!draft ||
              !week.mode ||
              !week.slots.some((s) => s.assignmentId) ||
              week.publishedRevision === week.revision
            }
            onClick={() => release(true)}
          >
            {submitTo
              ? 'Submit to ' + submitTo
              : week.publishedAt
                ? 'Publish changes'
                : 'Publish term'}
          </button>
          {week.admin && week.publishedAt && (
            <button disabled={busy || !!draft} onClick={() => release(false)}>
              Withdraw timetable
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {week && !preview && (
        <>
          <div id="saved-week">
            <h3>
              Saved week ·{' '}
              {mode === 'class'
                ? classes.find((c) => c._id === group)?.name
                : teacherName(staff(teacher))}
            </h3>
            <p>
              {visible.filter((s) => s.assignmentId).length} lessons ·{' '}
              {
                columns.filter((d) =>
                  visible.some((s) => s.day === d && s.assignmentId),
                ).length
              }{' '}
              of {columns.length} days with lessons
            </p>
            <div className="week-counts">
              {columns.map((d) => (
                <a
                  key={d}
                  href={'#period-' + d}
                  onClick={(e) => {
                    e.preventDefault();
                    document
                      .getElementById('period-' + d)
                      ?.scrollIntoView({ block: 'center' });
                  }}
                >
                  <b>{names[d].slice(0, 3)}</b>
                  <span>
                    {
                      visible.filter((s) => s.day === d && s.assignmentId)
                        .length
                    }
                  </span>
                </a>
              ))}
            </div>
          </div>
          <p>
            Repeats weekly · West Africa Time ·{' '}
            {editable
              ? 'Use Teacher view to block unavailable times.'
              : week.submittedBy
                ? 'Under review'
                : 'Closed session · read only'}
          </p>
          {editable && !options.length && (
            <p>
              <a href="#teaching">Assign a subject and an active teacher</a>{' '}
              before adding lessons.
            </p>
          )}
          {draft && (
            <form
              ref={editor}
              onSubmit={(e) => {
                e.preventDefault();
                if (!invalid && !conflict)
                  save(draft.key, {
                    day: draft.day,
                    start: draft.start,
                    end: draft.end,
                    staffId: draft.staffId,
                    assignmentId: draft.assignmentId,
                  });
              }}
            >
              <strong>
                {blocked ? 'Teacher unavailable' : 'Weekly lesson'}
              </strong>
              <div className="week-tools">
                {!blocked && (
                  <label>
                    Teaching assignment
                    <select
                      required
                      value={chosen?._id ?? ''}
                      onChange={(e) => {
                        const a = options.find((t) => t._id === e.target.value);
                        if (a)
                          edit({
                            ...draft,
                            assignmentId: a._id,
                            staffId: a.staffId._id,
                          });
                      }}
                    >
                      <option disabled value="">
                        Choose assignment
                      </option>
                      {options.map((a) => (
                        <option key={a._id} value={a._id}>
                          {a.subjectId.name} ·{' '}
                          {mode === 'class'
                            ? teacherName(staff(a.staffId._id))
                            : a.classId.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Day
                  <select
                    value={draft.day}
                    onChange={(e) =>
                      edit({ ...draft, day: Number(e.target.value) })
                    }
                  >
                    {columns.map((d) => (
                      <option disabled={!days.includes(d)} key={d} value={d}>
                        {names[d]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Start
                  <input
                    required
                    type="time"
                    value={draft.start}
                    onChange={(e) => edit({ ...draft, start: e.target.value })}
                  />
                </label>
                <label>
                  End
                  <input
                    required
                    type="time"
                    value={draft.end}
                    onChange={(e) => edit({ ...draft, end: e.target.value })}
                  />
                </label>
                <button
                  className="week-save"
                  disabled={busy || !!invalid || !!conflict}
                >
                  Save period
                </button>
                <button disabled={busy} type="button" onClick={() => reset()}>
                  Cancel
                </button>
              </div>
              {invalid ? (
                <p role="alert">
                  Choose a current assignment, school day and valid time range.
                </p>
              ) : (
                conflict && (
                  <p role="alert">
                    {chosen && conflict.classId === chosen.classId._id
                      ? 'Class already booked'
                      : 'Teacher unavailable'}{' '}
                    · {conflict.start}–{conflict.end}
                  </p>
                )
              )}
            </form>
          )}
          <div className="week-grid">
            {columns.map((day) => (
              <section id={'period-' + day} key={day}>
                <strong>{names[day]}</strong>
                {!visible.some((s) => s.day === day && s.assignmentId) && (
                  <small>No lessons scheduled</small>
                )}
                {visible
                  .filter((s) => s.day === day)
                  .map((s) => (
                    <article
                      key={s.key}
                      className={s.assignmentId ? '' : 'week-block'}
                    >
                      <small>
                        {s.start}–{s.end}
                      </small>
                      <b>
                        {s.assignmentId
                          ? (subjects.find((x) => x._id === s.subjectId)
                              ?.name ?? 'Unknown subject')
                          : 'Unavailable'}
                      </b>
                      {s.assignmentId &&
                        (mode === 'class'
                          ? teacherName(staff(s.staffId))
                          : classes.find((c) => c._id === s.classId)?.name)}
                      {(!days.includes(day) ||
                        !staff(s.staffId) ||
                        (s.assignmentId &&
                          !available.some(
                            (a) => a._id === s.assignmentId,
                          ))) && <p role="alert">Needs review</p>}
                      {editable && (
                        <div>
                          <button
                            disabled={busy}
                            onClick={() => begin(day, !s.assignmentId, s)}
                          >
                            Edit
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => {
                              if (
                                confirm(
                                  'Remove this weekly period for the term?',
                                )
                              )
                                save(s.key);
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                {editable && days.includes(day) && (
                  <>
                    {!!options.length && (
                      <button
                        disabled={busy}
                        aria-label={'Add lesson ' + names[day]}
                        onClick={() => begin(day)}
                      >
                        + Lesson
                      </button>
                    )}
                    {mode === 'teacher' && staff(teacher) && (
                      <button
                        disabled={busy}
                        aria-label={'Block ' + names[day]}
                        onClick={() => begin(day, true)}
                      >
                        + Unavailable
                      </button>
                    )}
                  </>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
