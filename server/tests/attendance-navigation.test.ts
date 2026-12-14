import { describe, expect, it } from 'vitest';
import { attendanceClassProfileHref, attendanceFiltersFromQuery, classProfileBackHref } from '../../client/src/attendance-navigation';

describe('admin attendance navigation', () => {
  it('preserves the selected class and date when opening and leaving a class profile', () => {
    const classId = 'class/with space';
    const date = '2026-12-14';
    const classProfileHref = attendanceClassProfileHref(classId, date);
    const profileQuery = new URL(classProfileHref, 'https://sapienza.test').searchParams;

    expect(classProfileHref).toContain(encodeURIComponent(classId));
    expect(profileQuery.get('date')).toBe(date);
    expect(profileQuery.get('from')).toBe('attendance');
    expect(classProfileBackHref(profileQuery.get('from'), classId, date))
      .toBe('/admin/attendance?classId=class%2Fwith+space&date=2026-12-14');
  });

  it('restores valid attendance filters from browser history and ignores invalid dates', () => {
    expect(attendanceFiltersFromQuery(new URLSearchParams('classId=class-2&date=2026-12-14'), '2026-01-01'))
      .toEqual({ classId: 'class-2', date: '2026-12-14' });
    expect(attendanceFiltersFromQuery(new URLSearchParams('classId=class-2&date=2026-02-30'), '2026-01-01'))
      .toEqual({ classId: 'class-2', date: '2026-01-01' });
  });
});
