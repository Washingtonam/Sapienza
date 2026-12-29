import { useState } from 'react';
import { listDeliveries, retryDelivery, type AlertDelivery } from './api';

const outcomes = {
  sending: 'Sending',
  failed: 'Delivery incomplete',
  skipped: 'No eligible recipients',
  delivered: 'Delivered',
};
export function DeliveryHistory() {
  const [rows, setRows] = useState<AlertDelivery[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function load(filter = failed, retry?: AlertDelivery) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setFailed(filter);
    setRows([]);
    try {
      if (retry) {
        const result = await retryDelivery(retry);
        setMessage('Retry result — ' + outcomes[result.status]);
      }
      setRows(await listDeliveries(filter));
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not load deliveries. Refresh to check the latest status.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="ap-panel"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>Delivery history</summary>
      <p>
        Latest 50 in-app alerts for assignments, report cards, payments and
        timetables. Delivery means the alert reached an inbox. Failed batches
        may have reached some recipients.
      </p>
      <div className="ap-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => void load(!failed)}
        >
          {failed ? 'Show all alerts' : 'Show failures only'}
        </button>
        <button type="button" disabled={busy} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <p role="status">
        {busy
          ? 'Checking deliveries…'
          : message ||
            (!rows.length
              ? failed
                ? 'No failed deliveries.'
                : 'No deliveries yet.'
              : failed
                ? 'Failed deliveries · Retry available for 24 hours'
                : 'All deliveries · Last 30 days')}
      </p>
      {rows.map((row) => (
        <div key={row._id} className="delivery-row">
          <div>
            <strong>
              {row.type
                .replace('.', ' ')
                .replace('results published', 'Report card published')}
            </strong>
            <small>
              {new Date(row.createdAt).toLocaleString('en-NG', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'Africa/Lagos',
              })}{' '}
              WAT · {row.attempts} {row.attempts === 1 ? 'attempt' : 'attempts'}
            </small>
          </div>
          <span className={row.status === 'failed' ? 'delivery-error' : ''}>
            {outcomes[row.status]}
            {row.status === 'delivered'
              ? ' · ' +
                row.count +
                ' ' +
                (row.count === 1 ? 'inbox' : 'inboxes')
              : ''}
          </span>
          {row.canRetry && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void load(failed, row)}
            >
              Retry
            </button>
          )}
        </div>
      ))}
    </details>
  );
}
