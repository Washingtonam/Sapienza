import { describe, expect, it } from 'vitest';
import { isAssignedSubject, teacherRecordFilter, type TeacherScope } from '../src/services/teacher-access.js';

describe('teacher assignment scope', () => {
  const scope: TeacherScope = {
    classTeacherClassIds: ['class-a'],
    assignments: [
      { classId: 'class-a', subjectId: 'math' },
      { classId: 'class-b', subjectId: 'science' }
    ]
  };

  it('requires an exact class and subject assignment', () => {
    expect(isAssignedSubject(scope, 'class-a', 'math')).toBe(true);
    expect(isAssignedSubject(scope, 'class-a', 'science')).toBe(false);
    expect(isAssignedSubject(scope, 'class-b', 'science')).toBe(true);
  });

  it('limits record queries to assigned subjects and class registers', () => {
    expect(teacherRecordFilter(scope)).toEqual({
      $or: [
        { classId: 'class-a', subjectId: 'math' },
        { classId: 'class-b', subjectId: 'science' },
        { classId: { $in: ['class-a'] }, subjectId: null }
      ]
    });
    expect(teacherRecordFilter({ classTeacherClassIds: [], assignments: [] })).toEqual({ _id: { $in: [] } });
  });
});
