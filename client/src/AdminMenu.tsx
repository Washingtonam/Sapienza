import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './admin-menu.css';

type Item = [string, string];
type Props = { groups: [string, Item[]][]; expanded: boolean; setExpanded: (open: boolean) => void };
const icons: Record<string, string> = {
  'School setup':'M4 4h16v16H4z M8 12l3 3 6-7',
  Dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  'Class Attendance': 'M9 4H5v17h14V4h-4 M9 2h6v4H9z M8 13l3 3 5-6',
  Finance: 'M3 7h18v13H3z M3 7V5l14-3v5 M21 11h-6v5h6 M17 13.5h.1',
  Reports: 'M4 3v18h17 M9 16v-5 M14 16V5 M19 16V8',
  'Students & families': 'M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7',
  'Staff & registers': 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 20a7 6 0 0 1 14 0 M17 5q5 3 0 6 M19 15q3 1 3 5',
  Academics: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  'Student welfare': 'M12 21 3 12C-2 5 7 1 12 7c5-6 14-2 9 5z M9 12h6 M12 9v6',
  Operations: 'M3 7h18v13H3z M8 7V4h8v3 M3 12q9 3 18 0 M12 12v3',
  Administration: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  Search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  Arrow: 'M6 9l6 6 6-6',
};
for (const [name, icon] of Object.entries({
  'Family dashboard': 'Dashboard', 'Academic setup': 'School setup',
  'Mark attendance': 'Class Attendance', Attendance: 'Class Attendance',
  'Attendance overview': 'Reports', 'Finance overview': 'Reports', 'Academic records': 'Reports',
  'Report cards': 'Reports', Grades: 'Reports', 'Health log': 'Student welfare',
  'Student register': 'Students & families', Students: 'Students & families',
  'Guardian contacts': 'Staff & registers', Staff: 'Staff & registers',
  'Admissions inquiries': 'Students & families', 'Fee structures': 'Finance',
  Payments: 'Finance', Fees: 'Finance', Invoices: 'Finance', Assignments: 'Academics',
  CBT: 'School setup', Inventory: 'Operations', 'More pages': 'Dashboard',
  'Account & help': 'Administration', 'Support desk': 'Administration',
})) icons[name] = icons[icon];
icons['Weekly timetable'] = 'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M7 15h3 M14 15h3';
icons['School updates'] = icons.Notifications = 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4z M10 20q2 2 4 0';
icons['Mobile home']='M3 10L12 3L21 10V21H15V14H9V21H3Z'
icons['Mobile more']='M4 6H20M4 12H20M4 18H20'
export function Icon({ name }: { name: string }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
const aliases: Record<string, string> = {
  '/staff/cbt': 'question bank curriculum tests exams',
  '/academic-setup': 'classes arms terms subjects teachers timetable',
  '/registrar/classes': 'classes arms terms subjects teachers timetable',
  '/staff/attendance': 'take attendance register',
  '/staff/attendance-command': 'class attendance absence summary pulse',
  '/admin/finance': 'fees invoices payments billing bursar',
  '/admin/data-management': 'delete remove archive restore recovery reset recycle bin student staff',
  '/admin/users': 'permissions access accounts passwords',
  '/admin/imports': 'upload import excel bulk',
  '/admin/setup': 'onboarding school profile contacts getting started',
  '/admin/branding':'school logo colours colors theme login stamp signature report card',
  '/admin/academics': 'classes terms subjects school year',
  '/admin/students': 'enrolment register students',
  '/admin/guardians': 'parents',
  '/admin/staff-contacts': 'teachers',
  '/content-management': 'website notices announcements',
  '/admin/attendance': 'absent absences register',
  '/admin/finance/bank-account': 'fees settings',
  '/admin/finance/gating': 'fees settings',
};
export function AdminMenu({ groups, expanded, setExpanded }: Props) {
  const { pathname } = useLocation();
  const [daily, ...sections] = groups;
  const active = groups
    .flatMap(([, items]) => items)
    .map(([, path]) => path)
    .filter(
      (path) =>
        pathname === path ||
        (path !== daily[1][0]?.[1] && pathname.startsWith(path + '/')) ||
        (path === '/admin/academics' && pathname.startsWith('/admin/classes/')),
    )
    .sort((a, b) => b.length - a.length)[0];
  const current = sections.find(([, items]) => items.some(([, path]) => path === active))?.[0];
  const [open, setOpen] = useState(current);
  const [query, search] = useState('');
  const term = expanded ? query.trim().toLowerCase() : '';
  const matches = groups.flatMap(([group, items]) =>
    items.filter(([label, path]) =>
      term
        .split(/\s+/)
        .every((word) => (group + ' ' + label + ' ' + (aliases[path] || '')).toLowerCase().includes(word)),
    ),
  );
  function go() {
    search('');
    if (window.matchMedia('(max-width:700px)').matches) setExpanded(false);
  }
  function link([label, path]: Item) {
    const primary = !!icons[label] && path !== '/admin/academics';
    return (
      <Link
        key={path}
        to={path}
        title={label}
        aria-label={label}
        aria-current={active === path ? 'page' : undefined}
        onClick={go}
      >
        {primary && <Icon name={label} />}
        <span>{label === 'Academics' ? 'Academic setup' : label}</span>
      </Link>
    );
  }
  return (
    <nav aria-label="Portal navigation" className="school-menu">
      {expanded && (
        <div className="sm-find">
          <Icon name="Search" />
          <input
            aria-label="Search menu"
            type="search"
            placeholder="Find a page"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                search('');
              }
              if (e.key === 'Enter' && term && matches.length === 1)
                e.currentTarget.closest('nav')?.querySelector('a')?.click();
            }}
          />
        </div>
      )}
      {term ? (
        <div className="sm-results">
          {matches.map(link)}
          {!matches.length && (
            <p role="status">
              No matching pages. <button onClick={() => search('')}>Clear search</button>
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="sm-main">{daily[1].map(link)}</div>
          {sections.map(([name, items], i) => {
            if (!items.length) return null;
            const shown = expanded && open === name;
            return (
              <div key={name}>
                <button
                  className="sm-group"
                  aria-label={name}
                  title={name}
                  aria-expanded={shown}
                  aria-controls={'sm-' + i}
                  data-current={name === current}
                  onClick={() => {
                    setOpen(shown ? undefined : name);
                    setExpanded(true);
                    search('');
                  }}
                >
                  <Icon name={name} />
                  <span>{name}</span>
                  <Icon name="Arrow" />
                </button>
                <div id={'sm-' + i} hidden={!shown} className="sm-children">
                  {items.map(link)}
                </div>
              </div>
            );
          })}
        </>
      )}
    </nav>
  );
}
