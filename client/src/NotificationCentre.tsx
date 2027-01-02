import {DeviceAlerts} from './DeviceAlerts';
import { acknowledgeNotice } from './api';
import { NoticeBadges } from './NoticeBadges';
import { NoticeFiles } from './NoticeFiles';
import {DeliveryHistory} from './DeliveryHistory';
import {AlertPreferences} from './AlertPreferences';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  inboxPage,
  inboxCount,
  readInbox,
  type InboxItem,
  type InboxTab,
} from './api';
import './inbox.css';

const changed = 'school-inbox-changed';
export function InboxBell() {
  const [count, set] = useState<number>();
  useEffect(() => {
    let active = true,
      version = 0;
    async function update() {
      if (document.hidden) return;
      const v = ++version;
      try {
        const result = await inboxCount();
        if (active && version === v) set(result.unread);
      } catch {
        if (active && version === v) set(undefined);
      }
    }
    const sync = (event: Event) => {
      version++;
      set((event as CustomEvent<number>).detail);
    };
    void update();
    const timer = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener(changed, sync);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener(changed, sync);
    };
  }, []);
  return (
    <Link
      className="inbox-bell"
      to="/notifications"
      aria-label={
        count === undefined
          ? 'Notifications'
          : 'Notifications, ' + count + ' unread'
      }
      title="Notification centre"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 9a6 6 0 0 0-12 0c0 7-3 6-3 9h18c0-3-3-2-3-9M10 21q2 2 4 0M12 2v1" />
      </svg>
      {!!count && <b>{count > 99 ? '99+' : count}</b>}
    </Link>
  );
}

const tabs: Record<InboxTab, string> = {
  all: 'All',
  unread: 'Unread',
  announcements: 'Announcements',
  pending: 'Awaiting confirmation',
  personal: 'Personal alerts',
};
const timestamp = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  dateStyle: 'medium',
  timeStyle: 'short',
});
function notify(unread: number) {
  window.dispatchEvent(new CustomEvent(changed, { detail: unread }));
}

function AlertAction({
  type,
  roles,
  records,
}: {
  type: string;
  roles: string[];
  records: boolean;
}) {
  const student = roles.includes('student');
  const parent = roles.includes('parent');
  if (type === 'payment.confirmed' && (student || parent))
    return (
      <Link to={student ? '/student/fees' : '/family/fees'}>View fees →</Link>
    );
  if (type === 'assignment.published' && student)
    return <Link to="/student/assignments">View assignments →</Link>;
  if (type === 'results.published' && student)
    return <Link to="/student/records">View academic records →</Link>;
  if (
    ['timetable.published', 'timetable.updated'].includes(type) &&
    (student || parent || roles.includes('teacher'))
  )
    return <Link to="/timetable">View timetable →</Link>;
  if (type === 'attendance.absence_alert' && records) {
    if (roles.some((r) => ['admin', 'super_admin'].includes(r)))
      return <Link to="/admin/attendance">Review attendance →</Link>;
    if (
      roles.some((r) =>
        [
          'teacher',
          'head_teacher',
          'secretary',
          'school_nurse',
          'pta_executive',
        ].includes(r),
      )
    )
      return <Link to="/staff/attendance-command">Review attendance →</Link>;
  }
  return null;
}
export function NotificationCentre({
  permissions,
  manage,
  roles,
  records,
}: {
  permissions:string[];
  manage: boolean;
  roles: string[];
  records: boolean;
}) {
  const [tab, select] = useState<InboxTab>('all');
  const [items, set] = useState<InboxItem[]>([]);
  const [more, next] = useState(false);
  const [count, total] = useState<number>();
  const [busy, wait] = useState(true);
  const [error, fail] = useState('');
  const [refresh, reload] = useState(0);
  function change(n: number) {
    total(n);
    notify(n);
  }
  useEffect(() => {
    let active = true;
    wait(true);
    fail('');
    set([]);
    next(false);
    inboxPage(tab)
      .then((r) => {
        if (active) {
          set(r.items);
          next(r.more);
          change(r.unread);
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [tab, refresh]);
  async function loadMore() {
    wait(true);
    fail('');
    try {
      const r = await inboxPage(tab, items[items.length - 1]);
      set([...items, ...r.items]);
      next(r.more);
      change(r.unread);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to load older messages.');
    } finally {
      wait(false);
    }
  }
  async function confirmReceipt(item: InboxItem) {
    if (busy || !window.confirm('Confirm that you received “' + item.title + '”? Your school will record this response.')) return;
    wait(true);
    fail('');
    try {
      const { acknowledgedAt } = await acknowledgeNotice(item.id);
      if (tab === 'pending' || tab === 'unread') {
        reload(n => n + 1);
        return;
      }
      set(items.map(i => i.source === item.source && i.id === item.id ? { ...i, acknowledgedAt, read:true } : i));
      change((await inboxCount()).unread);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not confirm receipt.');
    } finally {
      wait(false);
    }
  }
  async function mark(item?: InboxItem) {
    if (
      !item &&
      !window.confirm(
        'Mark all your personal alerts and available announcements as read?',
      )
    )
      return;
    wait(true);
    fail('');
    try {
      await readInbox(item);
      const updated = items.map((i) =>
        !item || (i.id === item.id && i.source === item.source)
          ? { ...i, read: true }
          : i,
      );
      if (tab === 'unread' && (!item || items.length === 1)) {
        reload((n) => n + 1);
        return;
      }
      set(tab === 'unread' ? updated.filter((i) => !i.read) : updated);
      change((await inboxCount()).unread);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update this inbox.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="inbox-centre">
      <div className="inbox-row">
        <div>
          <small>MY INBOX</small>
          <h2>Notification centre</h2>
        </div>
        {manage && (
          <Link to="/content-management#notices">Manage announcements →</Link>
        )}
      </div>
      <DeviceAlerts/>
      <AlertPreferences roles={roles} permissions={permissions}/>
      {permissions.includes('users:manage') && <DeliveryHistory/>}
      <div className="inbox-row">
        <strong aria-live="polite">
          {count === undefined ? '' : count + ' unread'}
        </strong>
        <button disabled={busy} onClick={() => reload((n) => n + 1)}>
          Refresh
        </button>
        <button disabled={busy || !count} onClick={() => mark()}>
          Mark all as read
        </button>
      </div>
      <div
        className="inbox-tabs"
        role="group"
        aria-label="Filter notifications"
      >
        {(Object.keys(tabs) as InboxTab[]).map((key) => (
          <button
            key={key}
            aria-pressed={tab === key}
            disabled={busy}
            onClick={() => select(key)}
          >
            {tabs[key]}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!busy && !error && !items.length && (
        <p>
          {tab === 'pending' ? 'No announcements are awaiting your confirmation.' : tab === 'unread'
            ? 'You’re all caught up.'
            : 'No messages in this view.'}
        </p>
      )}
      {items.map((i) => (
        <article key={i.source + i.id} className={i.read ? '' : 'inbox-new'}>
          <div className="inbox-row">
            <small>
              {!i.read && '● Unread · '}
              {i.source === 'personal'
                ? 'Personal alert'
                : 'Announcement · ' + i.audience}{' '}
              · {i.category?.replace(/[._-]/g, ' ')}
            </small>
            <time dateTime={i.date}>
              {timestamp.format(new Date(i.date))} WAT
            </time>
          </div>
          <NoticeBadges item={i}/>
          <h3>{i.title}</h3>
          <p>{i.message}</p>
          <NoticeFiles files={i.files} id={i.id} scope="inbox"/>
          {i.requireAcknowledgement && <div className="receipt-action">
            {i.acknowledgedAt ? <span>Receipt confirmed · {timestamp.format(new Date(i.acknowledgedAt))} WAT</span> : <>
              <strong>Acknowledgement requested</strong>
              <button type="button" disabled={busy} onClick={()=>confirmReceipt(i)}>Confirm receipt</button>
            </>}
          </div>}
          <div className="alert-options">
            {i.source === 'personal' && (
              <AlertAction type={i.category} roles={roles} records={records} />
            )}
            {!i.read && (
              <button disabled={busy} onClick={() => mark(i)}>
                Mark as read
              </button>
            )}
          </div>
        </article>
      ))}
      {busy ? (
        <p role="status">Updating inbox…</p>
      ) : (
        more && <button onClick={loadMore}>Load older messages</button>
      )}
    </section>
  );
}
