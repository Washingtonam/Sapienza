const day = 86400000;
export const reviewThreshold = 3;
type Mark = {
  studentId: unknown;
  classId: unknown;
  status: string;
  date: Date;
};
type Period = {
  schoolYearId: unknown;
  name: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
};
function tally() {
  return { present: 0, late: 0, absent: 0 };
}
export function attendanceInsights(
  end: Date,
  records: Mark[],
  classes: { _id: unknown; schoolYearId: unknown }[],
  terms: Period[],
) {
  const since = end.getTime() - 30 * day;
  const yearByClass = new Map(
    classes.map((c) => [String(c._id), String(c.schoolYearId)]),
  );
  const periods = new Map(terms.map((t) => [String(t.schoolYearId), t]));
  const daily = new Map<
    string,
    ReturnType<typeof tally> & { date: string; classId: string }
  >();
  const termTotals = new Map<
    string,
    ReturnType<typeof tally> & { classId: string; name: string; start: string }
  >();
  const pupils = new Map<string, { absent: string[]; late: string[] }>();
  for (const row of records) {
    const { status, date } = row;
    if (date >= end || !['late', 'present', 'absent'].includes(status))
      continue;
    const mark = status as keyof ReturnType<typeof tally>;
    const classId = String(row.classId),
      studentId = String(row.studentId),
      stamp = date.toISOString().slice(0, 10);
    const term = periods.get(yearByClass.get(classId) ?? '');
    if (
      term?.startsAt &&
      term.endsAt &&
      date >= term.startsAt &&
      stamp <= term.endsAt.toISOString().slice(0, 10)
    ) {
      const total = termTotals.get(classId) ?? {
        ...tally(),
        classId,
        name: term.name,
        start: term.startsAt.toISOString().slice(0, 10),
      };
      total[mark]++;
      termTotals.set(classId, total);
    }
    if (date.getTime() < since) continue;
    const key = classId + '/' + stamp;
    const total = daily.get(key) ?? { ...tally(), classId, date: stamp };
    total[mark]++;
    daily.set(key, total);
    if (mark === 'present') continue;
    const pupil = pupils.get(studentId) ?? { absent: [], late: [] };
    pupil[mark].push(stamp);
    pupils.set(studentId, pupil);
  }
  const flagged = new Map(
    [...pupils].filter(
      ([, p]) => Math.max(p.absent.length, p.late.length) >= reviewThreshold,
    ),
  );
  return {
    daily: [...daily.values()],
    terms: [...termTotals.values()],
    flagged,
    threshold: reviewThreshold,
  };
}
