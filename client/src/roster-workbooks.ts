import type ExcelJS from 'exceljs';
import { currentSchoolSettings, publicMedia } from './api';
import { parseCsv } from './csv-utils';

export type RosterTemplateKind = 'students' | 'staff' | 'parents';

type RosterColumn = {
  key: string;
  description: string;
  required: boolean;
  example: string;
};

const templates: Record<RosterTemplateKind, { title: string; filename: string; columns: RosterColumn[] }> = {
  students: {
    title: 'Student and primary guardian register',
    filename: 'student-registration-template.xlsx',
    columns: [
      { key: 'loginCode', description: 'Existing student code to update that student; leave blank to create a new student', required: false, example: 'SPCC12345678' },
      { key: 'firstName', description: 'Student first name', required: true, example: 'Ama' },
      { key: 'middleName', description: 'Student middle name', required: false, example: 'Esi' },
      { key: 'lastName', description: 'Student surname', required: true, example: 'Mensah' },
      { key: 'admissionDate', description: 'Registration date (YYYY-MM-DD)', required: false, example: '2026-09-01' },
      { key: 'dateOfBirth', description: 'Date of birth (YYYY-MM-DD)', required: false, example: '2015-03-14' },
      { key: 'gender', description: 'female, male, other, or undisclosed', required: false, example: 'female' },
      { key: 'address', description: 'Student home address', required: false, example: '12 School Road' },
      { key: 'guardianFirstName', description: 'Primary guardian first name (required for a new guardian account)', required: false, example: 'Kofi' },
      { key: 'guardianLastName', description: 'Primary guardian surname (required for a new guardian account)', required: false, example: 'Mensah' },
      { key: 'guardianEmail', description: 'Primary guardian email; links or creates the guardian account', required: false, example: 'parent@example.com' },
      { key: 'guardianPhone', description: 'Primary guardian phone number', required: false, example: '+233 20 000 0000' },
      { key: 'guardianRelationship', description: 'Relationship to student (required when guardian details are entered)', required: false, example: 'Mother' }
    ]
  },
  staff: {
    title: 'Staff register',
    filename: 'staff-roster-template.xlsx',
    columns: [
      { key: 'firstName', description: 'Staff first name', required: true, example: 'Akosua' },
      { key: 'lastName', description: 'Staff surname', required: true, example: 'Owusu' },
      { key: 'email', description: 'Work email and login identifier', required: true, example: 'akosua@example.com' },
      { key: 'phoneNumber', description: 'Staff phone number', required: false, example: '+233 20 000 0000' },
      { key: 'nationalId', description: 'Optional NIN; encrypted at rest and visible only to Super Admins and Administrators', required: false, example: 'Enter only if required' },
      { key: 'role', description: 'teacher, bursar, registrar, secretary, head_teacher, school_nurse, or pta_executive', required: true, example: 'teacher' },
      { key: 'jobTitle', description: 'Official position or title', required: true, example: 'Class Teacher' },
      { key: 'department', description: 'Department or school unit', required: false, example: 'Primary' },
      { key: 'hireDate', description: 'Start date (YYYY-MM-DD)', required: false, example: '2026-09-01' }
    ]
  },
  parents: {
    title: 'Parent and guardian account register',
    filename: 'parent-account-template.xlsx',
    columns: [
      { key: 'firstName', description: 'Parent or guardian first name', required: true, example: 'Kofi' },
      { key: 'lastName', description: 'Parent or guardian surname', required: true, example: 'Mensah' },
      { key: 'email', description: 'Email used to sign in', required: true, example: 'parent@example.com' }
    ]
  }
};

function normalizedHeader(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z\d]/g, '');
}

function displayHeader(key: string, required: boolean) {
  const label = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\b\w/g, (letter) => letter.toUpperCase());
  return required ? `${label} *` : label;
}

function cellText(cell: ExcelJS.Cell) {
  const value = cell.value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return cell.text.trim();
}

async function logoAsPng(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Unable to load the published school logo for the Excel template');
  const logo = await response.blob();
  const objectUrl = URL.createObjectURL(logo);
  try {
    const image = new Image();
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The published school logo could not be decoded'));
    });
    const scale = Math.min(1, 480 / image.naturalWidth, 240 / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare the school logo for the Excel template');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return {
      base64: canvas.toDataURL('image/png').split(',')[1],
      width: canvas.width,
      height: canvas.height
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function downloadRosterWorkbook(kind: RosterTemplateKind, scope?: {yearId:string; year:string; names:string[]}) {
  const { default: ExcelJSModule } = await import('exceljs');
  const template = {...templates[kind]};
  if (scope) {
    template.title += ' · ' + scope.year;
    template.columns = [{key:'className',description:'Choose the class and arm for each new student. Profile updates never change classes.',required:true,example:scope.names[0]}, ...template.columns];
  }
  const [{ settings }, { media }] = await Promise.all([currentSchoolSettings(), publicMedia()]);
  const logoUrl = media.find((asset) => asset.key === 'school.logo')?.url;
  const logo = logoUrl
    ? await logoAsPng(logoUrl).catch((error: unknown) => {
      console.warn('School logo could not be added to the spreadsheet template; continuing without it.', error);
      return undefined;
    })
    : undefined;
  const workbook = new ExcelJSModule.Workbook();
  workbook.creator = settings.schoolName;
  workbook.subject = template.title;
  workbook.title = `${settings.schoolName} - ${template.title}`;

  const instructions = workbook.addWorksheet('Instructions');
  const roster = workbook.addWorksheet('Roster');
  const primaryColor = settings.palette.primary.replace('#', '').toUpperCase();
  const secondaryColor = settings.palette.secondary.replace('#', '').toUpperCase();
  const accentColor = settings.palette.accent.replace('#', '').toUpperCase();
  const finalColumn = template.columns.length;
  const hasLogo = Boolean(logo);
  const titleStartColumn = hasLogo ? 4 : 1;
  const titleEndColumn = Math.max(finalColumn, 8);

  for (const sheet of [instructions, roster]) {
    sheet.properties.defaultRowHeight = 22;
    sheet.properties.tabColor = { argb: `FF${primaryColor}` };
    sheet.columns = Array.from({ length: Math.max(finalColumn, 8) }, (_, index) => ({
      width: index < finalColumn ? Math.max(19, Math.min(32, template.columns[index]?.key.length + 8 || 22)) : 18
    }));
    for (const rowNumber of [1, 2, 3, 4]) {
      sheet.mergeCells(rowNumber, titleStartColumn, rowNumber, titleEndColumn);
    }
    sheet.getCell(1, titleStartColumn).value = settings.schoolName;
    sheet.getCell(1, titleStartColumn).font = { bold: true, size: 18, color: { argb: primaryColor } };
    sheet.getCell(1, titleStartColumn).alignment = { vertical: 'middle' };
    sheet.getCell(2, titleStartColumn).value = settings.tagline;
    sheet.getCell(2, titleStartColumn).font = { italic: true, size: 11, color: { argb: accentColor } };
    sheet.getCell(2, titleStartColumn).alignment = { vertical: 'middle' };
    sheet.getCell(3, titleStartColumn).value = template.title;
    sheet.getCell(3, titleStartColumn).font = { bold: true, size: 14, color: { argb: primaryColor } };
    sheet.getCell(3, titleStartColumn).alignment = { vertical: 'middle' };
    sheet.getCell(4, titleStartColumn).value = 'Complete one record per row. Keep the roster column headers unchanged.';
    sheet.getCell(4, titleStartColumn).font = { size: 10, color: { argb: 'FF4B5563' } };
    sheet.getCell(4, titleStartColumn).alignment = { vertical: 'middle', wrapText: true };
    sheet.getRow(1).height = 30;
    sheet.getRow(2).height = 24;
    sheet.getRow(3).height = 28;
    sheet.getRow(4).height = 25;
    if (logo) {
      const imageId = workbook.addImage({ base64: logo.base64, extension: 'png' });
      const scale = Math.min(132 / logo.width, 72 / logo.height);
      sheet.addImage(imageId, {
        tl: { col: 0.15, row: 0.3 },
        ext: { width: Math.round(logo.width * scale), height: Math.round(logo.height * scale) }
      });
    }
  }

  const rosterHeader = roster.getRow(6);
  template.columns.forEach((column, index) => {
    const cell = rosterHeader.getCell(index + 1);
    cell.value = displayHeader(column.key, column.required);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${primaryColor}` } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  });
  rosterHeader.height = 38;
  roster.views = [{ state: 'frozen', ySplit: 6 }];
  roster.autoFilter = { from: { row: 6, column: 1 }, to: { row: 6, column: finalColumn } };
  for (let rowNumber = 7; rowNumber <= 22; rowNumber += 1) {
    const row = roster.getRow(rowNumber);
    row.height = 24;
    for (let columnNumber = 1; columnNumber <= finalColumn; columnNumber += 1) {
      const cell = row.getCell(columnNumber);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowNumber % 2 ? 'FFFFFFFF' : `FF${secondaryColor}` } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFD7DEE5' } } };
    }
  }

  instructions.getCell('A6').value = 'How to use this roster';
  instructions.getCell('A6').font = { bold: true, size: 13, color: { argb: primaryColor } };
  instructions.getCell('A7').value = '1. Enter one student or staff member per row on the Roster sheet.';
  instructions.getCell('A8').value = '2. Do not rename or remove the header row. Optional fields may be left blank.';
  instructions.getCell('A9').value = kind === 'students'
    ? '3. Guardian fields are optional. If supplied, email and relationship are required. The guardian is linked or created during import.'
    : kind === 'staff'
      ? '3. Staff codes and employee numbers are generated during import. A strong password is created and delivered separately.'
      : '3. This template creates standalone parent accounts. For student enrollment, enter guardian details directly in the student roster instead.';
  instructions.getCell('A10').value = kind === 'students'
    ? '4. Dates use YYYY-MM-DD. A loginCode updates that student; a blank loginCode creates a new student.'
    : kind === 'staff'
      ? '4. Dates use YYYY-MM-DD. NIN is optional, encrypted at rest, and restricted to Super Admins and Administrators.'
      : '4. The parent account can later be linked to students from Guardian contacts.';
  if (kind === 'students') instructions.getCell('A11').value = '5. On update rows, blank optional fields preserve existing student details and guardian links.';
  instructions.mergeCells(6, 1, 6, 4);
  for (let rowNumber = 7; rowNumber <= 10; rowNumber += 1) instructions.mergeCells(rowNumber, 1, rowNumber, 4);
  if (kind === 'students') instructions.mergeCells(11, 1, 11, 4);
  const fieldHeader = instructions.getRow(12);
  ['Column', 'Description', 'Required', 'Example'].forEach((value, index) => {
    const cell = fieldHeader.getCell(index + 1);
    cell.value = value;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${primaryColor}` } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  template.columns.forEach((column, index) => {
    const row = instructions.getRow(index + 13);
    row.values = [column.key, column.description, column.required ? 'Yes' : 'No', column.example];
    row.alignment = { vertical: 'top', wrapText: true };
    if (index % 2) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${secondaryColor}` } };
      });
    }
  });
  instructions.columns = [{ width: 25 }, { width: 72 }, { width: 14 }, { width: 32 }];
  instructions.views = [{ state: 'frozen', ySplit: 12 }];
  if (scope) {
    const list = workbook.addWorksheet('Classes');
    list.getColumn(1).width = 45;
    list.addRow([scope.year, scope.yearId]).font = {bold:true};
    list.getColumn(2).hidden = true;
    scope.names.forEach(name => list.addRow([name]));
    workbook.definedNames.add('Classes!$A$2:$A$' + (scope.names.length + 1), 'SchoolClasses');
    for (let i=7; i<=25006; i++) {
      roster.getCell(i,1).dataValidation = {
        type:'list', formulae:['SchoolClasses'], allowBlank:true,
        showErrorMessage:true, error:'Choose a class from the list.'
      };
    }
    instructions.getCell('A7').value = '1. Use one Roster for all classes. Select Class Name for each new student. See Classes for the list.';
  }
  const content = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([new Uint8Array(content)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = template.filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ExcelJS assumes fixed paths for comments and their VML drawings. Other
// spreadsheet editors can move either part when saving our older templates.
// Ignore only those relationship types in a temporary copy for value import.
async function withoutRosterNotes(bytes: ArrayBuffer) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);
  const notes = /http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/(comments|vmlDrawing)(?=["'])/g;
  for (const entry of zip.file(/^xl\/worksheets\/_rels\/[^/]+\.rels$/i)) {
    const xml = await entry.async('string');
    const clean = xml.replace(notes, 'urn:marthington:ignored:$1');
    if (clean !== xml) zip.file(entry.name, clean);
  }
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

async function loadRosterWorkbook(file: File) {
  const { default: ExcelJSModule } = await import('exceljs');
  const bytes = await file.arrayBuffer();
  try {
    const workbook = new ExcelJSModule.Workbook();
    try {
      await workbook.xlsx.load(bytes);
      return workbook;
    } catch (error) {
      if (!(error instanceof Error) || !/comments|vmlDrawing/i.test(error.message)) throw error;
      const retry = new ExcelJSModule.Workbook();
      await retry.xlsx.load(await withoutRosterNotes(bytes));
      return retry;
    }
  } catch {
    throw new Error('Unable to read this Excel workbook. Save a new .xlsx copy without password protection, or export the Roster sheet as CSV and try again.');
  }
}

export async function readRosterFile(file: File) {
  if (file.name.toLowerCase().endsWith('.csv')) {
    const lines: number[] = [];
    const parsed = parseCsv(await file.text(), lines);
    // Excel retains the school banner when exporting the entire Roster sheet.
    // Only skip a banner with single-value lines, never ordinary records.
    const headerIndex = parsed.slice(0, 6).findIndex((row) => {
      const names = row.map(normalizedHeader);
      return names.includes('firstname') && names.includes('lastname');
    });
    const start = headerIndex > 0 && parsed.slice(0, headerIndex).every(row => row.filter(Boolean).length === 1)
      ? headerIndex : 0;
    const headers = parsed[start]?.map(normalizedHeader) ?? [];
    return { headers, yearId: undefined, rows: parsed.slice(start + 1), rowNumbers: lines.slice(start + 1) };
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Choose a formatted .xlsx workbook or a .csv roster');
  }

  const workbook = await loadRosterWorkbook(file);
  const worksheet = workbook.getWorksheet('Roster') ?? workbook.worksheets[0];
  if (!worksheet) throw new Error('The workbook does not contain a roster sheet');
  let headerRowNumber = 0;
  let headers: string[] = [];
  const width = worksheet.columnCount;
  worksheet.eachRow((row, rowNumber) => {
    if (headerRowNumber) return;
    const values = Array.from({ length: width }, (_, index) => cellText(row.getCell(index + 1)));
    const normalized = values.map(normalizedHeader);
    if (!headerRowNumber && normalized.includes('firstname') && normalized.includes('lastname')) {
      headerRowNumber = rowNumber;
      headers = normalized;
    }
  });
  if (!headerRowNumber) throw new Error('Could not find firstName and lastName columns in the workbook');
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const values = Array.from({ length: headers.length }, (_, index) => cellText(row.getCell(index + 1)));
    if (values.some((value) => value.length > 0)) {
      rows.push(values);
      rowNumbers.push(rowNumber);
    }
  });
  return { headers, rows, rowNumbers, yearId: workbook.getWorksheet('Classes')?.getCell('B1').text };
}
