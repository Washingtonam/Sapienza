import { useState } from 'react';
import { request } from './api';
import { notifyFinanceDataChanged } from './finance-sync';
type Impact = { counts: Record<string, number>; token: string; phrase: string };
export function FinanceReset() {
  const [scope, select] = useState('structures'),
    [confirmation, type] = useState(''),
    [preview, show] = useState<Impact>(),
    [message, tell] = useState(''),
    [busy, wait] = useState(false);
  async function run() {
    if (busy) return;
    wait(true);
    tell('');
    try {
      const result = await request<Impact | { batch: string }>(
        '/admin/data-management/finance-reset',
        {
          method: 'POST',
          body: JSON.stringify({
            scope,
            ...(preview ? { review: preview.token, confirmation } : {}),
          }),
        },
      );
      if ('batch' in result) {
        tell('Test reset complete. Database backup reference ' + result.batch);
        show(undefined);
        type('');
        notifyFinanceDataChanged();
      } else show(result);
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Unable to complete reset.');
      show(undefined);
      type('');
    } finally {
      wait(false);
    }
  }
  return (
    <details>
      <summary>Finance · Reset test records</summary>
      <p>
        Only for the designated test database. A backup is saved before changes.
        People, classes and agreements stay in place.
      </p>
      <fieldset disabled={busy}>
        <select
          aria-label="Finance reset scope"
          value={scope}
          onChange={(e) => {
            select(e.target.value);
            show(undefined);
            tell('');
            type('');
          }}
        >
          <option value="structures">
            Delete fee structures without linked invoices
          </option>
          <option value="invoices">
            Delete invoices after clearing payments
          </option>
          <option value="payments">
            Delete test payments and reopen invoices
          </option>
          <option value="all">
            Delete all fee structures, invoices, payments and remittances
          </option>
        </select>
        {preview && (
          <>
            <h3>Current test records</h3>
            <p>
              {Object.entries(preview.counts)
                .map(([k, v]) => v + ' ' + k)
                .join(' · ')}
            </p>
            <label>
              Type <strong>{preview.phrase}</strong> to confirm the selected
              reset
              <input
                value={confirmation}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <button
              onClick={() => {
                show(undefined);
                type('');
              }}
            >
              Cancel
            </button>
          </>
        )}
        <button
          disabled={!!preview && confirmation !== preview.phrase}
          onClick={() => void run()}
        >
          {preview ? 'Back up and reset' : 'Review test records'}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
