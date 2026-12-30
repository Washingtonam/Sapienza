import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { readRosterFile } from '../../client/src/roster-workbooks';
import { buildStaffImportPreview } from '../../client/src/staff-import-validation';

const client = createRequire(
  new URL('../../client/package.json', import.meta.url),
);
const ExcelJS = client('exceljs');
const JSZip = client('jszip');

it('previews staff from older templates after another editor relocates header notes', async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Instructions');
  const sheet = book.addWorksheet('Roster');
  sheet.getRow(6).values = [
    'First Name *',
    'Last Name *',
    'Email *',
    'Role *',
    'Job Title *',
    'Hire Date',
  ];
  sheet.getCell('A6').note = 'Staff first name';
  sheet.getRow(8).values = [
    'Ada',
    'Obi',
    'ada@example.org',
    'teacher',
    'Class Teacher',
    new Date('2026-01-12'),
  ];
  const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
  const rels = 'xl/worksheets/_rels/sheet2.xml.rels';
  zip.file(
    rels,
    (await zip.file(rels).async('string')).replace(
      '../comments2.xml',
      '/xl/comments/comment1.xml',
    ),
  );
  zip.file(
    'xl/comments/comment1.xml',
    await zip.file('xl/comments2.xml').async('string'),
  );
  zip.remove('xl/comments2.xml');
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  const roster = await readRosterFile({
    name: 'staff.xlsx',
    arrayBuffer: async () => bytes,
  } as File);
  const preview = buildStaffImportPreview(
    roster.headers,
    roster.rows,
    roster.rowNumbers,
    [],
  );
  expect(preview).toMatchObject([
    {
      rowNumber: 8,
      firstName: 'Ada',
      roleName: 'teacher',
      hireDate: '2026-01-12',
      issues: [],
    },
  ]);
});
