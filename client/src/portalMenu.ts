type Item = [string, string];
type Group = [string, Item[]];

// Order existing permitted links only. Never create access from a role name.
const shortcuts: Record<string, string[]> = {
  '/staff': [],
  '/registrar': ['/registrar/students', '/registrar/classes', '/registrar/staff', '/registrar/records'],
  '/bursar': ['/bursar/overview', '/bursar/invoices', '/bursar/payments', '/bursar/fees'],
  '/student': ['/timetable', '/student/assignments', '/student/records', '/student/cbt'],
  '/family/welfare': ['/family/fees', '/timetable', '/notifications'],
  head_teacher: ['/academic-setup', '/staff/attendance-command', '/staff/students', '/staff/report-cards'],
  teacher: ['/staff/attendance', '/timetable', '/staff/assignments', '/staff/grades'],
  secretary: ['/staff/admissions', '/staff/students', '/staff/guardians'],
  school_nurse: ['/staff/welfare/health', '/operations/inventory'],
  pta_executive: ['/support', '/notifications'],
};

const sections: GroupSpec[] = [
  ['Attendance', ['/staff/attendance-command', '/staff/attendance', '/staff/attendance-notifications']],
  ['Academics', ['/academic-setup', '/timetable-reviews', '/timetable', '/staff/assignments', '/staff/grades', '/staff/report-cards', '/staff/cbt']],
  ['Students & families', ['/staff/admissions', '/staff/students', '/staff/guardians', '/registrar/guardians']],
  ['Student welfare', ['/staff/welfare/health', '/staff/welfare/conduct', '/student/welfare']],
  ['Finance', ['/staff/finance/invoices', '/student/fees', '/bursar/newsletter']],
  ['Staff & registers', ['/operations/staff-attendance', '/operations/time-clock']],
  ['Operations', ['/operations/inventory', '/operations/maintenance', '/content-management']],
  ['School updates', ['/notifications', '/calendar']],
  ['Account & help', ['/account/contact', '/support']],
];
type GroupSpec = [string, string[]];

export function portalMenu(roles: string[], links: string[][]): Group[] {
  const remaining = new Map(links.map(([label, path]) => [path, label]));
  const home = links[0][1];
  const office = home === '/staff'
    ? ['head_teacher', 'secretary', 'school_nurse', 'teacher', 'pta_executive'].find(role => roles.includes(role)) ?? home
    : home;
  const groups: Group[] = [];
  function add(title: string, paths: string[]) {
    const items: Item[] = [];
    for (const path of paths) {
      const label = remaining.get(path);
      if (!label) continue;
      items.push([label, path]);
      remaining.delete(path);
    }
    if (items.length) groups.push([title, items]);
  }
  add('Daily', [home, ...(shortcuts[office] ?? [])]);
  for (const [title, paths] of sections) add(title, paths);
  add('More pages', [...remaining.keys()]);
  return groups;
}
