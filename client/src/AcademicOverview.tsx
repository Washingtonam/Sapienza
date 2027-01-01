import { useEffect, useState } from 'react';
import {
  academicReadiness,
  timetable,
  type SchoolYear,
  type SchoolTerm,
} from './api';

export const tasks = {
  grading: 'Grading system',
  weighting: 'Assessment weights',
  calendar: 'Session & terms',
  classes: 'Classes & arms',
  subjects: 'Subject plans',
  teachers: 'Class teachers',
  teaching: 'Subject teachers',
  timetable: 'Weekly timetable',
  readiness: 'Readiness checks',
  publish: 'Publish school calendar',
  sessions: 'Manage sessions',
  wizard: 'New session',
};
export type Task = keyof typeof tasks | 'overview';
type Data = Awaited<ReturnType<typeof academicReadiness>>;
type Open = (task: Task, target?: string) => void;

function ScheduleHint({
  terms,
  open,
  planned,
}: {
  terms: SchoolTerm[];
  open: Open;
  planned: boolean;
}) {
  const [target, select] = useState<string | null>();
  const [text, setText] = useState(
    'Check lesson times and teacher availability for each term.',
  );
  useEffect(() => {
    let active = true;
    Promise.all(terms.map((t) => timetable(t._id)))
      .then((weeks) => {
        if (!active) return;
        const index = weeks.findIndex(
          (w) =>
            !w.slots.some((s) => s.assignmentId) ||
            w.publishedRevision !== w.revision,
        );
        select(terms[index]?._id ?? null);
        setText(
          index < 0
            ? 'All term timetables are published. Review the lesson coverage before making changes.'
            : terms[index].name +
                (weeks[index].slots.some((s) => s.assignmentId)
                  ? ' has unpublished lessons. Review the timetable before publishing.'
                  : ' has no scheduled lessons. Start with a class and add its lessons.'),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [terms]);
  if (target === null && planned)
    return (
      <>
        <h2>Review session activation</h2>
        <p>
          All term timetables are published. Check the session dates and
          activate the session when your school is ready.
        </p>
        <button onClick={() => open('sessions')}>Manage sessions →</button>
      </>
    );
  return (
    <>
      <h2>
        {planned ? 'Review your planned session' : 'Review your timetable'}
      </h2>
      <p>{text}</p>
      <button onClick={() => open('timetable', target ?? undefined)}>
        Open timetable →
      </button>
    </>
  );
}

export function AcademicOverview({
  year,
  terms,
  open,
  teacherCount,
  hasPrevious,
  refresh,
  canAddStaff,
}: {
  year: SchoolYear;
  terms: SchoolTerm[];
  open: Open;
  teacherCount: number;
  hasPrevious: boolean;
  refresh: () => void;
  canAddStaff: boolean;
}) {
  const [data, set] = useState<Data>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    if (year.status !== 'closed')
      academicReadiness(year._id)
        .then((d) => {
          if (active) set(d);
        })
        .catch(() => {
          if (active) fail(true);
        });
    return () => {
      active = false;
    };
  }, [year._id, year.status]);
  if (year.status === 'closed')
    return (
      <div className="guide-next">
        <h2>This session is closed</h2>
        <p>Switch sessions above to continue setup.</p>
        <button onClick={() => open('sessions')}>Manage sessions</button>{' '}
        <button onClick={() => open('timetable')}>View timetable</button>
      </div>
    );
  if (!data && failed)
    return (
      <>
        <div role="alert">
          Could not check session progress.{' '}
          <button onClick={refresh}>Retry</button>{' '}
          <button onClick={() => open('calendar')}>View terms</button>
        </div>
        <div className="guide-tasks">
          {(Object.keys(tasks) as (keyof typeof tasks)[]).map((key) => (
            <button key={key} onClick={() => open(key)}>
              {tasks[key]}
            </button>
          ))}
        </div>
      </>
    );
  if (!data) return <p role="status">Checking your saved setup…</p>;
  const rows = data.rows;
  const plans = rows.filter((r) => !r.planned);
  const missing = rows.filter((r) => !r.teacher);
  const gaps = rows.filter((r) => r.unassigned.length);
  const total = rows.length;
  const termCount = [1, 2, 3].filter((i) =>
    terms.some((t) => t.order === i),
  ).length;
  const feeGaps = rows.reduce((sum, r) => sum + (r.missing?.length ?? 0), 0);
  const pending = data.review?.groups.reduce((sum, g) => sum + g.count, 0) ?? 0;
  type Step = [Task, string, string, string, string?];
  const next: Step | undefined =
    termCount < 3
      ? [
          'calendar',
          'Review your terms',
          termCount +
            ' of 3 terms saved. Check the calendar and add the missing terms.',
          'Review terms',
        ]
      : !total
        ? [
            'classes',
            'Set up your classes',
            'Choose the levels your school offers and add arms where needed.',
            'Set up classes',
          ]
        : plans.length
          ? [
              'subjects',
              'Complete subject plans',
              plans[0].name +
                ' needs a subject plan. Choose subjects from the school library.',
              'Review subjects',
            ]
          : missing.length
            ? [
                'teachers',
                'Assign class teachers',
                teacherCount
                  ? missing[0].name +
                    ' needs a class teacher. Choose from your uploaded teachers.'
                  : 'No teachers are available yet. Add staff with the Teacher role first.',
                'Assign class teachers',
              ]
            : gaps.length
              ? [
                  'teaching',
                  'Assign subjects to teachers',
                  gaps[0].name +
                    ' still needs a teacher for ' +
                    gaps[0].unassigned.slice(0, 3).join(', ') +
                    (gaps[0].unassigned.length > 3
                      ? ' and ' +
                        (gaps[0].unassigned.length - 3) +
                        ' more subjects'
                      : '') +
                    '. These assignments let you schedule lessons.',
                  'Assign subjects',
                  gaps[0].id,
                ]
              : undefined;
  const progress: Record<string, string> = {
    calendar: termCount + ' of 3 terms saved',
    classes: total + ' ' + (total === 1 ? 'class' : 'classes'),
    subjects: total
      ? total - plans.length + ' of ' + total + ' classes covered'
      : 'Awaiting classes',
    teachers: total
      ? total - missing.length + ' of ' + total + ' classes assigned'
      : 'Awaiting classes',
    teaching: gaps.length
      ? gaps.length + (gaps.length === 1 ? ' class' : ' classes') + ' with gaps'
      : total && !plans.length
        ? 'All planned subjects assigned'
        : 'Check subject plans',
    timetable: 'Plan lessons and publish',
    grading: 'Grade boundaries and remarks',
    weighting: 'Continuous assessment and exams',
    readiness:
      feeGaps || pending
        ? feeGaps + ' fee gaps · ' + pending + ' placements to review'
        : 'Fees, staffing and placements',
    publish: 'Share dates and school events',
    sessions: 'Edit dates or change session status',
  };
  return (
    <>
      <div className="guide-next" aria-label="Recommended task">
        <small>NEXT STEP</small>
        {next ? (
          <>
            <h2>{next[1]}</h2>
            <p>{next[2]}</p>
            {next[0] === 'teachers' && !teacherCount && canAddStaff ? (
              <a href="/admin/users#staff-import">Add teachers →</a>
            ) : (
              <button onClick={() => open(next[0], next[4])}>
                {next[3]} →
              </button>
            )}
          </>
        ) : (
          <ScheduleHint
            terms={terms}
            open={open}
            planned={year.status === 'planned'}
          />
        )}
      </div>
      <div className="guide-heading">
        <h2>Session tasks</h2>
        <button onClick={refresh}>Refresh progress</button>
      </div>
      <div className="guide-tasks">
        {(Object.keys(progress) as (keyof typeof tasks)[]).map((key) => (
          <button
            key={key}
            data-next={next?.[0] === key}
            onClick={() => open(key)}
          >
            <strong>{tasks[key]}</strong>
            <span>{progress[key]}</span>
            <b aria-hidden="true">›</b>
          </button>
        ))}
      </div>
      {year.status === 'planned' && (
        <p className="guide-note">
          This session is still planned.{' '}
          {hasPrevious
            ? 'You can copy previous class plans in Manage sessions. '
            : ''}
          When the school is ready, use{' '}
          <button onClick={() => open('sessions')}>Manage sessions</button> to
          activate it.
        </p>
      )}
    </>
  );
}
