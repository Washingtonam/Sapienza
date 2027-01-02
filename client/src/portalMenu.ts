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

// Pick destinations only from the same permission-filtered groups as the full menu.
const mobileLabels:Record<string,[string,string]>={
  '/admin/student-profiles':['Students','Students'],
  '/admin/students':['Students','Students'],
  '/admin/finance':['Finance','Finance'],
  '/admin/attendance':['Register','Attendance'],
  '/admin/reports':['Reports','Reports'],
  '/registrar/students':['Students','Students'],
  '/registrar/classes':['Classes','Academics'],
  '/registrar/staff':['Staff','Staff'],
  '/bursar/invoices':['Invoices','Invoices'],
  '/bursar/payments':['Payments','Payments'],
  '/bursar/fees':['Fees','Fees'],
  '/academic-setup':['Setup','Academic setup'],
  '/staff/attendance-command':['Classes','Reports'],
  '/staff/attendance':['Register','Attendance'],
  '/staff/assignments':['Tasks','Assignments'],
  '/staff/grades':['Grades','Grades'],
  '/staff/admissions':['Admissions','Admissions inquiries'],
  '/staff/students':['Students','Students'],
  '/staff/guardians':['Families','Guardian contacts'],
  '/staff/welfare/health':['Health','Health log'],
  '/operations/inventory':['Stock','Inventory'],
  '/student/assignments':['Tasks','Assignments'],
  '/student/records':['Results','Academic records'],
  '/student/cbt':['CBT','CBT'],
  '/family/fees':['Fees','Fees'],
  '/timetable':['Timetable','Weekly timetable'],
  '/calendar':['Calendar','Weekly timetable'],
  '/support':['Support','Support desk'],
  '/notifications':['Alerts','Notifications']
}
export function mobileLinks(groups:Group[]){
 const allowed=new Set(groups.flatMap(([,items])=>items.map(([,path])=>path)))
 const daily=groups.find(([name])=>name==='Daily')?.[1]??[]
 const home=daily[0]?.[1]
 if(!home)return []
 const preferred:Record<string,string[]>={
  '/admin':['/admin/student-profiles','/admin/students','/admin/finance','/admin/attendance','/admin/reports'],
  '/bursar':['/bursar/invoices','/bursar/payments','/bursar/fees'],
  '/student':['/student/assignments','/student/records','/student/cbt']
 }
 const links=[{path:home,label:'Home',icon:'Mobile home'}]
 const alerts=allowed.has('/notifications')
 const choices=preferred[home]??daily.slice(1).map(([,path])=>path)
 for(const path of [...choices,'/calendar','/support']){
   if(links.length >= (alerts?3:4))break
   if(!allowed.has(path)||!mobileLabels[path]||path==='/notifications')continue
   const [label,icon]=mobileLabels[path]
   if(!links.some(link=>link.label===label))links.push({path,label,icon})
 }
 if(alerts)links.push({path:'/notifications',label:'Alerts',icon:'Notifications'})
 return links
}
