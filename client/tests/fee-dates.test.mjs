import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadline, deadlines } from '../src/fee-dates.ts';
test('week offsets follow Lagos calendar dates including year boundaries', () => {
  const start = '2026-11-30T23:00:00Z';
  assert.deepEqual(
    [3, 4, 5].map((n) => deadline(start, n)),
    ['2026-12-22', '2026-12-29', '2027-01-05'],
  );
  assert.equal(deadline('2024-02-01'), '2024-02-29');
  assert.equal(deadline(undefined), '');
});
test('unpaid approved invoices only, due today stays current', () => {
  const bill = { dueDate: '2026-12-22T22:59:59Z', balance: 500 };
  assert.deepEqual(
    deadlines(
      [
        bill,
        bill,
        { ...bill, dueDate: '2026-12-21' },
        { ...bill, balance: 0 },
        { ...bill, approvalStatus: 'pending' },
        { ...bill, approvalStatus: 'rejected' },
      ],
      new Date('2026-12-21T23:05Z'),
    ),
    { overdue: 1, next: '2026-12-22', days: 0, count: 2 },
  );
});
