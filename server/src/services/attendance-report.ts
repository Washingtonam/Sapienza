export type PopulatedAttendanceRecord = {
  _id: unknown;
  date: Date;
  createdAt?: Date;
  status: 'present' | 'absent' | 'late' | 'excused';
  studentId: {
    admissionNumber: string;
    userId: { firstName: string; middleName?: string; lastName: string } | null;
  } | null;
  classId: { name: string; level: string; section?: string; arm?: string } | null;
  subjectId: { name: string; code: string } | null;
};

export function formatAttendanceReportRecord(record: PopulatedAttendanceRecord) {
  return {
    id: String(record._id),
    studentName: record.studentId?.userId
      ? [record.studentId.userId.firstName, record.studentId.userId.middleName, record.studentId.userId.lastName].filter(Boolean).join(' ')
      : 'Unknown student',
    admissionNumber: record.studentId?.admissionNumber ?? '',
    date: record.date.toISOString().slice(0, 10),
    recordedAt: record.createdAt?.toISOString() ?? '',
    status: record.status,
    className: record.classId?.section
      ? [...new Set([record.classId.section, record.classId.level, record.classId.arm && "Arm " + record.classId.arm, record.classId.name].filter(Boolean))].join(" · ")
      : record.classId?.name ?? 'Unknown class',
    subjectName: record.subjectId?.name ?? 'Roll call'
  };
}
