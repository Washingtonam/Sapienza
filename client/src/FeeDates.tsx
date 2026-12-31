import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { myInvoices, type SchoolTerm } from './api';
import { deadline, feeDate, deadlines, type DueInvoice } from './fee-dates';
import './fee-dates.css';

export function DuePicker({
  term,
  value,
  change,
}: {
  term: SchoolTerm;
  value: string;
  change: (s: string) => void;
}) {
  const start = deadline(term.startsAt, 0);
  const [custom, edit] = useState(false);
  const manual =
    custom || !start || ![3, 4, 5].some((n) => deadline(start, n) === value);
  return (
    <div className="due-picker">
      <small>
        {start
          ? 'Starts ' + feeDate(start)
          : 'No term start saved. Choose a date.'}
      </small>
      {start && (
        <div className="due-buttons">
          {[3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={!manual && deadline(start, n) === value}
              onClick={() => {
                edit(false);
                change(deadline(start, n));
              }}
            >
              {n} weeks
            </button>
          ))}
        </div>
      )}
      {manual ? (
        <label>
          Due date
          <input
            required
            type="date"
            aria-label={term.name + ' due date'}
            value={value}
            onChange={(e) => change(e.target.value)}
          />
        </label>
      ) : (
        <div className="due-result">
          <strong>Due {feeDate(value)}</strong>
          <button type="button" onClick={() => edit(true)}>
            Custom
          </button>
        </div>
      )}
      {value && value < deadline(new Date().toISOString(), 0) && (
        <small className="due-warning">This deadline has passed.</small>
      )}
    </div>
  );
}

export function FeeNotice({
  invoices,
  link,
}: {
  invoices: DueInvoice[];
  link?: string;
}) {
  const { overdue, next, days, count } = deadlines(invoices);
  if (!overdue && !next) return null;
  const when =
    days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days';
  return (
    <div role="status"
      className="fee-notice"
      data-urgent={overdue > 0 || (days !== null && days <= 7)}
    >
      <div>
        <strong>Fee reminders</strong>
        {overdue > 0 && (
          <span>
            {overdue} overdue {overdue === 1 ? 'invoice' : 'invoices'}
          </span>
        )}
        {next && (
          <span>
            {count} {count === 1 ? 'invoice' : 'invoices'} due {when} ·{' '}
            {feeDate(next)}
          </span>
        )}
      </div>
      {link && <Link to={link}>View fees →</Link>}
    </div>
  );
}
export function StudentFeeReminder() {
  const [items, set] = useState<DueInvoice[]>([]);
  useEffect(() => {
    let alive = true;
    function load() {
      myInvoices()
        .then((result) => {
          if (alive) set(result.invoices);
        })
        .catch(() => {});
    }
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, []);
  return <FeeNotice invoices={items} link="/student/fees" />;
}
