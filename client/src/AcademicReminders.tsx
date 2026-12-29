import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { schoolCalendars, type SchoolCalendarData } from './api';
import { academicReminders, lagosDay } from './academic-reminders';
import './academic-reminders.css';

const date = (value: string) =>
  new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

export function AcademicReminders() {
  const [data, set] = useState<SchoolCalendarData[]>([]);
  const [today, changeDay] = useState(() => lagosDay());
  const [expanded, toggle] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true,
      loading = false,
      last = 0;
    async function update(force = false) {
      if (document.hidden) return;
      changeDay(lagosDay());
      if (loading || (!force && Date.now() - last < 300000)) return;
      loading = true;
      try {
        const response = await schoolCalendars();
        if (active) {
          set(response.calendars);
          fail(false);
          last = Date.now();
        }
      } catch {
        if (active) {
          set([]);
          fail(true);
        }
      } finally {
        loading = false;
      }
    }
    const resume = () => void update(true);
    const timer = window.setInterval(() => void update(), 60000);
    document.addEventListener('visibilitychange', resume);
    void update(true);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);
  const rows = academicReminders(data, today);
  if (failed)
    return (
      <p className="ar-error">
        Academic reminders unavailable.{' '}
        <Link to="/calendar">Check school calendar</Link>
      </p>
    );
  if (!rows.length) return null;
  return (
    <section className="ar-panel" aria-label="Academic reminders">
      <div className="ar-heading">
        <strong>School reminders</strong>
        <Link to="/calendar">Full calendar →</Link>
      </div>
      <div className="ar-items">
        {rows.slice(0, expanded ? rows.length : 2).map((r) => (
          <Link key={r.key} to={r.href} className="ar-item">
            <span className={r.startIn <= 1 ? 'ar-soon' : ''}>{r.timing}</span>
            <div>
              <strong>{r.label || r.kind}</strong>
              <small>
                {date(r.start)}
                {r.end !== r.start && ' – ' + date(r.end)}
                {r.label && ' · ' + r.kind} · {r.term} · {r.session}
              </small>
            </div>
          </Link>
        ))}
      </div>
      {rows.length > 2 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? 'Show fewer' : 'Show ' + (rows.length - 2) + ' more'}
        </button>
      )}
    </section>
  );
}
