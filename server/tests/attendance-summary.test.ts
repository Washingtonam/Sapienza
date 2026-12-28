import { expect, it } from 'vitest';
import { browse, summarize, type Group } from '../../client/src/attendance-summary';

const arm: Group = {
  _id: 'A', name: 'Nursery 1A', level: 'Nursery 1', section: 'Nursery', arm: 'A',
  enrolled: 5, counts: { present: 1, late: 1, absent: 1, excused: 1, unmarked: 1 },
};
const pending: Group = {
  ...arm, _id: 'B', name: 'Nursery 1B', arm: 'B', enrolled: 4,
  counts: { present: 0, late: 0, absent: 0, excused: 0, unmarked: 4 },
};

it('counts late arrivals once and keeps pending and excused marks out of the rate', () => {
  expect(summarize([arm, pending])).toMatchObject({
    rate: 66.7, enrolled: 9, marked: 4, status: 'Partial', unfinished: 2,
    counts: { absent: 1, unmarked: 5 },
  });
  expect(summarize([pending])).toMatchObject({ rate: null, status: 'Pending' });
  expect(summarize([])).toMatchObject({ rate: null, status: 'Empty', unfinished: 0 });
  expect(summarize([{...arm, enrolled: 4, counts: {...arm.counts, unmarked: 0}}]))
    .toMatchObject({ status: 'Complete', complete: 1 });
});

it('groups mapped arms while keeping unmapped classes directly accessible', () => {
  const groups = [arm,pending];
  const legacy = {...arm, section: undefined, name: 'Old class', _id:'legacy'};
  expect(browse([...groups,legacy], '', '').map(r=>r.name)).toEqual(['Nursery','Unmapped classes']);
  expect(browse(groups, 'Nursery', '')).toHaveLength(1);
  expect(browse(groups, 'Nursery', 'Nursery 1').map(r=>r.id)).toEqual(['A','B']);
  expect(browse([legacy], 'Unmapped classes', '')[0].id).toBe('legacy');
});
