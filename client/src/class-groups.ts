export type ClassChoice = {
  _id: string;
  name: string;
  level: string;
  section?: string;
  arm?: string;
  schoolYearId?: { name: string } | string;
};
const order = [
  'Daycare',
  'Pre-Nursery',
  'Nursery',
  'Kindergarten',
  'Primary',
  'Junior Secondary',
  'Senior Secondary',
];
export function classContext(c: ClassChoice) {
  return [
    ...new Set([c.section, c.level, c.arm && 'Arm ' + c.arm].filter(Boolean)),
  ].join(' · ');
}
export function classLabel(c: ClassChoice) {
  return c
    ? [...new Set([c.name, classContext(c)].filter(Boolean))].join(' · ')
    : 'Unavailable class';
}
export function classGroups(
  classes: ClassChoice[],
  source?: ClassChoice,
  decision?: string,
) {
  const groups = new Map<string, ClassChoice[]>();
  const match = source?.level.match(/^(Nursery|KG|Primary|JSS|SSS) (\d)$/);
  let section = source?.section,
    level = source?.level;
  if (decision === 'promoted' && match) {
    level = match[1] + ' ' + (Number(match[2]) + 1);
    if (source?.level === 'JSS 3') {
      section = 'Senior Secondary';
      level = 'SSS 1';
    }
    if (
      source?.level === 'Primary 6' ||
      (source?.level === 'Primary 5' &&
        !classes.some(
          (c) => c.section === 'Primary' && c.level === 'Primary 6',
        ))
    ) {
      section = 'Junior Secondary';
      level = 'JSS 1';
    }
  } else if (decision !== 'retained') section = undefined;
  const rank = (c: ClassChoice) =>
    order.indexOf(c.section ?? '') < 0
      ? order.length
      : order.indexOf(c.section!);
  const year = (c: ClassChoice) =>
    typeof c.schoolYearId === 'object' ? (c.schoolYearId?.name ?? '') : '';
  const compare = (a: string, b: string) =>
    a.localeCompare(b, 'en', { numeric: true });
  const sorted = [...classes].sort(
    (a, b) =>
      compare(year(b), year(a)) ||
      rank(a) - rank(b) ||
      compare(a.level, b.level) ||
      compare(a.arm ?? '', b.arm ?? '') ||
      compare(a.name, b.name),
  );
  const suggested = sorted.filter(
    (c) =>
      section &&
      c.section === section &&
      c.level === level &&
      (!source?.arm || !c.arm || source.arm === c.arm),
  );
  if (suggested.length) groups.set('Suggested · confirm placement', suggested);
  for (const c of sorted) {
    if (suggested.includes(c)) continue;
    const key = [year(c), c.section || 'Other classes', c.level]
      .filter(Boolean)
      .join(' · ');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  return [...groups];
}
