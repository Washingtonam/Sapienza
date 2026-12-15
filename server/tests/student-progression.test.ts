import { describe, expect, it } from 'vitest';
import { reportCardPositions } from '../src/services/report-card-ranking.js';
import { isSameYearEnrollment, nextEnrollmentClass, progressionStatus, resolveReportCardClassIds } from '../src/services/student-progression.js';

describe('year-end student progression', () => {
  it('keeps promotion, retention, withdrawal, and graduation decisions individual', () => {
    const decisions = [
      { decision: 'promoted' as const, classId: 'next-class' },
      { decision: 'retained' as const, classId: 'same-level-next-year' },
      { decision: 'graduated' as const }
    ];
    expect(decisions.map(({ decision }) => progressionStatus(decision))).toEqual(['active', 'active', 'graduated']);
    expect(decisions.map(({ decision, classId }) => nextEnrollmentClass(decision, classId))).toEqual([
      'next-class',
      'same-level-next-year',
      undefined
    ]);
  });

  it('treats a matching next-year enrollment as a safe retry and rejects a conflicting placement', () => {
    const existing = { classId: 'class-next', termId: 'term-next', progressionDecision: 'promoted' };
    expect(isSameYearEnrollment(existing, { classId: 'class-next', termId: 'term-next', progressionDecision: 'promoted' })).toBe(true);
    expect(isSameYearEnrollment(existing, { classId: 'different-class', termId: 'term-next', progressionDecision: 'promoted' })).toBe(false);
    expect(isSameYearEnrollment(existing, { classId: 'class-next', termId: 'different-term', progressionDecision: 'promoted' })).toBe(false);
    expect(isSameYearEnrollment(existing, { classId: 'class-next', termId: 'term-next', progressionDecision: 'retained' })).toBe(false);
  });

  it('uses the year-specific enrollment or saved class snapshot rather than the current placement', () => {
    const resolved = resolveReportCardClassIds([
      { id: 'card-with-snapshot', studentId: 'student-a', schoolYearId: 'year-one', classId: 'class-one' },
      { id: 'card-without-snapshot', studentId: 'student-b', schoolYearId: 'year-one' },
      { id: 'missing-history', studentId: 'student-c', schoolYearId: 'year-one' }
    ], [
      { studentId: 'student-a', schoolYearId: 'year-two', classId: 'class-two' },
      { studentId: 'student-b', schoolYearId: 'year-one', classId: 'class-one' },
      { studentId: 'student-c', schoolYearId: 'year-two', classId: 'class-two' }
    ]);

    expect(resolved.get('card-with-snapshot')).toBe('class-one');
    expect(resolved.get('card-without-snapshot')).toBe('class-one');
    expect(resolved.get('missing-history')).toBeUndefined();
    expect(reportCardPositions([
      { id: 'card-with-snapshot', average: 95 },
      { id: 'card-without-snapshot', average: 85 }
    ]).get('card-without-snapshot')).toBe(2);
  });
});
