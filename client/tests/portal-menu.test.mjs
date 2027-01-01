import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portalMenu } from '../src/portalMenu.ts';

test('head teachers and teachers prioritise different attendance tasks', () => {
  const links = [
    ['Dashboard', '/staff'], ['Mark attendance', '/staff/attendance'],
    ['Attendance overview', '/staff/attendance-command'], ['Academic setup', '/academic-setup'],
  ];
  const head = portalMenu(['head_teacher'], links);
  assert.deepEqual(head[0][1], [links[0], links[3], links[2]]);
  assert.deepEqual(head[1][1], [links[1]]);
  const teacher = portalMenu(['teacher'], links.slice(0, 3));
  assert.deepEqual(teacher[0][1], links.slice(0, 2));
  assert.deepEqual(teacher[1][1], [links[2]]);
});

test('reordering keeps only permitted paths and includes each once', () => {
  const links = [['Dashboard', '/staff'], ['Calendar', '/calendar'], ['Other', '/new']];
  for (const role of ['secretary', 'school_nurse', 'head_teacher', 'pta_executive']) {
    const groups = portalMenu([role], [...links, links[1]]);
    assert.deepEqual(groups.flatMap(([, items]) => items), links);
  }
});
