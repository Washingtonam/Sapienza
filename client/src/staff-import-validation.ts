import type { StaffRoleName } from './api';

const assignableStaffRoles = new Set<StaffRoleName>(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive']);

export type StaffImportRow = {
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  roleName: StaffRoleName | '';
  jobTitle: string;
  department: string;
  hireDate: string;
  phoneNumber: string;
  nationalId: string;
  issues: string[];
};

function isAssignableStaffRole(role: string): role is StaffRoleName {
  return assignableStaffRoles.has(role as StaffRoleName);
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function buildStaffImportPreview(headers: string[], rows: string[][], rowNumbers: number[], existingEmails: string[]) {
  const requiredHeaders = ['firstname', 'lastname', 'email', 'role', 'jobtitle'];
  const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
  if (missingHeaders.length) throw new Error(`Missing required roster columns: ${missingHeaders.join(', ')}`);
  if (!rows.length) throw new Error('The roster workbook has no staff rows');
  if (rows.length > 100) throw new Error('Import up to 100 staff members at a time');

  const records = rows.map((values) => Object.fromEntries(headers.map((header, column) => [header, (values[column] ?? '').trim()])));
  const emailCounts = new Map<string, number>();
  records.forEach((row) => {
    const email = (row.email ?? '').toLowerCase();
    if (email) emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
  });
  const existingEmailSet = new Set(existingEmails.map((email) => email.toLowerCase()));

  return records.map((row, index): StaffImportRow => {
    const email = (row.email ?? '').toLowerCase();
    const rawRole = (row.role ?? '').toLowerCase().replace(/\s+/g, '_');
    const roleName = isAssignableStaffRole(rawRole) ? rawRole : '';
    const issues: string[] = [];
    if (!row.firstname || !row.lastname || !email || !row.jobtitle) issues.push('First name, last name, email, and job title are required.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push('Enter a valid email address.');
    if (email && (emailCounts.get(email) ?? 0) > 1) issues.push('This email appears more than once in the file.');
    if (email && existingEmailSet.has(email)) issues.push('An account with this email already exists.');
    if (!roleName) issues.push(`Role must be one of ${[...assignableStaffRoles].join(', ')}.`);
    if (row.hiredate && !isValidIsoDate(row.hiredate)) issues.push('Hire date must use YYYY-MM-DD and be a real calendar date.');
    if (row.phonenumber && row.phonenumber.length > 40) issues.push('Phone number must be 40 characters or fewer.');
    if (row.nationalid && row.nationalid.length > 64) issues.push('National ID must be 64 characters or fewer.');
    return {
      rowNumber: rowNumbers[index] ?? index + 2,
      firstName: row.firstname ?? '',
      lastName: row.lastname ?? '',
      email,
      roleName,
      jobTitle: row.jobtitle ?? '',
      department: row.department ?? '',
      hireDate: row.hiredate ?? '',
      phoneNumber: row.phonenumber ?? '',
      nationalId: row.nationalid ?? '',
      issues
    };
  });
}
