const localDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const readable = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
export function deadline(start?: string, weeks = 4) {
  if (!start || !Number.isFinite(Date.parse(start))) return '';
  const day = new Date(localDay.format(new Date(start)) + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + weeks * 7);
  return day.toISOString().slice(0, 10);
}
export function feeDate(date: string) {
  return date && Number.isFinite(Date.parse(date))
    ? readable.format(new Date(date))
    : 'No date';
}
export type DueInvoice = {
  balance: number;
  dueDate: string;
  approvalStatus?: string;
  status?: string;
};
export function deadlines(invoices: DueInvoice[], today = new Date()) {
  const now = localDay.format(today);
  const open = invoices
    .filter(
      (i) =>
        i.balance > 0 &&
        i.status !== 'paid' &&
        (!i.approvalStatus || i.approvalStatus === 'approved') &&
        Number.isFinite(Date.parse(i.dueDate)),
    )
    .map((i) => deadline(i.dueDate, 0))
    .sort();
  const overdue = open.filter((d) => d < now).length;
  const next = open[overdue];
  const days = next
    ? Math.round((Date.parse(next) - Date.parse(now)) / 86400000)
    : null;
  return { overdue, next, days, count: open.filter((d) => d === next).length };
}
