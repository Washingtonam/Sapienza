import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distribute, family } from '../src/teacher-planner.ts';
const job = (subjectId, classId = 'Primary', staffId = '') => ({
  subjectId,
  classId,
  staffId,
});
const plan = (
  jobs,
  saved = [],
  staff = ['A', 'B'],
  mode = 'Balanced',
  cap = Infinity,
) =>
  distribute(
    jobs,
    saved,
    staff,
    mode,
    cap,
    (j) => j.classId.split(':')[0],
    (j) => family(j.subjectId),
  );
test('ten teachers cover 25 subjects in 16 classes evenly', () => {
  const jobs = Array.from({ length: 400 }, (_, i) =>
    job('Subject ' + (i % 25), 'Primary:' + Math.floor(i / 25)),
  );
  for (const mode of ['Balanced', 'Flexible']) {
    const staff = Array.from({ length: 10 }, (_, i) => 'T' + i);
    const result = plan(jobs, [], staff, mode);
    assert.equal(result.filter((r) => r.staffId).length, 400);
    const loads = staff.map(
      (id) => result.filter((r) => r.staffId === id).length,
    );
    assert.ok(
      Math.max(...loads) - Math.min(...loads) <= (mode === 'Balanced' ? 2 : 1),
      loads.join(','),
    );
  }
});
test('related subjects and existing work guide suggestions', () => {
  const saved = [
    job('Mathematics', 'Junior Secondary', 'A'),
    job('English', 'Junior Secondary', 'B'),
  ];
  assert.equal(
    plan([job('Further Mathematics', 'Senior Secondary')], saved)[0].staffId,
    'A',
  );
  assert.equal(plan([job('English', 'Primary')], saved)[0].staffId, '');
  assert.equal(
    plan([job('English', 'Senior Secondary')], saved, undefined, 'Strict')[0]
      .staffId,
    '',
  );
  assert.equal(
    plan(
      [job('Art', 'Junior Secondary')],
      [...saved, job('Phonics', 'Junior Secondary', 'B')],
    )[0].staffId,
    'A',
  );
});
test('strict reserves a specialist while balanced and flexible cover unrelated gaps', () => {
  const jobs = ['Biology', 'Maths', 'Music'].map((s) => job(s));
  for (const mode of ['Balanced', 'Flexible', 'Strict']) {
    const assigned = plan(jobs, [], ['A'], mode).filter((r) => r.staffId);
    assert.equal(assigned.length, mode === 'Strict' ? 1 : 3);
  }
});
test('caps include prior assignments and return unfilled work', () => {
  const result = plan(
    [job('Art'), job('Literature'), job('Science')],
    [job('Maths', 'Primary', 'A')],
    ['A', 'B'],
    'Balanced',
    1,
  );
  assert.deepEqual(result.map((r) => r.staffId).sort(), ['', '', 'B']);
});
test('free teachers are reserved for uncovered sections', () => {
  const result = plan([
    job('Maths'),
    job('Maths', 'Junior Secondary'),
    job('Maths', 'Senior Secondary'),
  ]);
  assert.equal(new Set(result.map((j) => j.staffId)).size, 2);
  assert.ok(result.every((j) => j.staffId));
  assert.equal(
    new Set(result.filter((j) => j.classId !== 'Primary').map((j) => j.staffId))
      .size,
    1,
  );
});
