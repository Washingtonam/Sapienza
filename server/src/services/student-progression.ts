export type StudentProgressionDecision = 'promoted' | 'retained' | 'withdrawn' | 'graduated';

export function resolveHistoricalClassId(reportClassId?: string | null, enrollmentClassId?: string | null) {
  return reportClassId || enrollmentClassId || undefined;
}

export function resolveReportCardClassIds(
  cards: Array<{ id: string; studentId: string; schoolYearId: string; classId?: string | null }>,
  enrollments: Array<{ studentId: string; schoolYearId: string; classId: string }>
) {
  const enrollmentByYear = new Map(enrollments.map((enrollment) => [
    `${enrollment.studentId}:${enrollment.schoolYearId}`,
    enrollment.classId
  ]));
  return new Map(cards.map((card) => [
    card.id,
    resolveHistoricalClassId(card.classId, enrollmentByYear.get(`${card.studentId}:${card.schoolYearId}`))
  ]));
}

export function isSameYearEnrollment(existing: { classId: string; termId: string; progressionDecision?: string | null }, requested: { classId: string; termId: string; progressionDecision?: string | null }) {
  return existing.classId === requested.classId
    && existing.termId === requested.termId
    && (!existing.progressionDecision || existing.progressionDecision === requested.progressionDecision);
}

export function progressionStatus(decision: StudentProgressionDecision) {
  return decision === 'withdrawn' ? 'withdrawn' : decision === 'graduated' ? 'graduated' : 'active';
}

export function nextEnrollmentClass(decision: StudentProgressionDecision, classId?: string) {
  return decision === 'promoted' || decision === 'retained' ? classId : undefined;
}
