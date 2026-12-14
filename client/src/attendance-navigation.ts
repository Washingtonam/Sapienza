function isValidDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function attendanceFiltersFromQuery(searchParams: URLSearchParams, fallbackDate: string) {
  const queryDate = searchParams.get('date');
  return {
    date: isValidDate(queryDate) ? queryDate : fallbackDate,
    classId: searchParams.get('classId') ?? ''
  };
}

export function attendanceClassProfileHref(classId: string, date: string) {
  const query = new URLSearchParams({ date, from: 'attendance' });
  return `/admin/classes/${encodeURIComponent(classId)}?${query.toString()}`;
}

export function classProfileBackHref(source: string | null, classId: string, date: string) {
  if (source !== 'attendance' || !classId) return '/admin/student-profiles';
  const query = new URLSearchParams({ classId, date });
  return `/admin/attendance?${query.toString()}`;
}
