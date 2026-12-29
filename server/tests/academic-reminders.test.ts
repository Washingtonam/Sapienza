import { expect, it } from 'vitest';
import {
  lagosDay,
  academicReminders,
} from '../../client/src/academic-reminders';
const event = (start: string, end = start) => ({
  start,
  end,
  term: 'First Term',
  kind: 'Exams' as const,
  order: 1,
  label: '',
});
it('switches at Nigerian midnight', () => {
  expect(lagosDay(new Date('2026-12-31T22:59:59Z'))).toBe('2026-12-31');
  expect(lagosDay(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01-01');
});
it('orders sessions together, removes duplicates and includes the fourteenth day', () => {
  const dates = academicReminders(
    [
      {
        name: 'A',
        items: [
          event('2027-01-15'),
          event('2027-01-16'),
          event('2027-01-02'),
          event('2027-01-02'),
        ],
      },
      {
        _id: 'b',
        name: 'B',
        items: [event('2026-12-29', '2027-01-01'), event('2026-12-31')],
      },
    ],
    '2027-01-01',
  );
  expect(dates.map((d) => d.timing)).toEqual([
    'Ends today',
    'Tomorrow',
    'In 14 days',
  ]);
  expect(dates[0].href).toBe('/calendar?session=b&date=2027-01-01');
});
it('distinguishes ongoing and new events without hiding concurrent dates', () => {
  const items = [
    event('2027-01-01'),
    event('2027-01-01', '2027-01-03'),
    event('2026-12-29', '2027-01-04'),
  ];
  expect(
    academicReminders([{ name: 'A', items }], '2027-01-01').map(
      (r) => r.timing,
    ),
  ).toEqual(['Today', 'Starts today', 'Ongoing']);
  expect(academicReminders([])).toEqual([]);
});
