export function checkColumns(headers: string[], rows: string[][]) {
  const named = headers.filter(Boolean);
  if (new Set(named).size !== named.length)
    throw Error(
      'A column heading appears twice. Keep only one copy of each column.',
    );
  if (rows.some((row) => row.some((v, i) => v.trim() && !headers[i])))
    throw Error(
      'Some data has no column heading. Check for missing headings or extra commas.',
    );
}
export function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}
type Person = { firstName: string; middleName?: string; lastName: string };
const identity = (values: string[]) =>
  values.filter(Boolean).join(' ').trim().toLowerCase().replace(/\s+/g, ' ');
export function studentRows(
  headers: string[],
  rows: string[][],
  rowNumbers: number[],
  existing: Person[],
) {
  checkColumns(headers, rows);
  if (
    headers.some((h) => ['role', 'jobtitle', 'email', 'nationalid'].includes(h))
  )
    throw Error(
      'Use the student template. Staff and parent rosters cannot be enrolled as students. Use guardianEmail for a guardian.',
    );
  if (!headers.includes('firstname') || !headers.includes('lastname'))
    throw Error('Student rosters need firstName and lastName columns.');
  if (!rows.length || rows.length > 25000)
    throw Error('Choose a roster with 1 to 25,000 students.');
  const roster = new Set(
    existing.map((u) =>
      identity([u.firstName, u.middleName || '', u.lastName]),
    ),
  );
  const mapped = rows.map(
    (values) =>
      Object.fromEntries(
        headers.map((h, i) => [h, (values[i] || '').trim()]),
      ) as Record<string, string>,
  );
  const names = mapped.map((s) =>
    identity([s.firstname, s.middlename, s.lastname]),
  );
  const codes = mapped.map((s) => (s.logincode || '').toUpperCase());
  function repeated(values: string[]) {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) duplicates.add(value);
      seen.add(value);
    }
    return duplicates;
  }
  const repeatedCodes = repeated(codes);
  const repeatedNames = repeated(names);
  return mapped.map((student, index) => {
    const issues: string[] = [];
    const warnings: string[] = [];
    const code = codes[index];
    student.logincode = code;
    if (!student.firstname || !student.lastname)
      issues.push('First name and surname are required.');
    if (code && repeatedCodes.has(code))
      issues.push('Login code repeated in this file.');
    if (code && code.length > 100) issues.push('Check the login code length.');
    if (
      !code &&
      names[index] &&
      (roster.has(names[index]) || repeatedNames.has(names[index]))
    )
      warnings.push(
        'Same name in this register or file. Check before creating a separate student.',
      );
    for (const [field, label] of [
      ['dateofbirth', 'Birth date'],
      ['admissiondate', 'Admission date'],
    ]) {
      if (student[field] && !isValidIsoDate(student[field]))
        issues.push(label + ' must be a real date in YYYY-MM-DD format.');
    }
    if (
      student.dateofbirth &&
      student.admissiondate &&
      student.dateofbirth > student.admissiondate
    )
      issues.push('Birth date cannot follow admission.');
    if (
      student.gender &&
      !['female', 'male', 'other', 'undisclosed'].includes(
        student.gender.toLowerCase(),
      )
    )
      issues.push('Use female, male, other or undisclosed for gender.');
    if (
      [
        'guardianfirstname',
        'guardianlastname',
        'guardianemail',
        'guardianphone',
        'guardianrelationship',
      ].some((k) => student[k])
    ) {
      if (
        !student.guardianrelationship ||
        student.guardianrelationship.length > 80
      )
        issues.push('Enter a guardian relationship of up to 80 characters.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.guardianemail || ''))
        issues.push('Enter a valid guardian email.');
      if (student.guardianphone?.length > 40)
        issues.push('Guardian phone exceeds 40 characters.');
      if (!student.guardianfirstname || !student.guardianlastname)
        warnings.push(
          'Guardian names are required for a new guardian account.',
        );
    }
    return {
      student,
      rowNumber: rowNumbers[index] ?? index + 2,
      issues,
      warnings,
    };
  });
}

export function checkParentColumns(headers: string[], rows: string[][]) {
  checkColumns(headers, rows);
  if (
    headers.some((key) =>
      ['role', 'jobtitle', 'nationalid', 'logincode', 'guardianemail'].includes(
        key,
      ),
    )
  ) {
    throw new Error(
      'Use the parent account template. Staff and student rosters cannot be imported as parent accounts.',
    );
  }
}

type Target = { _id: string; name: string; arm?: string };
export function classLabel(c: Target) {
  const arm = c.arm?.trim();
  return !arm || identity([c.name]).endsWith(' ' + identity([arm]))
    ? c.name
    : c.name + ' · Arm ' + arm;
}
export function routeStudents(
  preview: ReturnType<typeof studentRows>,
  headers: string[],
  classes: Target[],
  single?: Target,
) {
  const keys = headers.filter((h) => h === 'classname' || h === 'class');
  if (keys.length > 1) throw Error('Keep only one class column.');
  if (!keys.length && !single)
    throw Error(
      'Include a Class Name column or select Single class for an older template.',
    );
  return preview.map((row) => {
    const name = row.student[keys[0]] || '';
    if (row.student.logincode) {
      if (name) row.warnings.push('Class ignored for profile updates.');
      return { ...row, classId: '', className: 'Unchanged' };
    }
    const matches = keys.length
      ? classes.filter(
          (c) => name && identity([classLabel(c)]) === identity([name]),
        )
      : [single!];
    const target = matches.length === 1 ? matches[0] : undefined;
    if (!target)
      row.issues.push('Choose one exact class and arm from the Classes sheet.');
    else if (single && target._id !== single._id)
      row.issues.push('Class differs from the selected class.');
    return {
      ...row,
      classId: target?._id || '',
      className: target ? classLabel(target) : name,
    };
  });
}
