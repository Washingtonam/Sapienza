import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  studentRows,
  routeStudents,
  classLabel,
} from '../src/roster-checks.ts';

const classes = [
  { _id: 'a', name: 'Nursery 1', arm: 'A' },
  { _id: 'b', name: 'Nursery 1', arm: 'B' },
  { _id: 's', name: 'JSS 1 B', arm: 'B' },
];
function preview(names, single, targets = classes) {
  const headers = ['firstname', 'lastname', ...(names ? ['classname'] : [])];
  const rows = (names ?? ['']).map((n, i) => ['Ada', String(i), n]);
  return routeStudents(
    studentRows(
      headers,
      rows,
      rows.map((_, i) => 7 + i),
      [],
    ),
    headers,
    targets,
    single,
  );
}
test('routes arms and sections, blocks missing, ambiguous or unknown classes', () => {
  const rows = preview([
    classLabel(classes[1]),
    ' jss   1 b ',
    '',
    'Nursery 1',
    'Unknown',
  ]);
  assert.deepEqual(
    rows.map((r) => r.classId),
    ['b', 's', '', '', ''],
  );
  assert.deepEqual(
    rows.map((r) => r.issues.length),
    [0, 0, 1, 1, 1],
  );
  assert.ok(
    preview(['JSS 1 B'], undefined, [...classes, classes[2]])[0].issues.length,
  );
});
test('only explicit single class mode accepts old files and mismatches are blocked', () => {
  assert.throws(() => preview(null), /Class Name/);
  assert.equal(preview(null, classes[0])[0].classId, 'a');
  assert.ok(preview(['JSS 1 B'], classes[0])[0].issues.length);
});
test('profile updates never receive a class', () => {
  const headers = ['firstname', 'lastname', 'logincode', 'classname'];
  const [row] = routeStudents(
    studentRows(headers, [['Ada', 'Obi', 'CODE', 'JSS 1 B']], [7], []),
    headers,
    classes,
  );
  assert.equal(row.classId, '');
  assert.ok(row.warnings.length);
});
test('supports school rosters above 250', () => {
  assert.equal(preview(Array(25000).fill('JSS 1 B')).length, 25000);
  assert.throws(() => preview(Array(25001).fill('JSS 1 B')), /25,000/);
});
