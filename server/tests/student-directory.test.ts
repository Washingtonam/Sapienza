import { describe, expect, it } from 'vitest';
import { escapeRegex, intersectStudentIds, parseStudentDirectoryQuery } from '../src/services/student-directory.js';

describe('student directory query', () => {
  it('defaults pagination and caps page size through validation', () => {
    expect(parseStudentDirectoryQuery({})).toEqual({ page: 1, limit: 50 });
    expect(parseStudentDirectoryQuery({ page: '2', limit: '100' })).toEqual({ page: 2, limit: 100 });
  });

  it('accepts class, student, and trimmed search filters while rejecting invalid identifiers and pagination', () => {
    const id = '0123456789abcdef01234567';
    expect(parseStudentDirectoryQuery({ classId: id, studentId: id, q: '  Ada Lovelace  ' })).toEqual({
      classId: id,
      studentId: id,
      q: 'Ada Lovelace',
      page: 1,
      limit: 50
    });
    expect(() => parseStudentDirectoryQuery({ classId: 'invalid' })).toThrow();
    expect(() => parseStudentDirectoryQuery({ page: '0' })).toThrow();
    expect(() => parseStudentDirectoryQuery({ limit: '101' })).toThrow();
  });

  it('escapes search text and intersects selected and authorized student scopes', () => {
    expect(escapeRegex('A.*[B]')).toBe('A\\.\\*\\[B\\]');
    expect(intersectStudentIds([['a', 'b', 'a'], ['b', 'c']])).toEqual(['b']);
    expect(intersectStudentIds([['a'], []])).toEqual([]);
    expect(intersectStudentIds([undefined, ['a']])).toEqual(['a']);
    expect(intersectStudentIds([undefined])).toBeUndefined();
  });
});
