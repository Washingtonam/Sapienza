import { useState } from 'react';
import {
  request,
  type MissingTechnology,
  type FinanceInvoice,
  type FeeStructureRecord,
} from './api';
import { ngn } from './FinanceDesk';
import { feeDate, deadline } from './fee-dates';

export function TechnologyPending({
  policy,
  rows,
  fees,
  canIssue,
  refresh,
}: {
  policy: MissingTechnology;
  rows: FinanceInvoice[];
  fees: Map<string, FeeStructureRecord>;
  canIssue: boolean;
  refresh: () => Promise<void>;
}) {
  const [busy, wait] = useState(false);
  const [message, tell] = useState('');
  const [dueDate, choose] = useState('');
  const buckets = new Map<string, FinanceInvoice[]>();
  for (const row of rows) {
    const s = fees.get(row.feeStructureId._id);
    if (!s?.termId) continue;
    const key = s.classId._id + '/' + s.termId._id;
    const group = buckets.get(key) ?? [];
    group.push(row);
    buckets.set(key, group);
  }
  async function issue(batch: FinanceInvoice[], schedule: FeeStructureRecord) {
    if (
      !dueDate ||
      busy ||
      !window.confirm(
        'Issue ' +
          batch.length +
          ' approved technology fee invoice' +
          (batch.length === 1 ? '' : 's') +
          ' for ' +
          schedule.classId.name +
          ' · ' +
          schedule.termId?.name +
          ' · ' +
          schedule.schoolYearId.name +
          '? Each student will owe ' +
          ngn(policy.amount) +
          ' by ' +
          feeDate(dueDate) +
          '. Previously paid invoices will stay unchanged.',
      )
    )
      return;
    wait(true);
    tell('');
    try {
      const result = await request<{ count: number }>(
        '/finance/technology-balances',
        {
          method: 'POST',
          body: JSON.stringify({
            classId: schedule.classId._id,
            termId: schedule.termId?._id,
            invoiceIds: batch.map((i) => i._id),
            revision: policy.revision,
            amount: policy.amount,
            dueDate,
          }),
        },
      );
      tell(
        result.count +
          ' technology fee invoice' +
          (result.count === 1 ? '' : 's') +
          ' issued. Payment is still pending.',
      );
    } catch (e) {
      tell(
        e instanceof Error
          ? e.message
          : 'Check the current balances before retrying.',
      );
    } finally {
      await refresh();
      wait(false);
    }
  }
  return (
    <>
      {message && (
        <p role="status" className="bursar-context-note">
          {message}
        </p>
      )}
      {rows.length > 0 && (
        <details className="fd-recovery">
          <summary>
            Technology fee pending · {rows.length} missing{' '}
            {rows.length === 1 ? 'charge' : 'charges'} ·{' '}
            {ngn(rows.length * policy.amount)}
          </summary>
          <p>
            These students were billed without the mandatory{' '}
            {ngn(policy.amount)} fee per {policy.frequency}. Review the list
            before issuing separate invoices. No previous receipts will change.
          </p>
          {canIssue && (
            <label>
              Payment due date{' '}
              <input
                type="date"
                value={dueDate}
                min={deadline(new Date().toISOString(), 0)}
                disabled={busy}
                onChange={(e) => choose(e.target.value)}
              />
            </label>
          )}
          {[...buckets].map(([key, list]) => {
            const batch = list.slice(0, 500);
            const s = fees.get(batch[0].feeStructureId._id)!;
            return (
              <details key={key} className="fd-recovery">
                <summary>
                  {s.classId.name} · {s.termId?.name} · {s.schoolYearId.name} ·{' '}
                  {list.length} pending
                </summary>
                <ul>
                  {batch.map((i) => (
                    <li key={i._id}>
                      {i.studentId.userId.firstName}{' '}
                      {i.studentId.userId.lastName} ·{' '}
                      {i.studentId.admissionNumber} · {ngn(policy.amount)}
                    </li>
                  ))}
                </ul>
                {canIssue && (
                  <div className="fd-tabs">
                    <button
                      disabled={!dueDate || busy}
                      className="fd-main"
                      onClick={() => void issue(batch, s)}
                    >
                      {busy
                        ? 'Updating…'
                        : 'Issue ' +
                          batch.length +
                          ' technology fee invoice' +
                          (batch.length === 1 ? '' : 's')}
                    </button>
                  </div>
                )}
              </details>
            );
          })}
        </details>
      )}
    </>
  );
}
