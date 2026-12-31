import { describe, expect, it } from 'vitest';
import { buildStaffImportPreview } from '../../client/src/staff-import-validation';

const headers = ['firstname', 'lastname', 'email', 'role', 'jobtitle', 'hiredate'];

describe('staff roster import validation', () => {
  it('accepts a valid staff row and normalizes its role and email', () => {
    const [row] = buildStaffImportPreview(
      headers,
      [[' Ada ', 'Lovelace', 'ADA@example.com', 'Head Teacher', 'Principal', '2024-02-29']],
      [4],
      []
    );

    expect(row).toMatchObject({
      rowNumber: 4,
      firstName: 'Ada',
      email: 'ada@example.com',
      roleName: 'head_teacher',
      hireDate: '2024-02-29',
      issues: []
    });
  });

  it('flags duplicate or existing email addresses, invalid roles, and impossible dates', () => {
    const rows = [
      ['Ada', 'Lovelace', 'same@example.com', 'teacher', 'Teacher', '2024-02-30'],
      ['Grace', 'Hopper', 'same@example.com', 'principal', 'Teacher', '']
    ];
    const preview = buildStaffImportPreview(headers, rows, [2, 3], ['SAME@example.com']);

    expect(preview[0].issues).toContain('This email appears more than once in the file.');
    expect(preview[0].issues).toContain('An account with this email already exists.');
    expect(preview[0].issues).toContain('Hire date must use YYYY-MM-DD and be a real calendar date.');
    expect(preview[1].issues).toContain('This email appears more than once in the file.');
    expect(preview[1].issues).toContain('Role must be one of teacher, bursar, registrar, secretary, head_teacher, school_nurse, pta_executive.');
  });

  it('rejects missing required columns and oversized batches', () => {
    expect(() => buildStaffImportPreview(['firstname'], [['Ada']], [2], []))
      .toThrow('Missing required roster columns');
    expect(() => buildStaffImportPreview(headers, Array.from({ length: 25001 }, () => ['A', 'B', 'a@b.c', 'teacher', 'Teacher', '']), [], []))
      .toThrow('Import up to 25,000 staff members at a time');
  });
});
