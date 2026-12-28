import type { AttendanceCommand } from './api';
export type Group = AttendanceCommand['classes'][number];
export const states = [
  'present',
  'late',
  'absent',
  'excused',
  'unmarked',
] as const;
export function summarize(groups: Group[]) {
  const counts = { present: 0, late: 0, absent: 0, excused: 0, unmarked: 0 };
  let enrolled = 0,
    complete = 0,
    empty = 0;
  for (const group of groups) {
    enrolled += group.enrolled;
    if (!group.enrolled) empty++;
    else if (!group.counts.unmarked) complete++;
    for (const state of states) counts[state] += group.counts[state];
  }
  const attended = counts.present + counts.late;
  const eligible = attended + counts.absent;
  const marked = enrolled - counts.unmarked;
  return {
    counts,
    enrolled,
    complete,
    empty,
    marked,
    unfinished: groups.length - complete - empty,
    rate: eligible ? Math.round((1000 * attended) / eligible) / 10 : null,
    status: !enrolled
      ? 'Empty'
      : !marked
        ? 'Pending'
        : counts.unmarked
          ? 'Partial'
          : 'Complete',
  };
}
export const sectionOf = (g: Group) => g.section || 'Unmapped classes';
export const levelOf = (g: Group) => (g.section ? g.level : '');
const sections = [
  'Daycare',
  'Pre-Nursery',
  'Nursery',
  'Kindergarten',
  'Primary',
  'Junior Secondary',
  'Senior Secondary',
  'Unmapped classes',
];
export function browse(groups: Group[], section: string, level: string) {
  const arms = !!level || section === 'Unmapped classes';
  const buckets = new Map<string, Group[]>();
  for (const g of groups) {
    const id = arms ? g._id : section ? levelOf(g) : sectionOf(g);
    const bucket = buckets.get(id) ?? [];
    bucket.push(g);
    buckets.set(id, bucket);
  }
  return [...buckets]
    .map(([id, items]) => ({
      id,
      items,
      name: arms ? items[0].name : id,
      summary: summarize(items),
    }))
    .sort((a, b) =>
      !section
        ? sections.indexOf(a.id) - sections.indexOf(b.id)
        : a.name.localeCompare(b.name, 'en', { numeric: true }),
    );
}
