import { it, expect } from 'vitest';
import {
  studentRows,
  checkColumns,
  checkParentColumns,
} from '../../client/src/roster-checks';
import { parseCsv } from '../../client/src/csv-utils';
import { buildStaffImportPreview } from '../../client/src/staff-import-validation';
it('preserves original CSV line numbers around blank and multiline records', () => {
  const lines: number[] = [];
  expect(
    parseCsv(
      'firstName,lastName\r\n\r\n"Jane\nAnne",Test\r\nTest,Other',
      lines,
    ),
  ).toHaveLength(3);
  expect(lines).toEqual([1, 3, 5]);
});
it('rejects ambiguous rosters and wrong templates', () => {
  expect(() => checkColumns(['firstname', 'firstname'], [])).toThrow('twice');
  expect(() => checkColumns(['firstname'], [['Test', 'extra']])).toThrow(
    'heading',
  );
  expect(() =>
    studentRows(
      ['firstname', 'lastname', 'email'],
      [['One', 'Two', 'test@example.com']],
      [],
      [],
    ),
  ).toThrow('student template');
  expect(() => buildStaffImportPreview(['email', 'email'], [], [], [])).toThrow(
    'twice',
  );
});
it('checks all duplicate codes, invalid dates and guardian fields without blocking namesakes', () => {
  const records = studentRows(
    [
      'firstname',
      'lastname',
      'logincode',
      'dateofbirth',
      'gender',
      'guardianemail',
      'admissiondate',
    ],
    [
      ['Ada', 'Example', 'p1', '2025-02-29', 'invalid', 'bad'],
      ['Ada', 'Example', ' P1 '],
      ['Ada', 'Example', '', '2024-02-29', 'female'],
      ['B', 'C', '', '2024-02-29', '', '', '2020-02-01'],
      ['Jay', 'Test'],
    ],
    [6, 7, 8, 9, 10],
    [{ firstName: 'Jay', lastName: 'Test' }],
  );
  expect(records[0].issues).toHaveLength(5);
  expect(records[1].issues.join()).toContain('repeated');
  expect(records[2].issues).toEqual([]);
  expect(records[2].warnings).toHaveLength(1);
  expect(records[3].issues.join()).toContain('admission');
  expect(records[4].warnings).toHaveLength(1);
});

it('blocks staff and ambiguous headers in the parent account importer', () => {
  const base = ['firstname', 'lastname', 'email'];
  expect(() => checkParentColumns(base, [])).not.toThrow();
  expect(() => checkParentColumns([...base, 'role'], [])).toThrow(
    'parent account template',
  );
  expect(() => checkParentColumns([...base, 'email'], [])).toThrow('twice');
});
