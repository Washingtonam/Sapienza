type Counts = { present: number; late: number; absent: number };
export function totals(rows: Counts[]) {
  const attended = rows.reduce((n, r) => n + r.present + r.late, 0);
  const marked = attended + rows.reduce((n, r) => n + r.absent, 0);
  return { attended, marked, rate: marked ? (100 * attended) / marked : null };
}
export function trends(date: string, rows: (Counts & { date: string })[]) {
  const days = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.parse(date) + (i - 29) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { date: day, ...totals(rows.filter((r) => r.date === day)) };
  });
  const current = totals(
    rows.filter((r) => r.date >= days[23].date && r.date <= date),
  );
  const prior = totals(
    rows.filter((r) => r.date >= days[16].date && r.date < days[23].date),
  );
  const change =
    current.rate === null || prior.rate === null
      ? null
      : Math.round((current.rate - prior.rate) * 10) / 10;
  return { days, current, prior, change };
}
