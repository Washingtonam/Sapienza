import {ConfirmationReport} from './ConfirmationReport';
import { useState } from 'react';
import {
  remindUnread,
  noticeEngagement,
  type NoticeCounts,
  type NoticeRecord,
} from './api';

export function NoticeEngagement({ notice, canReport }: { notice: NoticeRecord; canReport:boolean }) {
  const [counts, setCounts] = useState<NoticeCounts>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function remind() {
    if (!counts?.unread || sending || loading || counts.remindedAt) return;
    if (
      !window.confirm(
        'Send an in-app reminder for “' +
          notice.title +
          '” to up to ' +
          counts.unread +
          ' eligible unread ' +
          (counts.unread === 1 ? 'account' : 'accounts') +
          '? You can send this reminder only once.',
      )
    )
      return;
    setSending(true);
    try {
      const { sent } = await remindUnread(notice._id, counts.unread);
      setFeedback(
        sent
          ? 'Reminder sent to ' + sent + (sent === 1 ? ' inbox.' : ' inboxes.')
          : 'No unread recipients remain.',
      );
    } catch (e) {
      setFeedback(
        e instanceof Error
          ? e.message
          : 'Unable to confirm delivery. Refresh counts.',
      );
    } finally {
      await load();
      setSending(false);
    }
  }
  async function load() {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      setCounts(await noticeEngagement(notice._id));
    } catch (e) {
      setCounts(undefined);
      setError(e instanceof Error ? e.message : 'Unable to load engagement.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      className="notice-stats"
      onToggle={(event) => {
        if (event.currentTarget.open && !sending) {
          setFeedback('');
          void load();
        }
      }}
    >
      <summary>View engagement</summary>
      <div role="status">
        {loading
          ? 'Checking inboxes…'
          : error ||
            (counts &&
              (counts.total ? (
                <>
                  {counts.acknowledged !== undefined && <div className="notice-confirmations">
                    <strong>{counts.acknowledged} confirmed · {counts.pending} pending</strong>
                    <progress aria-label="Confirmed receipt" value={counts.acknowledged} max={counts.total} />
                    <small>Only explicit confirmations count. Unread reminders are separate from confirmation reminders.</small>
                  </div>}
                  <strong>
                    {Math.round((counts.read * 100) / counts.total)}% marked as
                    read
                  </strong>
                  <progress
                    aria-label="Marked as read"
                    value={counts.read}
                    max={counts.total}
                  />
                  <span>
                    {counts.read} marked as read · {counts.unread} unread
                  </span>
                  <small>
                    Based on {counts.total} currently eligible active{' '}
                    {counts.total === 1 ? 'account' : 'accounts'}. Includes
                    “Mark all as read”.
                    {notice.audience === 'public' &&
                      ' Anonymous visits are excluded.'}
                  </small>
                </>
              ) : (
                'No active accounts in this audience.'
              )))}
      </div>
      <button
        type="button"
        disabled={loading || sending}
        onClick={() => {
          setFeedback('');
          void load();
        }}
      >
        Refresh counts
      </button>
      {!loading &&
        counts &&
        (counts.remindedAt ? (
          <p>
            Reminder sent ·{' '}
            {new Date(counts.remindedAt).toLocaleString('en-GB', {
              dateStyle: 'medium',
              timeStyle: 'short',
              timeZone: 'Africa/Lagos',
            })}{' '}
            WAT
          </p>
        ) : (
          counts.unread > 0 && (
            <button type="button" disabled={sending} onClick={remind}>
              {sending ? 'Sending…' : 'Remind unread recipients'}
            </button>
          )
        ))}
      {canReport && notice.requireAcknowledgement && <ConfirmationReport notice={notice} />}
      {feedback && <p role="status">{feedback}</p>}
    </details>
  );
}
