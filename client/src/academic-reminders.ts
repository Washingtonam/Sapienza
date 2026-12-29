import type { SchoolCalendarData } from './api';

const dayMs = 86400000;
export function lagosDay(at = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Lagos' }).format(
    at,
  );
}

export function academicReminders(
  calendars: SchoolCalendarData[],
  today = lagosDay(),
) {
  const base = Date.parse(today);
  const unique = new Set<string>();
  return calendars
    .flatMap((calendar) =>
      calendar.items.flatMap((item) => {
        const start = (Date.parse(item.start) - base) / dayMs;
        const end = (Date.parse(item.end) - base) / dayMs;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          start > 14 ||
          end < 0 ||
          end < start
        )
          return [];
        const key = JSON.stringify([
          calendar._id ?? calendar.name,
          item.term,
          item.kind,
          item.label,
          item.start,
          item.end,
        ]);
        if (unique.has(key)) return [];
        unique.add(key);
        const timing =
          start < 0
            ? end === 0
              ? 'Ends today'
              : end === 1
                ? 'Ends tomorrow'
                : 'Ongoing'
            : start === 0
              ? end
                ? 'Starts today'
                : 'Today'
              : start === 1
                ? 'Tomorrow'
                : 'In ' + start + ' days';
        const params = new URLSearchParams({
          session: calendar._id ?? calendar.name,
          date: start < 0 ? today : item.start,
        });
        return [
          {
            ...item,
            key,
            timing,
            startIn: start,
            endIn: end,
            session: calendar.name,
            href: '/calendar?' + params,
          },
        ];
      }),
    )
    .sort(
      (a, b) =>
        Math.max(0, a.startIn) - Math.max(0, b.startIn) ||
        a.endIn - b.endIn ||
        a.kind.localeCompare(b.kind),
    );
}
