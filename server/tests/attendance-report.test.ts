import { describe, expect, it } from 'vitest';
import { formatAttendanceReportRecord } from '../src/services/attendance-report.js';

describe('attendance report rows', () => {
  it('formats populated student, class, subject, and recorded timestamp as readable values', () => {
    const row = formatAttendanceReportRecord({
      _id: 'record-1',
      studentId: {
        admissionNumber: 'SPCC12345678',
        userId: { firstName: 'Ama', middleName: 'Esi', lastName: 'Mensah' }
      },
      classId: { name: 'Primary 6', level: 'Primary' },
      subjectId: { name: 'Mathematics', code: 'MATH' },
      date: new Date('2026-12-12T00:00:00.000Z'),
      createdAt: new Date('2026-12-12T08:42:15.000Z'),
      status: 'absent'
    });

    expect(row).toMatchObject({
      studentName: 'Ama Esi Mensah',
      admissionNumber: 'SPCC12345678',
      date: '2026-12-12',
      recordedAt: '2026-12-12T08:42:15.000Z',
      status: 'absent',
      className: 'Primary 6',
      subjectName: 'Mathematics'
    });
    expect(Object.values(row).join(' ')).not.toContain('[object Object]');
  });
});
