import { useState } from 'react';
import { noticeEngagement, type NoticeCounts, type NoticeRecord } from './api';

export function NoticeEngagement({ notice }: { notice: NoticeRecord }) {
  const [counts, setCounts] = useState<NoticeCounts>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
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
    <details className="notice-stats" onToggle={event => {
      if (event.currentTarget.open) void load();
    }}>
      <summary>View engagement</summary>
      <div role="status">
        {loading ? 'Checking inboxes…' : error || (counts && (counts.total ? <>
          <strong>{Math.round(counts.read * 100 / counts.total)}% marked as read</strong>
          <progress aria-label="Marked as read" value={counts.read} max={counts.total} />
          <span>{counts.read} marked as read · {counts.unread} unread</span>
          <small>Based on {counts.total} currently eligible active {counts.total === 1 ? 'account' : 'accounts'}. Includes “Mark all as read”.{notice.audience === 'public' && ' Anonymous visits are excluded.'}</small>
        </> : 'No active accounts in this audience.'))}
      </div>
      <button type="button" disabled={loading} onClick={load}>Refresh counts</button>
    </details>
  );
}
