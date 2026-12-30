import { useState, useEffect } from 'react';
import { timetableReviews, publishTimetable, type ReviewItem } from './api';

export function TimetableReviews() {
  const [items, set] = useState<ReviewItem[]>([]);
  const [message, tell] = useState('');
  const [busy, wait] = useState(false);
  async function load() {
    wait(true);
    tell('');
    try {
      set((await timetableReviews()).items);
    } catch {
      tell(
        'Unable to load timetable reviews. Check your access and try again.',
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function decide(item: ReviewItem, approve: boolean) {
    const feedback = approve
      ? undefined
      : window.prompt('What should the preparer change?')?.trim();
    if (!approve && !feedback) return;
    if (
      approve &&
      !confirm('Approve and publish ' + item.title + ' for every class?')
    )
      return;
    wait(true);
    try {
      await publishTimetable(
        item.term,
        item.revision,
        true,
        approve ? 'approve' : 'return',
        feedback,
      );
      set(items.filter((x) => x.term !== item.term));
      tell(approve ? 'Approved and published.' : 'Returned for changes.');
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Refresh and try again.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="academic-setup">
      <div className="guide-heading">
        <h2>Timetable reviews</h2>
        <button disabled={busy} onClick={load}>
          Refresh
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {!items.length && !busy && !message && (
        <p>No timetables awaiting your review.</p>
      )}
      {items.map((item) => (
        <section className="auto-plan" key={item.term}>
          <h3>{item.title}</h3>
          <p>
            Submitted by {item.author} · {item.lessons.length} lessons across{' '}
            {new Set(item.lessons.map((l) => l.className)).size} classes
          </p>
          <div className="auto-list">
            {[...item.lessons]
              .sort(
                (a, b) =>
                  a.className.localeCompare(b.className) ||
                  ((a.day + 6) % 7) - ((b.day + 6) % 7) ||
                  a.start.localeCompare(b.start),
              )
              .map((l, i) => (
                <p key={i}>
                  <strong>{l.className}</strong> ·{' '}
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][l.day]}{' '}
                  {l.start}–{l.end} · {l.subject} · {l.teacher}
                </p>
              ))}
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => decide(item, true)}
          >
            Approve and publish
          </button>{' '}
          <button disabled={busy} onClick={() => decide(item, false)}>
            Return for changes
          </button>
        </section>
      ))}
    </section>
  );
}
