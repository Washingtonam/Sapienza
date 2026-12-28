import { describe, expect, it } from 'vitest';
import { createBroadsheetPdf, createReportCardPdf } from '../../client/src/report-pdf.ts';
import type { ManagedReportCard, StudentReportCard } from '../../client/src/api.ts';

const reportCard: StudentReportCard = {
  _id: 'report-1',
  studentId: { _id: 'student-1', admissionNumber: 'ADM-001', userId: { firstName: 'Ada', lastName: 'Okafor' } },
  schoolYearId: { _id: 'year-1', name: '2025/2026' },
  term: 'First Term',
  subjects: [{ subjectName: 'Mathematics', average: 88, grade: 'A' }],
  average: 88,
  position: 1,
  publishedAt: '2026-12-01T00:00:00.000Z'
};

const managedCard: ManagedReportCard = {
  ...reportCard,
  classId: { _id: 'class-1', name: 'Primary 1', level: 'Primary' },
  studentId: { ...reportCard.studentId, userId: { firstName: 'Ada', lastName: 'Okafor', email: 'ada@example.test' }, classId: { _id: 'class-1', name: 'Primary 1', level: 'Primary' } },
  schoolYearId: { _id: 'year-1', name: '2025/2026' }
};

describe('print-ready result PDFs', () => {
  it('creates an individual report PDF with only the supplied published result content', async () => {
    const pdf = await createReportCardPdf(reportCard, 'Sapienza School').text();
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('(Sapienza School)');
    expect(pdf).toContain('(Class position: 1)');
    expect(pdf).toContain('(Mathematics)');
    expect(pdf).toContain('(Administrator)');
    expect(pdf).toContain('startxref');
  });

  it('preserves tied persisted positions in a downloadable broadsheet PDF', async () => {
    const secondCard: ManagedReportCard = {
      ...managedCard,
      _id: 'report-2',
      studentId: { ...managedCard.studentId, _id: 'student-2', admissionNumber: 'ADM-002', userId: { firstName: 'Bola', lastName: 'Adebayo', email: 'bola@example.test' } },
      position: 1
    };
    const pdf = await createBroadsheetPdf({
      schoolName: 'Sapienza School',
      className: 'Primary 1',
      level: 'Primary',
      year: '2025/2026',
      term: 'First Term',
      subjects: ['Mathematics'],
      cards: [{ card: managedCard, position: 1 }, { card: secondCard, position: 1 }]
    }).text();
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain('(CLASS BROADSHEET)');
    expect(pdf).toContain('(Ada Okafor)');
    expect(pdf).toContain('(Bola Adebayo)');
    expect(pdf.match(/\(1\) Tj/g)).toHaveLength(2);
  });
});

it('embeds branding and paginates a long list of subjects',async()=>{
 const asset=()=>({width:1,height:1,hex:'FFD8FFD9'});
 const pdf=await createReportCardPdf({...reportCard,subjects:Array(32).fill(reportCard.subjects[0])},'School',asset(),{crest:asset(),signature:asset(),stamp:asset(),primary:'#123456'}).text();
 expect(pdf).toContain('/Count 2');
 expect(pdf).toContain('/Im4 Do');
 expect(pdf.match(/Administrator/g)).toHaveLength(1);
});
