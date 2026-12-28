import {AttendanceInsights} from './AttendanceInsights';
import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { attendanceCommand, type AttendanceCommand } from './api';
import {
  attendanceClassProfileHref,
  attendanceFiltersFromQuery,
} from './attendance-navigation';
import {
  browse,
  levelOf,
  sectionOf,
  states,
  summarize,
} from './attendance-summary';
import './class-attendance.css';

const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Lagos' }).format(
    new Date(),
  );
const percentage = (n: number | null) => (n === null ? '—' : n + '%');
export function AttendanceCommandWorkspace({
  canReadAcademics = false,
}: {
  canReadAcademics?: boolean;
}) {
  const [query, setQuery] = useSearchParams();
  const { date, classId } = attendanceFiltersFromQuery(query, today());
  const [data, show] = useState<AttendanceCommand>();
  const [error, fail] = useState('');
  const [refresh, reload] = useState(0);
  const [status, filter] = useState('all');
  const [search, find] = useState('');
  useEffect(() => {
    let live = true;
    show(undefined);
    fail('');
    filter('all');
    find('');
    attendanceCommand(date, classId,true)
      .then((d) => {
        if (live) show(d);
      })
      .catch((e) => {
        if (live) fail(e.message || 'Unable to load attendance.');
      });
    return () => {
      live = false;
    };
  }, [date, classId, refresh]);
  const all = data?.classes ?? [];
  const years = data?.years ?? [];
  const chosen = all.find((c) => c._id === classId);
  const year =
    chosen?.schoolYearId ??
    query.get('year') ??
    years.find((y) => y.status === 'active')?._id ??
    years[0]?._id ??
    '';
  const section = chosen ? sectionOf(chosen) : query.get('section') || '';
  const level = chosen ? levelOf(chosen) : query.get('level') || '';
  const groups = all.filter(
    (g) =>
      (!year || g.schoolYearId === year) &&
      (!section || sectionOf(g) === section) &&
      (!level || levelOf(g) === level) &&
      (!classId || classId === g._id),
  );
  const total = summarize(groups);
  const rows = browse(groups, section, level);
  const arms = !!level || section === 'Unmapped classes';
  const selected = new Set(groups.map((g) => g._id));
  const absent =
    data?.absentStudents.filter((s) => selected.has(s.classId)) ?? [];
  const alerts =
    data?.absenceAlerts.filter((s) => selected.has(s.classId)) ?? [];
  const roster =
    data?.roster?.filter(
      (s) =>
        (status === 'all' || status === s.status) &&
        (s.name + ' ' + s.admissionNumber)
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ) ?? [];
  function go(s = '', l = '', id = '', y = year) {
    setQuery({
      date,
      ...(y && { year: y }),
      ...(s && { section: s }),
      ...(l && { level: l }),
      ...(id && { classId: id }),
    });
  }
  const title = chosen?.name || level || section || 'All sections';
  return (
    <section className="ca">
      <header className="ca-head">
        <div>
          <small>DAILY REGISTER</small>
          <h2>Class Attendance</h2>
        </div>
        <div className="ca-controls">
          {!!years.length && (
            <label>
              Session
              <select
                value={year}
                onChange={(e) => go('', '', '', e.target.value)}
              >
                {years.map((y) => (
                  <option value={y._id} key={y._id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value)
                  setQuery({
                    ...Object.fromEntries(query),
                    date: e.target.value,
                  });
              }}
            />
          </label>
          <button onClick={() => reload((n) => n + 1)}>Refresh</button>
        </div>
      </header>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button onClick={() => setQuery({ date })}>All sections</button>
        </p>
      ) : !data ? (
        <p role="status">Loading registers…</p>
      ) : (
        <>
          <nav aria-label="Attendance path">
            <button onClick={() => go()}>All sections</button>
            {section && (
              <>
                {' '}
                / <button onClick={() => go(section)}>{section}</button>
              </>
            )}
            {level && (
              <>
                {' '}
                / <button onClick={() => go(section, level)}>{level}</button>
              </>
            )}
            {chosen && <span> / {chosen.name}</span>}
          </nav>
          {!groups.length ? (
            <p>No classes available for this selection.</p>
          ) : (
            <>
              <div className="ca-summary">
                <div>
                  <small>{title}</small>
                  <b>{percentage(total.rate)}</b>
                  <span>
                    Attendance · {total.marked} of {total.enrolled} marked
                  </span>
                </div>
                <div className="ca-metrics">
                  {states.map((s) => (
                    <div key={s}>
                      <strong>{total.counts[s]}</strong>
                      <span>{s}</span>
                    </div>
                  ))}
                </div>
              </div>
              <details className="ca-note">
                <summary>How attendance is counted</summary>
                <p>
                  Present and late students count as attending. The rate
                  excludes excused and unmarked students. A dash means there are
                  no eligible marks. Counts use current active class placements
                  for the selected session, including when reviewing a past
                  date.
                </p>
              </details>
              {data.insights && <AttendanceInsights key={[year,section,level,classId,date].join('/')} groups={groups} date={date} insights={data.insights} />}
              {!chosen && (
                <>
                  <div className="ca-heading">
                    <h3>
                      {!section
                        ? 'Sections'
                        : arms
                          ? 'Classes and arms'
                          : 'Class levels'}
                    </h3>
                    <span>
                      {total.complete} of {groups.length - total.empty}{' '}
                      populated registers complete
                    </span>
                  </div>
                  {total.unfinished > 0 && (
                    <details className="ca-attention">
                      <summary>
                        {total.unfinished}{' '}
                        {total.unfinished === 1
                          ? 'register needs'
                          : 'registers need'}{' '}
                        attention
                      </summary>
                      {groups
                        .filter((g) => g.counts.unmarked > 0)
                        .map((g) => (
                          <button
                            key={g._id}
                            onClick={() => go(sectionOf(g), levelOf(g), g._id)}
                          >
                            {g.name} · {summarize([g]).status} ·{' '}
                            {g.counts.unmarked} unmarked →
                          </button>
                        ))}
                    </details>
                  )}
                  <div className="ca-rows">
                    {rows.map(({ id, name, items, summary: r }) => (
                      <button
                        key={id}
                        className="ca-row"
                        onClick={() =>
                          !section
                            ? go(id)
                            : arms
                              ? go(section, level, id)
                              : go(section, id)
                        }
                      >
                        <span>
                          <strong>{name}</strong>
                          <small>
                            {arms
                              ? items[0].arm
                                ? 'Arm ' + items[0].arm + ' · '
                                : ''
                              : items.length +
                                (items.length === 1
                                  ? ' class · '
                                  : ' classes · ')}
                            {r.enrolled} students
                          </small>
                        </span>
                        <span className="ca-meter">
                          <progress
                            aria-label={name + ' attendance'}
                            value={r.rate ?? 0}
                            max="100"
                          />
                          <b>{percentage(r.rate)}</b>
                        </span>
                        <span className={'ca-pill ca-' + r.status}>
                          {arms || !r.enrolled
                            ? r.status
                            : r.complete +
                              ' / ' +
                              (items.length - r.empty) +
                              ' complete'}
                        </span>
                        <span aria-hidden="true">›</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {chosen && (
                <>
                  <div className="ca-heading">
                    <h3>
                      {chosen.name} · {total.status}
                    </h3>
                    {canReadAcademics && (
                      <Link to={attendanceClassProfileHref(classId, date)}>
                        Open class profile →
                      </Link>
                    )}
                  </div>
                  <div className="ca-controls">
                    <label>
                      Find student
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => find(e.target.value)}
                        placeholder="Name or admission number"
                      />
                    </label>
                    <label>
                      Status
                      <select
                        value={status}
                        onChange={(e) => filter(e.target.value)}
                      >
                        <option value="all">All students</option>
                        {states.map((s) => (
                          <option key={s} value={s}>
                            {s[0].toUpperCase() + s.slice(1)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="ca-rows">
                    {roster.map((s) => (
                      <div className="ca-person" key={s.studentId}>
                        <div>
                          <strong>{s.name}</strong>
                          <small>{s.admissionNumber}</small>
                        </div>
                        <span className={'ca-pill ca-' + s.status}>
                          {s.status}
                        </span>
                      </div>
                    ))}
                    {!roster.length && (
                      <p>
                        {total.enrolled
                          ? 'No students match these filters.'
                          : 'No active students in this class.'}
                      </p>
                    )}
                  </div>
                </>
              )}
              {['Absent students', 'Consecutive absence alerts'].map(
                (label, i) => (
                  <details className="ca-follow" key={label}>
                    <summary>
                      {label} ({(i ? alerts : absent).length})
                    </summary>
                    {(i ? alerts : absent).map((s) => (
                      <article key={s.studentId}>
                        <strong>{s.studentName}</strong> · {s.admissionNumber} ·{' '}
                        {groups.find((c) => c._id === s.classId)?.name}
                        {'consecutiveRecordedAbsences' in s && (
                          <p>
                            {s.consecutiveRecordedAbsences} consecutive recorded
                            absences
                          </p>
                        )}
                        {s.guardianContacts.map((contact, j) => (
                          <p key={j}>
                            {contact.name} · {contact.relationship}
                            {contact.isPrimaryContact
                              ? ' · Primary contact'
                              : ''}{' '}
                            {contact.phoneNumber && (
                              <a href={'tel:' + contact.phoneNumber}>
                                {contact.phoneNumber}
                              </a>
                            )}{' '}
                            <a href={'mailto:' + contact.email}>
                              {contact.email}
                            </a>
                          </p>
                        ))}
                        {!s.guardianContacts.length && (
                          <p>No active guardian linked.</p>
                        )}
                      </article>
                    ))}
                    {!(i ? alerts : absent).length && (
                      <p>No matching records.</p>
                    )}
                  </details>
                ),
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
