import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { publishedTimetables, type PublishedWeek } from './api';
import { downloadTimetablePdf } from './report-pdf';
import './published-week.css';

const days = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
export function PublishedTimetable({ school }: { school: string }) {
  const [data, set] = useState<PublishedWeek[]>();
  const [index, choose] = useState(0);
  const [error, fail] = useState('');
  const [reload, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    publishedTimetables()
      .then((r) => {
        if (active) set(r.schedules);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  const week = data?.[index];
  const lessons = [...(week?.lessons ?? [])].sort(
    (a, b) =>
      ((a.day + 6) % 7) - ((b.day + 6) % 7) || a.start.localeCompare(b.start),
  );
  const rows = lessons.map((l) => [
    days[l.day],
    l.start + ' - ' + l.end,
    l.subject,
    l.className,
    l.teacher,
  ]);
  const term = week ? week.year + ' · ' + week.term : '';
  return (
    <section className="published-week">
      <div className="week-actions">
        <div>
          <small>ACADEMICS</small>
          <h2>Weekly timetable</h2>
        </div>
        <button
          onClick={() => {
            set(undefined);
            fail('');
            choose(0);
            refresh((n) => n + 1);
          }}
        >
          Refresh
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !data ? (
        <p>Loading schedule…</p>
      ) : !week ? (
        <p>No timetable has been published for you yet.</p>
      ) : (
        <>
          <div className="week-actions">
            <label>
              Schedule
              <select
                value={index}
                onChange={(e) => choose(Number(e.target.value))}
              >
                {data.map((s, i) => (
                  <option value={i} key={i}>
                    {s.title} · {s.year} · {s.term}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={() => window.print()}>Print</button>
            <button
              className="pdf-week"
              onClick={() =>
                downloadTimetablePdf(
                  school,
                  week.title,
                  week.year + ' / ' + week.term,
                  rows,
                )
              }
            >
              Download PDF
            </button>
          </div>
          <p>
            West Africa Time · Published{' '}
            {new Date(week.publishedAt).toLocaleDateString('en-GB', {
              timeZone: 'Africa/Lagos',
            })}
          </p>
          {[...new Set(lessons.map((l) => l.day))].map((day) => (
            <section className="lesson-day" key={day}>
              <h3>{days[day]}</h3>
              {lessons
                .filter((l) => l.day === day)
                .map((l, i) => (
                  <div key={i}>
                    <time>
                      {l.start} – {l.end}
                    </time>
                    <strong>{l.subject}</strong>
                    <span>
                      {l.className} · {l.teacher}
                    </span>
                  </div>
                ))}
            </section>
          ))}
          {createPortal(
            <section className="print-week">
              <h2>{school}</h2>
              <h3>
                {week.title} · {term}
              </h3>
              <p>Weekly timetable · West Africa Time</p>
              <table>
                <thead>
                  <tr>
                    {['Day', 'Time', 'Subject', 'Class', 'Teacher'].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>,
            document.body,
          )}
        </>
      )}
    </section>
  );
}
