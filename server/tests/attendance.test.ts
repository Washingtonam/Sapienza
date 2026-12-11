import { describe, expect, it } from 'vitest';
import { absenceNotificationDedupeKey, consecutiveRecordedAbsences, currentAbsenceStreak, isAbsenceAlertEligible } from '../src/services/attendance.js';

describe('consecutive recorded attendance absences', () => {
  it('counts absent roll calls from the latest recorded day and stops at a non-absence', () => {
    const counts = consecutiveRecordedAbsences([
      { studentId: 'student-a', status: 'absent', date: new Date('2026-12-08T00:00:00Z') },
      { studentId: 'student-a', status: 'present', date: new Date('2026-12-07T00:00:00Z') },
      { studentId: 'student-a', status: 'absent', date: new Date('2026-12-04T00:00:00Z') },
      { studentId: 'student-b', status: 'absent', date: new Date('2026-12-08T00:00:00Z') },
      { studentId: 'student-b', status: 'absent', date: new Date('2026-12-07T00:00:00Z') },
      { studentId: 'student-c', status: 'present', date: new Date('2026-12-08T00:00:00Z') },
      { studentId: 'student-c', status: 'absent', date: new Date('2026-12-07T00:00:00Z') }
    ]);

    expect(counts.get('student-a')).toBe(1);
    expect(counts.get('student-b')).toBe(2);
    expect(counts.get('student-c')).toBe(0);
  });

  describe('absence follow-up eligibility and deduplication', () => {
    it('uses the start of the uninterrupted recorded-absence streak and requires at least two records', () => {
      const records = [
        { status: 'absent', date: new Date('2026-12-08T00:00:00Z') },
        { status: 'absent', date: new Date('2026-12-07T00:00:00Z') },
        { status: 'present', date: new Date('2026-12-04T00:00:00Z') }
      ];
      const streak = currentAbsenceStreak(records);
      expect(streak.count).toBe(2);
      expect(streak.startDate?.toISOString()).toBe('2026-12-07T00:00:00.000Z');
      expect(isAbsenceAlertEligible(1)).toBe(false);
      expect(isAbsenceAlertEligible(streak.count)).toBe(true);
    });

    it('keeps delivery keys stable within a streak and changes them for a new streak', () => {
      const first = absenceNotificationDedupeKey('student-1', new Date('2026-12-07T00:00:00Z'), 'guardian-1', 'email');
      expect(absenceNotificationDedupeKey('student-1', new Date('2026-12-07T00:00:00Z'), 'guardian-1', 'email')).toBe(first);
      expect(absenceNotificationDedupeKey('student-1', new Date('2026-12-10T00:00:00Z'), 'guardian-1', 'email')).not.toBe(first);
    });
  });
});
