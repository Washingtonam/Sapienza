import { reportCsv } from './reportCsv';
import { useState } from 'react';
import {
  confirmationReport,
  followUp,
  type ConfirmationRow,
  type NoticeRecord,
} from './api';

const stamp = (date: string) =>
  new Date(date).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Lagos',
  }) + ' WAT';
export function ConfirmationReport({
  notice,
}: {
  notice: Pick<NoticeRecord, 'title' | '_id'>;
}) {
  const [rows, setRows] = useState<ConfirmationRow[]>();
  const [confirmed, setConfirmed] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, select] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [page, setPage] = useState(0);
  const filtered = (rows ?? []).filter(
    (row) =>
      !!row.acknowledgedAt === confirmed &&
      row.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const visible = filtered.slice(page * 20, page * 20 + 20);
  const eligible = visible.filter(
    (row) => !row.acknowledgedAt && !row.remindedAt,
  );
  function reset() {
    select([]);
    setPage(0);
  }
  async function load(send = false) {
    if (busy) return;
    if (
      send &&
      (!selected.length ||
        !window.confirm(
          'Send an in-app reminder for “' +
            notice.title +
            '” to ' +
            selected.length +
            ' selected account(s)? Only pending recipients will receive it. Each can receive one confirmation reminder.',
        ))
    )
      return;
    setBusy(true);
    setMessage('');
    let result = '';
    try {
      if (send) {
        const { sent } = await followUp(notice._id, selected);
        result = sent
          ? 'Reminder sent to ' +
            sent +
            (sent === 1 ? ' account.' : ' accounts.')
          : 'No selected accounts still need a reminder.';
      }
      const data = await confirmationReport(notice._id);
      setRows(data.rows);
      setMessage(result);
    } catch (e) {
      setRows(undefined);
      setMessage(
        result +
          ' ' +
          (e instanceof Error ? e.message : 'Unable to refresh report.'),
      );
    } finally {
      reset();
      setBusy(false);
    }
  }
  return (
    <section className="confirmation-report">
      <button type="button" disabled={busy} onClick={() => void load()}>
        {rows ? 'Refresh report' : 'View acknowledgement report'}
      </button>
      <p role="status">{busy ? 'Updating report…' : message}</p>
      {rows && (
        <fieldset disabled={busy}>
          <legend>Recipient responses</legend>
          <select
            aria-label="Response status"
            value={confirmed ? 'confirmed' : 'pending'}
            onChange={(e) => {
              setConfirmed(e.target.value === 'confirmed');
              setSearch('');
              reset();
            }}
          >
            <option value="pending">
              Pending ({rows.filter((r) => !r.acknowledgedAt).length})
            </option>
            <option value="confirmed">
              Confirmed ({rows.filter((r) => r.acknowledgedAt).length})
            </option>
          </select>
          <input
            aria-label="Search recipients"
            type="search"
            placeholder="Search by name"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              reset();
            }}
          />
          <button
            type="button"
            disabled={!filtered.length}
            onClick={() =>
              reportCsv(confirmed ? 'confirmed' : 'pending', [
                [
                  'Notice',
                  'Recipient',
                  'Status',
                  'Confirmed (WAT)',
                  'Reminder (WAT)',
                ],
                ...filtered.map((r) => [
                  notice.title,
                  r.name,
                  r.acknowledgedAt ? 'Confirmed' : 'Pending',
                  r.acknowledgedAt ? stamp(r.acknowledgedAt) : '',
                  r.remindedAt ? stamp(r.remindedAt) : '',
                ]),
              ])
            }
          >
            Download {confirmed ? 'confirmed' : 'pending'} CSV (
            {filtered.length})
          </button>
          {!visible.length && <p>No matching recipients.</p>}
          {!!eligible.length && (
            <button
              type="button"
              onClick={() =>
                select(
                  selected.length === eligible.length
                    ? []
                    : eligible.map((r) => r.id),
                )
              }
            >
              {selected.length === eligible.length
                ? 'Clear selection'
                : 'Select eligible on this page'}
            </button>
          )}
          {visible.map((row) => (
            <label key={row.id}>
              {!row.acknowledgedAt && !row.remindedAt && (
                <input
                  type="checkbox"
                  checked={selected.includes(row.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, row.id]
                        : selected.filter((id) => id !== row.id),
                    )
                  }
                />
              )}
              <span>
                {row.name}
                <small>
                  {row.acknowledgedAt
                    ? 'Confirmed · ' + stamp(row.acknowledgedAt)
                    : row.remindedAt
                      ? 'Reminded · ' + stamp(row.remindedAt)
                      : 'Pending'}
                </small>
              </span>
            </label>
          ))}
          {!!eligible.length && (
            <button
              type="button"
              disabled={!selected.length}
              onClick={() => void load(true)}
            >
              Remind selected ({selected.length})
            </button>
          )}
          {filtered.length > 20 && (
            <footer>
              <button
                type="button"
                disabled={!page}
                onClick={() => {
                  select([]);
                  setPage(page - 1);
                }}
              >
                Previous
              </button>{' '}
              {page + 1} / {Math.ceil(filtered.length / 20)}{' '}
              <button
                type="button"
                disabled={(page + 1) * 20 >= filtered.length}
                onClick={() => {
                  select([]);
                  setPage(page + 1);
                }}
              >
                Next
              </button>
            </footer>
          )}
        </fieldset>
      )}
    </section>
  );
}
