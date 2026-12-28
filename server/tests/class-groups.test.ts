import { expect, it } from 'vitest';
import { classGroups } from '../../client/src/class-groups';
import { formatAttendanceReportRecord } from '../src/services/attendance-report.js';

const a = {
  _id: 'a',
  section: 'Primary',
  level: 'Primary 2',
  arm: 'A',
  name: 'Gold',
};
const b = { ...a, _id: 'b', arm: 'B' };
const one = { ...a, _id: 'one', level: 'Primary 1' };
it('suggests matching arms while keeping manual alternatives', () => {
  const groups = classGroups([b, a], one, 'promoted');
  expect(groups[0][0]).toContain('Suggested');
  expect(groups.flatMap((g) => g[1])).toEqual([a, b]);
  expect(classGroups([a, one], one, 'retained')[0][1]).toEqual([one]);
});
it('keeps sessions and legacy classes distinct', () => {
  const choices = [
    { ...a, schoolYearId: { name: '2026' } },
    { ...a, _id: 'previous', schoolYearId: { name: '2025' } },
    { ...one, section: undefined },
  ];
  expect(classGroups(choices)).toHaveLength(3);
  expect(
    classGroups(choices, choices[2], 'promoted').some(([label]) =>
      label.includes('Suggested'),
    ),
  ).toBe(false);
});
it('prefers primary six if offered before suggesting junior secondary', () => {
  const five = { ...a, level: 'Primary 5' };
  const six = { ...b, level: 'Primary 6', arm: 'A' };
  const junior = { ...one, section: 'Junior Secondary', level: 'JSS 1' };
  expect(classGroups([junior, six], five, 'promoted')[0][1]).toEqual([six]);
  expect(classGroups([junior], five, 'promoted')[0][0]).toContain('Suggested');
});
it('identifies the arm in reports and exports', () => {
  expect(
    formatAttendanceReportRecord({
      _id: 'r',
      date: new Date(),
      classId: a,
      studentId: null,
      subjectId: null,
      status: 'late',
    }).className,
  ).toBe('Primary · Primary 2 · Arm A · Gold');
});
