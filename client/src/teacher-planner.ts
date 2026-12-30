export type Mode = 'Balanced' | 'Strict' | 'Flexible';
export type Job = { classId: string; subjectId: string; staffId: string };
export function family(name: string) {
  const text = name.trim().toLowerCase();
  const groups = [
    /math|numeracy|quantitative/,
    /english|literature|phonics|literacy|verbal reasoning/,
    /computer|ict|data processing|digital/,
    /social studies|\bsst\b|civic|government|history|national values|security education/,
    /commerce|economics|accounting|bookkeeping|business studies/,
    /physics|chemistry|basic technology|technical drawing/,
    /basic science|biology|agricultur|health science|integrated science/,
    /creative|fine art|music|cultural art/,
  ];
  const i = groups.findIndex((g) => g.test(text));
  return i < 0 ? text : String(i);
}
export function band(section: string) {
  return /^(junior secondary|senior secondary|jss|sss|secondary)\b/i.test(
    section,
  )
    ? 'Secondary'
    : section;
}
function mix<T>(values: T[]) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
export function distribute(
  jobs: Job[],
  saved: Job[],
  teachers: string[],
  mode: Mode,
  cap: number,
  section: (job: Job) => string,
  area: (job: Job) => string,
) {
  const unit = (j: Job) =>
    mode === 'Strict' ? section(j) + '/' + j.subjectId : band(section(j));
  const pool = teachers.map((id) => {
    const history = saved.filter((j) => j.staffId === id);
    return {
      id,
      history,
      groups: new Set(history.map(unit)),
      load: history.length,
    };
  });
  const groups = new Map<string, Job[]>();
  for (const j of jobs) {
    const key = unit(j);
    const list = groups.get(key) ?? [];
    list.push({ ...j, staffId: '' });
    groups.set(key, list);
  }
  const eligible = (p: (typeof pool)[number], key: string) =>
    p.groups.has(key) && (mode !== 'Strict' || p.groups.size === 1);
  // Reserve unassigned teachers for uncovered sections first, then the largest projected loads.
  for (const p of mix(pool.filter((p) => !p.groups.size))) {
    const demands = mix([...groups])
      .map(([key, list]) => {
        const team = pool.filter((t) => eligible(t, key) && t.load < cap);
        const total = list.length + team.reduce((n, t) => n + t.load, 0);
        return {
          key,
          empty: !team.length,
          short: total > team.length * cap,
          pressure: total / (team.length + 1),
        };
      })
      .sort(
        (a, b) =>
          Number(b.empty) - Number(a.empty) ||
          Number(b.short) - Number(a.short) ||
          b.pressure - a.pressure,
      );
    if (demands.length) p.groups.add(demands[0].key);
  }
  const result: Job[] = [];
  for (const [key, list] of groups) {
    const team = pool.filter((t) => eligible(t, key));
    // Rotate through subjects so one large subject doesn't consume every fresh teacher.
    const batches = new Map<string, Job[]>();
    for (const j of mix(list)) {
      const batch = batches.get(j.subjectId) ?? [];
      batch.push(j);
      batches.set(j.subjectId, batch);
    }
    const subjects = mix([...batches]).sort(
      ([a], [b]) =>
        Number(saved.some((j) => j.subjectId === b)) -
        Number(saved.some((j) => j.subjectId === a)),
    );
    for (
      let i = 0;
      i < Math.max(...subjects.map(([, batch]) => batch.length));
      i++
    ) {
      for (const [, batch] of subjects) {
        const j = batch[i];
        if (!j) continue;
        const options = mix(team.filter((t) => t.load < cap)).map((t) => {
          const match = t.history.some((h) => h.subjectId === j.subjectId)
            ? 0
            : t.history.some((h) => area(h) === area(j))
              ? 1
              : !t.history.length
                ? 2
                : 3;
          const same = t.history.some((h) => section(h) === section(j));
          return {
            t,
            score:
              t.load * (mode === 'Balanced' ? 2 : 6) + match + (same ? 0 : 0.2),
          };
        });
        const best = options.sort((a, b) => a.score - b.score)[0]?.t;
        if (best) {
          j.staffId = best.id;
          best.load++;
          best.history.push(j);
        }
        result.push(j);
      }
    }
  }
  return result;
}
