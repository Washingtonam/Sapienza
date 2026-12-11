export function consecutiveRecordedAbsences(records: Array<{ studentId: unknown; status: string; date: Date }>) {
  const counts = new Map<string, number>();
  const completed = new Set<string>();
  for (const record of [...records].sort((left, right) => right.date.getTime() - left.date.getTime())) {
    const studentId = String(record.studentId);
    if (completed.has(studentId)) continue;
    if (record.status === 'absent') {
      counts.set(studentId, (counts.get(studentId) ?? 0) + 1);
    } else {
      completed.add(studentId);
      if (!counts.has(studentId)) counts.set(studentId, 0);
    }
  }
  return counts;
}

export function currentAbsenceStreak(records: Array<{ status: string; date: Date }>) {
  const sorted = [...records].sort((left, right) => right.date.getTime() - left.date.getTime());
  let count = 0;
  let startDate: Date | undefined;
  for (const record of sorted) {
    if (record.status !== 'absent') break;
    count++;
    startDate = record.date;
  }
  return { count, startDate };
}

export function isAbsenceAlertEligible(consecutiveAbsences: number) {
  return consecutiveAbsences >= 2;
}

export function absenceNotificationDedupeKey(studentId: string, streakStartDate: Date, recipientId: string, channel: string) {
  return `absence:${studentId}:${streakStartDate.toISOString().slice(0, 10)}:${recipientId}:${channel}`;
}
