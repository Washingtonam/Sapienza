import type { ManagedReportCard, StudentReportCard } from './api';

type PdfPage = { width: number; height: number; content: string[] };

function pdfString(value: unknown) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function text(page: PdfPage, value: unknown, x: number, y: number, size = 10, bold = false) {
  page.content.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfString(value)}) Tj ET`);
}

function line(page: PdfPage, x1: number, y1: number, x2: number, y2: number) {
  page.content.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
}

function pdfBlob(pages: PdfPage[]) {
  const objects: string[] = [];
  const pageObjectIds = pages.map((_, index) => 5 + index * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  pages.forEach((page, index) => {
    const pageId = pageObjectIds[index];
    const contentId = pageId + 1;
    const stream = page.content.join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = document.length;
    document += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) document += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  document += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([document], { type: 'application/pdf' });
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFilename(value: string) {
  return value.trim().replace(/[^a-z0-9-]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'school-report';
}

export function downloadReportCardPdf(card: StudentReportCard, schoolName: string) {
  download(createReportCardPdf(card, schoolName), `${safeFilename(card.schoolYearId.name)}-${safeFilename(card.term)}-report-card.pdf`);
}

export function createReportCardPdf(card: StudentReportCard, schoolName: string) {
  const page: PdfPage = { width: 595, height: 842, content: [] };
  text(page, schoolName, 50, 790, 18, true);
  text(page, 'STUDENT REPORT CARD', 50, 762, 13, true);
  text(page, `${card.schoolYearId.name} - ${card.term}`, 50, 742, 10);
  text(page, `Student: ${card.studentId.userId ? `${card.studentId.userId.firstName} ${card.studentId.userId.lastName}` : card.studentId.admissionNumber ?? 'Student'}`, 50, 710, 11, true);
  text(page, `Class position: ${card.position ?? '-'}`, 50, 690);
  text(page, `Term average: ${card.average.toFixed(2)}%`, 350, 690);
  line(page, 50, 674, 545, 674);
  text(page, 'Subject', 50, 654, 10, true);
  text(page, 'Average', 360, 654, 10, true);
  text(page, 'Grade', 475, 654, 10, true);
  let y = 632;
  for (const subject of card.subjects) {
    text(page, subject.subjectName, 50, y);
    text(page, `${subject.average.toFixed(2)}%`, 360, y);
    text(page, subject.grade, 475, y);
    line(page, 50, y - 7, 545, y - 7);
    y -= 25;
  }
  y -= 20;
  if (card.teacherComment) { text(page, 'CLASS TEACHER COMMENT', 50, y, 9, true); text(page, card.teacherComment.slice(0, 100), 50, y - 18, 9); y -= 48; }
  if (card.principalComment) { text(page, 'ADMINISTRATOR COMMENT', 50, y, 9, true); text(page, card.principalComment.slice(0, 100), 50, y - 18, 9); y -= 48; }
  line(page, 70, 95, 250, 95);
  line(page, 345, 95, 525, 95);
  text(page, 'Class Teacher', 70, 78, 9);
  text(page, 'Administrator', 345, 78, 9);
  return pdfBlob([page]);
}

export function downloadBroadsheetPdf(input: {
  schoolName: string;
  className: string;
  level: string;
  year: string;
  term: string;
  subjects: string[];
  cards: Array<{ card: ManagedReportCard; position: number }>;
}) {
  download(createBroadsheetPdf(input), `${safeFilename(input.className)}-${safeFilename(input.term)}-broadsheet.pdf`);
}

export function createBroadsheetPdf(input: {
  schoolName: string;
  className: string;
  level: string;
  year: string;
  term: string;
  subjects: string[];
  cards: Array<{ card: ManagedReportCard; position: number }>;
}) {
  const pageWidth = 1191;
  const pageHeight = 842;
  const pages: PdfPage[] = [];
  const rowsPerPage = 25;
  const positionWidth = 45;
  const admissionWidth = 95;
  const studentWidth = 155;
  const averageWidth = 65;
  const subjectWidth = (pageWidth - 80 - positionWidth - admissionWidth - studentWidth - averageWidth) / Math.max(input.subjects.length, 1);
  for (let start = 0; start < input.cards.length; start += rowsPerPage) {
    const page: PdfPage = { width: pageWidth, height: pageHeight, content: [] };
    text(page, input.schoolName, 40, 800, 17, true);
    text(page, 'CLASS BROADSHEET', 40, 776, 13, true);
    text(page, `${input.className} - ${input.level} | ${input.year} - ${input.term}`, 40, 756, 10);
    const x0 = 40;
    const columns = [positionWidth, admissionWidth, studentWidth, ...input.subjects.map(() => subjectWidth), averageWidth];
    const labels = ['Position', 'Admission no.', 'Student', ...input.subjects, 'Average'];
    let x = x0;
    let y = 724;
    labels.forEach((label, index) => {
      text(page, label.slice(0, Math.max(8, Math.floor(columns[index] / 4))), x + 3, y, 7, true);
      x += columns[index];
    });
    line(page, x0, y - 7, pageWidth - 40, y - 7);
    y -= 23;
    for (const { card, position } of input.cards.slice(start, start + rowsPerPage)) {
      const values = [
        position,
        card.studentId.admissionNumber,
        `${card.studentId.userId.firstName} ${card.studentId.userId.lastName}`,
        ...input.subjects.map((subject) => {
          const result = card.subjects.find((entry) => entry.subjectName === subject);
          return result ? result.average.toFixed(2) : '-';
        }),
        `${card.average.toFixed(2)}%`
      ];
      x = x0;
      values.forEach((value, index) => {
        text(page, String(value).slice(0, Math.max(8, Math.floor(columns[index] / 4))), x + 3, y, 7);
        x += columns[index];
      });
      y -= 20;
    }
    line(page, 50, 65, 380, 65);
    line(page, 430, 65, 760, 65);
    text(page, 'Class Teacher', 50, 48, 9);
    text(page, 'Administrator', 430, 48, 9);
    pages.push(page);
  }
  if (!pages.length) pages.push({ width: pageWidth, height: pageHeight, content: [] });
  return pdfBlob(pages);
}
