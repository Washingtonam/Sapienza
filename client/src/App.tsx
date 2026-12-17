import { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { adminSearch, changePassword, currentSchoolSettings, currentUser, login, publicContent, publicMedia, type AdminSearchResults, type SchoolLogo, type SchoolSettings, type SessionUser } from './api';
import { AdminInteractiveOverview } from './AdminInteractiveOverview';
import { ContentManagement } from './ContentManagement';
import { AcademicSetupPage } from './AcademicSetupPage';
import { StudentResultsPage } from './StudentResultsPage';
import { UserRoleManagement } from './UserRoleManagement';
import { UserAccountDetails } from './UserAccountDetails';
import { ResultGatingSettings } from './ResultGatingSettings';
import { StudentEnrollmentPage } from './StudentEnrollmentPage';
import { SpreadsheetCenter } from './SpreadsheetCenter';
import { StudentDirectoryWorkspace } from './StudentDirectoryWorkspace';
import { BursarFinancePage } from './BursarFinancePage';
import { TeacherInvoiceWorkspace } from './TeacherInvoiceWorkspace';
import { StudentFeesPage } from './StudentFeesPage';
import { RegistrarRecordsPage, RegistrarStaffPage } from './RegistrarWorkspaces';
import { ExploreDirectory, ExplorePage } from './ExploreSapienza';
import { AlumniPage } from './AlumniPage';
import { CbtWorkspace } from './CbtWorkspace';
import { AssignmentsWorkspace, AttendanceCommandWorkspace, AttendanceWorkspace, GradesWorkspace, ReportsWorkspace } from './RecordsWorkspaces';
import { SupportDesk } from './SupportDesk';
import { FacilitiesWorkspace } from './FacilitiesWorkspace';
import { MyStaffClockWorkspace, StaffAttendanceWorkspace, StaffClockSettingsWorkspace } from './StaffAttendanceWorkspace';
import { StudentWelfareWorkspace } from './StudentWelfareWorkspace';
import { AuditLogWorkspace } from './AuditLogWorkspace';
import { AdmissionsInquiryWorkspace, PublicAdmissionsPage } from './AdmissionsPage';
import { GuardianContactsWorkspace } from './GuardianContactsWorkspace';
import { AbsenceNotificationSettings } from './AbsenceNotificationSettings';
import { RegistersWorkspace } from './RegistersWorkspace';
import { SchoolBankAccountSettings } from './SchoolBankAccountSettings';
import { StaffContactsWorkspace } from './StaffContactsWorkspace';
import { ContactProfileWorkspace } from './ContactProfileWorkspace';
import { HelpAssistant } from './HelpAssistant';
import { ClassProfileWorkspace } from './ClassProfileWorkspace';
import { getFinancePermissions } from './finance-permissions';
import { activeRoles, permissionNames, roleNames } from './workspace-permissions';
import './academic.css';
import './dashboard-attendance.css';

type Notice = { title: string; body: string; category: string };
const SchoolSettingsContext = createContext<SchoolSettings>({
  themePreset: 'sacred-ivory-emerald',
  schoolName: 'School Name',
  tagline: 'Tagline',
  palette: { primary: '#14532D', secondary: '#FFFFFF', accent: '#92400E', background: '#F8F9F7', text: '#0F172A', muted: '#475569' }
});
const OfficeModeContext = createContext<{ mode: string; setMode: (mode: string) => void }>({ mode: '', setMode: () => undefined });

function homeFor(user: SessionUser) {
  const roles = roleNames(user);
  if (roles.includes('student')) return '/student';
  if (roles.includes('parent')) return '/family/welfare';
  if (roles.includes('bursar')) return '/bursar';
  if (roles.includes('registrar')) return '/registrar';
  if (roles.includes('super_admin') || roles.includes('admin')) return '/admin';
  if (roles.some((role) => ['teacher', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role))) return '/staff';
  return '/student';
}

function PublicLayout({ user, settings, schoolLogo, onLogout }: { user: SessionUser | null; settings: SchoolSettings; schoolLogo: SchoolLogo | null; onLogout: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);
  return <main className="page-shell"><nav className="site-nav"><Link className="brand" to="/" onClick={closeMenu}>{schoolLogo && <img className="school-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} />}<span className="site-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span></Link><button className="nav-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="public-navigation" onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button><div className="site-menu" id="public-navigation" hidden={!menuOpen}><Link to="/" onClick={closeMenu}>Home</Link><Link to="/explore" onClick={closeMenu}>Explore</Link><Link to="/alumni" onClick={closeMenu}>Alumni</Link><Link to="/#portals" onClick={closeMenu}>Portals</Link><Link to="/admissions" onClick={closeMenu}>Admissions</Link><div className="nav-actions">{user ? <><Link to={homeFor(user)} onClick={closeMenu}>Open portal</Link><button onClick={() => { closeMenu(); onLogout(); }}>Sign out</button></> : <Link to="/login" onClick={closeMenu}>Sign in</Link>}</div></div></nav><Outlet /></main>;
}

function Landing({ user, settings }: { user: SessionUser | null; settings: SchoolSettings }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [heroImage, setHeroImage] = useState<string>();
  useEffect(() => { publicContent().then(([noticeData, mediaData]) => { setNotices(noticeData.notices); setHeroImage(mediaData.media.find((asset) => asset.key === 'homepage.hero')?.url); }).catch(() => undefined); }, []);
  const roles = roleNames(user);
  const destinations = [
    ['Student Portal', roles.includes('student') ? '/student' : '/login'],
    ['Staff Portal', roles.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role)) ? homeFor(user!) : '/login'],
    ['Admin Portal', roles.some((role) => ['admin', 'super_admin'].includes(role)) ? '/admin' : '/login']
  ];
  return <><section className="hero" style={heroImage ? { backgroundImage: `linear-gradient(90deg, rgba(244,241,233,.96), rgba(244,241,233,.2)), url(${heroImage})` } : undefined}><p className="eyebrow">{settings.schoolName}</p><h1>Learn with purpose.<br /><em>Live with faith.</em></h1><p className="intro">{settings.tagline}</p><div className="actions"><Link className="primary" to="/explore">Explore our school</Link><Link className="text-button" to="/admissions">Admissions <span>↗</span></Link></div></section><section id="portals" className="portal-strip portals"><div><small>PORTALS</small><h2>Choose the space that fits your role.</h2></div><div className="portal-links">{destinations.map(([label, path]) => <Link key={label} to={path}>{label} <span>→</span></Link>)}</div></section><section id="notices" className="portal-strip"><div><small>NOTICE BOARD</small><h2>What is happening at your school.</h2></div><div className="notice-list">{notices.length ? notices.slice(0, 3).map((notice) => <article key={notice.title}><small>{notice.category}</small><h3>{notice.title}</h3><p>{notice.body}</p></article>) : <p className="muted">New school announcements will appear here.</p>}</div></section></>;
}

function AuthPage({ onAuthenticated }: { onAuthenticated: (user: SessionUser) => void }) {
  const navigate = useNavigate(); const [identifier, setIdentifier] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); setLoading(true); setError(''); try { const result = await login(identifier, password); localStorage.setItem('sapienza.token', result.token); const session = await currentUser(); onAuthenticated(session.user); navigate(homeFor(session.user)); } catch (authError) { setError(authError instanceof Error ? authError.message : 'Unable to continue'); } finally { setLoading(false); } }
  return <div className="auth-page"><form className="login-panel" onSubmit={submit}><small>SCHOOL PORTAL</small><h2>Sign in to continue.</h2><label>Email or student login code<input type="text" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>{error && <p className="form-error">{error}</p>}<button className="primary" disabled={loading}>{loading ? 'Please wait...' : 'Sign in'}</button></form></div>;
}

function PasswordChangeWorkspace({ onChanged }: { onChanged: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmation) { setError('The new passwords do not match.'); return; }
    setSaving(true);
    try {
      const result = await changePassword(currentPassword, newPassword);
      localStorage.setItem('sapienza.token', result.token);
      onChanged();
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : 'Unable to change password');
    } finally {
      setSaving(false);
    }
  }

  return <main className="auth-page"><form className="login-panel" onSubmit={submit}><small>ACCOUNT SECURITY</small><h2>Set a new password</h2><p>Your temporary password must be changed before you can use the portal.</p><label>Temporary or current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label><label>New password<input type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label><label>Confirm new password<input type="password" minLength={8} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary" disabled={saving}>{saving ? 'Saving...' : 'Change password'}</button></form></main>;
}

function ProtectedRoute({ user, roles, schoolLogo, authReady }: { user: SessionUser | null; roles?: string[]; schoolLogo: SchoolLogo | null; authReady: boolean }) { if (!authReady) return <p className="auth-restoring" role="status">Restoring your session...</p>; if (!user) return <Navigate to="/login" replace />; if (roles && !roles.some((role) => roleNames(user).includes(role))) return <Navigate to={homeFor(user)} replace />; return <AuthenticatedLayout user={user} schoolLogo={schoolLogo} />; }
function PermissionRoute({ user, permission, schoolLogo, authReady }: { user: SessionUser | null; permission: string | string[]; schoolLogo: SchoolLogo | null; authReady: boolean }) { if (!authReady) return <p className="auth-restoring" role="status">Restoring your session...</p>; if (!user) return <Navigate to="/login" replace />; const required = Array.isArray(permission) ? permission : [permission]; if (!required.some((item) => permissionNames(user).includes(item))) return <Navigate to={homeFor(user)} replace />; return <AuthenticatedLayout user={user} schoolLogo={schoolLogo} />; }
function PermissionGate({ user, permission }: { user: SessionUser | null; permission: string | string[] }) { if (!user) return <Navigate to="/login" replace />; const required = Array.isArray(permission) ? permission : [permission]; if (!required.some((item) => permissionNames(user).includes(item))) return <Navigate to={homeFor(user)} replace />; return <Outlet />; }
function AuthenticatedLayout({ user, schoolLogo }: { user: SessionUser; schoolLogo: SchoolLogo | null }) {
  const settings = useContext(SchoolSettingsContext);
  const officeModeState = useContext(OfficeModeContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(() => window.matchMedia('(min-width: 701px)').matches);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ key: string; kind: string; title: string; subtitle: string; href: string }>>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const roles = roleNames(user);
  const permissions = permissionNames(user);
  const canReadUsers = permissions.includes('users:read');
  const admin = roles.includes('admin') || roles.includes('super_admin');
  const bursar = roles.includes('bursar');
  const registrar = roles.includes('registrar');
  const staff = roles.some((role) => ['teacher', 'secretary', 'head_teacher', 'school_nurse', 'bursar', 'registrar', 'admin', 'super_admin', 'pta_executive'].includes(role));
  const canManageSchoolContent = permissions.includes('content:manage') || permissions.includes('media:manage');
  const canManageAcademics = permissions.includes('academics:manage');
  const canReadAcademics = permissions.includes('academics:read');
  const canEnrollStudents = permissions.includes('academics:enroll');
  const links = admin
    ? [['Dashboard', '/admin'], ...(canReadAcademics ? [['Student profiles', '/admin/student-profiles']] : []), ...(canEnrollStudents ? [['Student enrollment', '/admin/students']] : []), ...(canUseSpreadsheetCenter(permissions) ? [['Spreadsheet Center', '/admin/imports']] : []), ...(permissions.includes('users:read') ? [['Registers', '/admin/registers'], ['Staff contacts', '/admin/staff-contacts'], ['Users & roles', '/admin/users']] : []), ...(permissions.includes('audit:read') ? [['Audit trail', '/admin/audit-logs']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/admin/report-cards']] : []), ...(permissions.includes('records:read') ? [['Attendance pulse', '/admin/attendance']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/admin/attendance-notifications']] : []), ...(permissions.includes('welfare:health:read') || permissions.includes('welfare:health:manage') ? [['Health & sickbay', '/admin/welfare/health']] : []), ...(permissions.includes('welfare:conduct:read') || permissions.includes('welfare:conduct:manage') ? [['Conduct & commendations', '/admin/welfare/conduct']] : []), ...(permissions.includes('staff:clock:manage') ? [['Staff clock settings', '/admin/staff-clock-settings']] : []), ...(canManageAcademics ? [['Academics', '/admin/academics']] : []), ...(permissions.includes('finance:read') || permissions.includes('finance:manage') ? [['Finance', '/admin/finance']] : []), ...(roles.includes('super_admin') ? [['School bank details', '/admin/finance/bank-account']] : []), ...(permissions.includes('finance:gating:manage') ? [['Result clearance', '/admin/finance/gating']] : []), ...(permissions.includes('reports:read') ? [['Reports', '/admin/reports']] : [])]
    : bursar ? [['Dashboard', '/bursar'], ...(permissions.includes('finance:read') || permissions.includes('finance:manage') ? [['Fee structures', '/bursar/fees'], ['Invoices', '/bursar/invoices'], ['Payments', '/bursar/payments']] : [])]
      : registrar ? [['Dashboard', '/registrar'], ['Students', '/registrar/students'], ['Staff', '/registrar/staff'], ['Classes', '/registrar/classes'], ['Academic records', '/registrar/records']]
        : staff ? [['Dashboard', '/staff'], ...(permissions.includes('records:read') ? [['Attendance', '/staff/attendance'], ['Attendance pulse', '/staff/attendance-command'], ['Assignments', '/staff/assignments'], ['Grades', '/staff/grades']] : []), ...(permissions.includes('finance:invoice:submit') ? [['Student invoices', '/staff/finance/invoices']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/staff/attendance-notifications']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/staff/report-cards']] : []), ...(permissions.includes('cbt:read') ? [['CBT', '/staff/cbt']] : [])]
        : roles.includes('parent') ? [['Family dashboard', '/family/welfare'], ['Fees', '/family/fees']]
          : [['Dashboard', '/student'], ['Academic records', '/student/records'], ['Assignments', '/student/assignments'], ['CBT', '/student/cbt'], ['Fees', '/student/fees']];
  const registerLink = canEnrollStudents && !registrar && !admin ? [['Student register', '/staff/students']] : [];
  const admissionsLink = permissions.includes('admissions:manage') ? [['Admissions inquiries', admin ? '/admin/admissions' : '/staff/admissions']] : [];
  const guardianLink = permissions.includes('guardians:manage') ? [['Guardian contacts', admin ? '/admin/guardians' : '/staff/guardians']] : [];
  const navigationLinks = [...links, ...registerLink, ...admissionsLink, ...guardianLink, ...(roles.includes('parent') || roles.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role)) ? [['Contact details', '/account/contact']] : []), ['Support desk', '/support'], ...(roles.includes('student') ? [['Student welfare', '/student/welfare']] : []), ...(permissions.includes('inventory:read') || permissions.includes('inventory:manage') ? [['Inventory', '/operations/inventory']] : []), ...(permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage') ? [['Maintenance', '/operations/maintenance']] : []), ...(permissions.includes('staff:clock') ? [['My time clock', '/operations/time-clock']] : []), ...(permissions.includes('staff:attendance:read') ? [['Staff clock-in log', '/operations/staff-attendance']] : []), ...(canManageAcademics && !admin && !registrar ? [['Academic setup', '/academic-setup']] : []), ...(canManageSchoolContent ? [['Content & media', '/content-management']] : [])];
  if (user.mustChangePassword && !passwordChanged) return <PasswordChangeWorkspace onChanged={() => setPasswordChanged(true)} />;
  const changeMode = (mode: string) => {
    officeModeState.setMode(mode);
    navigate(homeFor({ ...user, officeMode: mode || undefined }));
  };
  useEffect(() => {
    if (window.matchMedia('(max-width: 700px)').matches) setMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen || !window.matchMedia('(max-width: 700px)').matches) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);
  useEffect(() => {
    const query = searchQuery.trim();
    if (!admin || query.length < 2 || (!canReadAcademics && !canReadUsers)) {
      setSearchResults([]);
      setSearchError('');
      setSearchLoading(false);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError('');
      setSearchResults([]);
      adminSearch(query).then((data: AdminSearchResults) => {
        if (!active) return;
        const results = [
          ...data.classes.map((schoolClass) => ({
            key: `class-${schoolClass._id}`, kind: 'Class', title: schoolClass.name,
            subtitle: schoolClass.level, href: `/admin/classes/${encodeURIComponent(schoolClass._id)}`
          })),
          ...data.students.map((student) => ({
            key: `student-${student._id}`, kind: 'Student', title: `${student.userId.firstName} ${student.userId.lastName}`,
            subtitle: `${student.admissionNumber}${student.classId ? ` · ${student.classId.name}` : ''}`,
            href: `/admin/student-profiles?studentId=${encodeURIComponent(student._id)}`
          })),
          ...data.staff.map((member) => ({
            key: `staff-${member._id}`, kind: 'Staff', title: `${member.userId.firstName} ${member.userId.lastName}`,
            subtitle: `${member.jobTitle} · ${member.employeeNumber}`,
            href: `/admin/users/${encodeURIComponent(member.userId._id)}`
          }))
        ];
        const normalizedQuery = query.toLowerCase();
        results.sort((first, second) => {
          const firstRank = first.title.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
          const secondRank = second.title.toLowerCase().startsWith(normalizedQuery) ? 0 : 1;
          return firstRank - secondRank || first.title.localeCompare(second.title);
        });
        setSearchResults(results.slice(0, 12));
      }).catch((searchFailure) => {
        if (active) setSearchError(searchFailure instanceof Error ? searchFailure.message : 'Unable to search school records');
      }).finally(() => {
        if (active) setSearchLoading(false);
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [admin, canReadAcademics, canReadUsers, searchQuery]);
  const officeLabels: Record<string, string> = {
    super_admin: 'Super Admin',
    admin: 'Admin',
    bursar: 'Bursar',
    registrar: 'Registrar',
    teacher: 'Teacher',
    secretary: 'Secretary',
    head_teacher: 'Head Teacher',
    school_nurse: 'School Nurse',
    pta_executive: 'Parent Executive'
  };
  const officeLabel = (name: string) => officeLabels[name] ?? name.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const adminNavIcons: Record<string, string> = {
    '/admin': '▦',
    '/admin/student-profiles': '♙',
    '/admin/students': '＋',
    '/admin/imports': '▤',
    '/admin/registers': '☷',
    '/admin/staff-contacts': '♧',
    '/admin/users': '♙',
    '/admin/audit-logs': '◷',
    '/admin/report-cards': '▧',
    '/admin/attendance': '◉',
    '/admin/attendance-notifications': '!',
    '/admin/welfare/health': '✚',
    '/admin/welfare/conduct': '★',
    '/admin/staff-clock-settings': '◷',
    '/admin/academics': '▦',
    '/admin/finance': '$',
    '/admin/finance/bank-account': '⌂',
    '/admin/finance/gating': '✓',
    '/admin/reports': '▥',
    '/admin/guardians': '♧',
    '/admin/admissions': '✉',
    '/operations/staff-attendance': '◷',
    '/operations/inventory': '▦',
    '/operations/maintenance': '⚒',
    '/operations/time-clock': '◷',
    '/support': '?',
    '/content-management': '▣'
  };
  const navGroups: Array<[string, string[]]> = [
    ['OVERVIEW', ['/admin']],
    ['PEOPLE & ACCESS', ['/admin/student-profiles', '/admin/students', '/admin/imports', '/admin/registers', '/admin/staff-contacts', '/admin/users', '/admin/audit-logs', '/admin/guardians', '/admin/admissions']],
    ['ACADEMICS & ATTENDANCE', ['/admin/academics', '/admin/report-cards', '/admin/attendance', '/admin/attendance-notifications']],
    ['FINANCE & FEES', ['/admin/finance', '/admin/finance/bank-account', '/admin/finance/gating']],
    ['STUDENT WELFARE', ['/admin/welfare/health', '/admin/welfare/conduct']],
    ['OPERATIONS & REPORTING', ['/admin/staff-clock-settings', '/operations/staff-attendance', '/operations/inventory', '/operations/maintenance', '/operations/time-clock', '/support', '/admin/reports', '/content-management']]
  ];
  const canAccessAdminPath = (path: string) => {
    if (path === '/support') return permissions.includes('support:manage') || permissions.includes('support:assigned');
    if (path === '/operations/inventory') return permissions.includes('inventory:read') || permissions.includes('inventory:manage');
    if (path === '/operations/maintenance') return permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage');
    if (path === '/operations/time-clock') return permissions.includes('staff:clock');
    if (path === '/operations/staff-attendance') return permissions.includes('staff:attendance:read');
    if (path === '/admin/admissions') return permissions.includes('admissions:manage');
    if (path === '/admin/guardians') return permissions.includes('guardians:manage');
    if (path === '/admin/imports') return canUseSpreadsheetCenter(permissions);
    if (path === '/content-management') return canManageSchoolContent;
    return true;
  };
  const adminNavGroups: Array<[string, Array<[string, string]>]> = navGroups.map(([title, paths]) => [
    title,
    paths.flatMap((path) => {
      const link = navigationLinks.find(([, candidate]) => candidate === path);
      return link && canAccessAdminPath(path) ? [[link[0], link[1]] as [string, string]] : [];
    })
  ]);
  const officeModePriority = ['super_admin', 'admin', 'bursar', 'teacher', 'registrar'];
  const availableOfficeModes = [...(user.officeModes ?? [])].sort((first, second) => {
    const firstPriority = officeModePriority.indexOf(first);
    const secondPriority = officeModePriority.indexOf(second);
    return (firstPriority < 0 ? officeModePriority.length : firstPriority) - (secondPriority < 0 ? officeModePriority.length : secondPriority) || first.localeCompare(second);
  });
  const pageTitle = navigationLinks.find(([, path]) => path === location.pathname)?.[0]
    ?? (location.pathname.startsWith('/admin/users/') ? 'Account details'
      : location.pathname.startsWith('/admin/classes/') ? 'Class profile'
        : location.pathname.startsWith('/admin/finance/') ? 'Finance'
          : location.pathname.startsWith('/admin/student-profiles') ? 'Student profiles' : 'Dashboard');
  return <main className={`portal-shell${menuOpen ? '' : ' nav-collapsed'}`}>
    <aside id="portal-navigation">
      <div className="sidebar-top">
        <Link className="brand" to="/">
          {schoolLogo ? <img className="portal-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} /> : <span className="portal-brand-mark" aria-hidden="true">{settings.schoolName.slice(0, 1).toUpperCase()}</span>}
          <span className="portal-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span>
        </Link>
        <button className="sidebar-toggle" type="button" aria-label={menuOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={menuOpen} aria-controls="portal-navigation" title={menuOpen ? 'Close sidebar' : 'Open sidebar'} onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button>
      </div>
      <small className="portal-role">{admin ? 'ADMINISTRATION' : bursar ? 'FINANCE OFFICE' : registrar ? 'REGISTRAR OFFICE' : roles.includes('secretary') ? 'SECRETARY OFFICE' : roles.includes('head_teacher') ? 'HEAD TEACHER' : roles.includes('school_nurse') ? 'SCHOOL NURSE' : roles.includes('pta_executive') ? 'PTA EXECUTIVE' : staff ? 'TEACHER PORTAL' : 'STUDENT PORTAL'}</small>
            {admin ? <nav className="side-links admin-nav-groups" aria-label="Portal navigation">{adminNavGroups.map(([title, items]) => items.length > 0 && <div className="side-nav-group" key={title}><small className="nav-group-title">{title}</small>{items.map(([label, path]) => <Link aria-label={label} aria-current={location.pathname === path ? 'page' : undefined} title={label} className={location.pathname === path ? 'active' : ''} key={path} to={path}><span className="nav-icon" aria-hidden="true">{adminNavIcons[path] ?? '•'}</span><span className="nav-label">{label}</span><span className="nav-short" aria-hidden="true">{label.split(/[\s&]+/).filter(Boolean).map((part) => part[0]).join('').toUpperCase()}</span></Link>)}</div>)}</nav>
        : <nav className="side-links" aria-label="Portal navigation">{navigationLinks.map(([label, path]) => <Link aria-label={label} aria-current={location.pathname === path ? 'page' : undefined} title={label} className={location.pathname === path ? 'active' : ''} key={path} to={path}><span className="nav-label">{label}</span><span className="nav-short" aria-hidden="true">{label.split(/[\s&]+/).filter(Boolean).map((part) => part[0]).join('').toUpperCase()}</span></Link>)}</nav>}
      <button className="signout" aria-label="Sign out" title="Sign out" onClick={() => { localStorage.removeItem('sapienza.token'); officeModeState.setMode(''); navigate('/'); }}>Sign out</button>
    </aside>
    {menuOpen && window.matchMedia('(max-width: 700px)').matches && <button className="portal-nav-backdrop" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <section className="portal-content">
      <header className="portal-page-header">
        <div className="portal-header-top">
          {!menuOpen && <button className="menu-toggle" type="button" aria-label="Open sidebar" aria-expanded={false} aria-controls="portal-navigation" onClick={() => setMenuOpen(true)}><span aria-hidden="true">☰</span></button>}
          {admin ? <div className="portal-breadcrumb"><span>{settings.schoolName}</span><strong>ADMINISTRATOR</strong><b>/</b><strong>{pageTitle.toUpperCase()}</strong></div>
            : <small>{user.firstName} {user.lastName}</small>}
          <div className="portal-header-actions">
            {availableOfficeModes.length > 0 && <label className="portal-view-switch"><span className="portal-view-icon" aria-hidden="true">▦</span><span className="portal-view-copy"><small>WORKSPACE</small><strong>{user.officeMode ? `Previewing ${officeLabel(user.officeMode)}` : roles.includes('super_admin') ? 'Super Admin access' : 'My access'}</strong></span><select aria-label="Switch workspace view" value={user.officeMode ?? ''} onChange={(event) => changeMode(event.target.value)}><option value="">{roles.includes('super_admin') ? 'My access · Super Admin' : 'My access'}</option>{availableOfficeModes.map((mode) => <option key={mode} value={mode}>{officeLabel(mode)} dashboard</option>)}</select><span className="portal-view-chevron" aria-hidden="true">⌄</span></label>}
            {user.officeMode && <span className="office-preview-status" role="status">Read-only preview</span>}
            {admin && <>{(canReadAcademics || canReadUsers) && <div className="portal-search-wrap" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSearchOpen(false); }}>
              <label className="portal-search"><span aria-hidden="true">⌕</span><input aria-label="Search students, staff, and classes" aria-controls="admin-search-results" aria-expanded={searchOpen} aria-autocomplete="list" role="combobox" value={searchQuery} placeholder="Search school..." onFocus={() => setSearchOpen(true)} onChange={(event) => { setSearchQuery(event.target.value); setSearchOpen(true); }} onKeyDown={(event) => {
                if (event.key === 'Escape') setSearchOpen(false);
                if (event.key === 'Enter' && searchResults[0]) { navigate(searchResults[0].href); setSearchOpen(false); setSearchQuery(''); }
              }} /></label>
              {searchOpen && searchQuery.trim().length >= 2 && <div className="admin-search-results" id="admin-search-results" role="listbox" aria-label="School record search results" aria-busy={searchLoading}>
                {searchLoading ? <p role="status">Searching school records...</p>
                  : searchError ? <p className="admin-search-error" role="alert">{searchError}</p>
                    : searchResults.length ? searchResults.map((result) => <Link key={result.key} role="option" aria-selected={false} to={result.href} onClick={() => { setSearchOpen(false); setSearchQuery(''); }}><small>{result.kind}</small><strong>{result.title}</strong><span>{result.subtitle}</span></Link>)
                      : <p>{searchQuery.trim().length < 2 ? 'Enter at least two characters.' : 'No matching records found.'}</p>}
              </div>}
            </div>}
            </>}
            <span className="header-avatar" title={`${user.firstName} ${user.lastName}`}>{user.firstName[0]}{user.lastName[0]}</span>
          </div>
        </div>
      </header>
      <fieldset className="portal-workspace-controls" disabled={Boolean(user.officeMode)}>
        {user.officeMode && <legend>Read-only office preview</legend>}
        <Outlet />
      </fieldset>
    </section>
    <HelpAssistant />
  </main>;
}

type DashboardModule = [string, string, string, string];

function adminModuleAvailable(path: string, permissions: string[]) {
  const has = (permission: string) => permissions.includes(permission);
  if (path === '/admin/imports') return canUseSpreadsheetCenter(permissions);
  if (path === '/admin/student-profiles') return has('academics:read');
  if (path === '/admin/students') return has('academics:enroll');
  if (path === '/admin/academics') return has('academics:manage');
  if (path === '/admin/users') return has('users:read');
  if (path === '/admin/staff-contacts') return has('users:read');
  if (path === '/admin/audit-logs') return has('audit:read');
  if (path === '/admin/attendance-notifications') return has('attendance:notifications:manage');
  if (path === '/admin/admissions') return has('admissions:manage');
  if (path === '/admin/guardians') return has('guardians:manage');
  if (path === '/admin/attendance') return has('records:read');
  if (path === '/operations/staff-attendance') return has('staff:attendance:read');
  if (path === '/admin/staff-clock-settings') return has('staff:clock:manage');
  if (path === '/admin/welfare/health') return has('welfare:health:read') || has('welfare:health:manage');
  if (path === '/admin/welfare/conduct') return has('welfare:conduct:read') || has('welfare:conduct:manage');
  if (path === '/support') return has('support:manage') || has('support:assigned');
  if (path === '/operations/inventory') return has('inventory:read') || has('inventory:manage');
  if (path === '/operations/maintenance') return has('maintenance:submit') || has('maintenance:manage');
  if (path === '/admin/report-cards') return has('records:publish');
  if (path === '/admin/finance/gating') return has('finance:gating:manage');
  if (path === '/admin/finance') return has('finance:read') || has('finance:manage');
  if (path === '/admin/reports') return has('reports:read');
  return false;
}

function canUseSpreadsheetCenter(permissions: string[]) {
  return permissions.includes('academics:enroll')
    || permissions.includes('guardians:manage')
    || (permissions.includes('users:manage') && permissions.includes('users:read'));
}

function SpreadsheetCenterRoute({ user }: { user: SessionUser | null }) {
  if (!user) return <Navigate to="/login" replace />;
  const permissions = permissionNames(user);
  if (!canUseSpreadsheetCenter(permissions)) return <Navigate to={homeFor(user)} replace />;
  return <SpreadsheetCenter permissions={permissions} />;
}

function DashboardPage({ kind, permissions = [] }: { kind: 'student' | 'staff' | 'admin' | 'bursar' | 'registrar'; permissions?: string[] }) {
  const copy = {
    student: ['Your school day, in one place.', 'Review your records, assignments, tests, and fees.'],
    staff: ['Keep the school moving forward.', 'Open the workspaces assigned to your role.'],
    bursar: ['Finance office workspace.', 'Manage school fees, invoices, and payment records.'],
    registrar: ['School records workspace.', 'Maintain student, staff, class, and academic records.'],
    admin: ['The school at a glance.', 'Manage people, operations, finance, content, and reports.']
  }[kind];
  const moduleSets: Record<typeof kind, DashboardModule[]> = {
    student: [['Academic records', '/student/records', 'REVIEW', 'See your grades and attendance.'], ['Student welfare', '/student/welfare', 'WELLBEING', 'Review your health updates and welfare records.'], ['Assignments', '/student/assignments', 'LEARNING', 'View work and submission status.'], ['CBT', '/student/cbt', 'ASSESSMENTS', 'Open tests and assessment history.'], ['Fees', '/student/fees', 'ACCOUNT', 'Review school fees and payments.'], ['Support desk', '/support', 'SCHOOL COMMUNITY', 'Send suggestions or raise a concern.']],
    staff: [['Attendance', '/staff/attendance', 'CLASSROOM', 'Open class registers and attendance.'], ['Assignments', '/staff/assignments', 'LEARNING', 'Manage learning tasks and submissions.'], ['Grades', '/staff/grades', 'RECORDS', 'Enter and review student grades.'], ['CBT', '/staff/cbt', 'ASSESSMENTS', 'Manage computer-based tests.']],
    bursar: [['Fee structures', '/bursar/fees', 'FINANCE', 'Configure approved school fees.'], ['Invoices', '/bursar/invoices', 'ACCOUNTS', 'Create and review student invoices.'], ['Payments', '/bursar/payments', 'RECONCILIATION', 'Review receipts and payment status.'], ['Inventory', '/operations/inventory', 'ASSETS', 'Track school assets and supplies.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Submit and follow repair requests.']],
    registrar: [['Students', '/registrar/students', 'ENROLMENT', 'Maintain student records.'], ['Staff', '/registrar/staff', 'PEOPLE', 'Maintain staff profiles.'], ['Classes', '/registrar/classes', 'ACADEMICS', 'Review classes and assignments.'], ['Academic records', '/registrar/records', 'RECORDS', 'Manage school academic records.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Submit and follow repair requests.']],
    admin: [['Spreadsheet Center', '/admin/imports', 'PEOPLE', 'Download templates and open student, staff, parent, and guardian import workflows.'], ['Student profiles', '/admin/student-profiles', 'PEOPLE', 'Browse classes, student progress, fees, and school contacts.'], ['Student enrollment', '/admin/students', 'PEOPLE', 'Enroll students into the school roster.'], ['Users & roles', '/admin/users', 'PEOPLE', 'Manage accounts and access.'], ['Admissions inquiries', '/admin/admissions', 'PEOPLE', 'Review prospective families and follow-up.'], ['Guardian contacts', '/admin/guardians', 'PEOPLE', 'Review and update student guardian contacts.'], ['Attendance pulse', '/admin/attendance', 'OPERATIONS', 'Review daily class attendance and absence alerts.'], ['Absence notifications', '/admin/attendance-notifications', 'ATTENDANCE FOLLOW-UP', 'Configure notification channels and review delivery outcomes.'], ['Staff clock-in log', '/operations/staff-attendance', 'STAFF OPERATIONS', 'Monitor active shifts and recent arrivals.'], ['Staff clock settings', '/admin/staff-clock-settings', 'STAFF OPERATIONS', 'Enable staff clock-in and configure automatic clock-out.'], ['Health log', '/admin/welfare/health', 'STUDENT WELFARE', 'Review protected clinic records.'], ['Conduct & commendations', '/admin/welfare/conduct', 'STUDENT WELFARE', 'Review behavior and recognition records.'], ['Support desk', '/support', 'OPERATIONS', 'Review, assign, and resolve community submissions.'], ['Inventory', '/operations/inventory', 'ASSETS', 'Track school property, stock, and usage.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Approve repairs and record costs.'], ['Academics', '/admin/academics', 'LEARNING', 'Open classes, subjects, and school years.'], ['Finance', '/admin/finance', 'OPERATIONS', 'Review fees and payment records.'], ['Reports', '/admin/reports', 'INSIGHTS', 'Open school reporting tools.']]
  };
  const modules = kind === 'admin'
    ? moduleSets.admin.filter(([, path]) => adminModuleAvailable(path, permissions))
    : kind === 'bursar'
    ? moduleSets.bursar.filter(([, path]) => path.startsWith('/bursar/')
      ? permissions.includes('finance:read') || permissions.includes('finance:manage')
      : path === '/operations/inventory'
        ? permissions.includes('inventory:read') || permissions.includes('inventory:manage')
        : permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage'))
    : kind === 'staff'
    ? [
      ...moduleSets.staff.filter(([, path]) => path === '/staff/attendance' || path === '/staff/assignments' || path === '/staff/grades' ? permissions.includes('records:read') : permissions.includes('cbt:read')),
      ...(permissions.includes('support:manage') || permissions.includes('support:assigned') ? [['Support desk', '/support', 'SCHOOL COMMUNITY', 'Review assigned concerns and follow-up actions.'] as DashboardModule] : []),
      ...(permissions.includes('inventory:read') || permissions.includes('inventory:manage') ? [['Inventory', '/operations/inventory', 'ASSETS', 'View equipment and stock records.'] as DashboardModule] : []),
      ...(permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage') ? [['Maintenance', '/operations/maintenance', 'FACILITIES', permissions.includes('maintenance:manage') ? 'Manage requests and approvals.' : 'Report repairs and review request status.'] as DashboardModule] : []),
      ...(permissions.includes('staff:clock') ? [['My time clock', '/operations/time-clock', 'STAFF OPERATIONS', 'Clock in and review your recent shifts.'] as DashboardModule] : []),
      ...(permissions.includes('staff:attendance:read') ? [['Staff clock-in log', '/operations/staff-attendance', 'STAFF OPERATIONS', 'View active shifts and recent staff arrivals.'] as DashboardModule] : []),
      ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/staff/attendance-notifications', 'ATTENDANCE FOLLOW-UP', 'Configure notification channels and review delivery outcomes.'] as DashboardModule] : []),
      ...(permissions.includes('welfare:health:read') || permissions.includes('welfare:health:manage') ? [['Health log', '/staff/welfare/health', 'STUDENT WELFARE', 'Review authorized student clinic records.'] as DashboardModule] : []),
      ...(permissions.includes('welfare:conduct:read') || permissions.includes('welfare:conduct:manage') ? [['Conduct & commendations', '/staff/welfare/conduct', 'STUDENT WELFARE', 'Review records in your authorized class scope.'] as DashboardModule] : []),
      ...(permissions.includes('academics:enroll') ? [['Student register', '/staff/students', 'ENROLMENT', 'Register students in your authorized classes.'] as DashboardModule] : []),
      ...(permissions.includes('records:publish') ? [['Report cards', '/staff/report-cards', 'ACADEMIC RECORDS', 'Review and publish student report cards.'] as DashboardModule] : [])
    ]
    : moduleSets[kind];
  return <div className={`dashboard-grid${kind === 'admin' ? ' admin-dashboard-grid' : ''}`}><article className="dashboard-lead"><small>OVERVIEW</small><h2>{copy[0]}</h2><p>{copy[1]}</p></article>{kind !== 'student' && permissions.includes('staff:clock') && <div className="dashboard-wide"><MyStaffClockWorkspace compact /></div>}{kind === 'admin' && <div className="dashboard-wide"><AdminInteractiveOverview permissions={permissions} /></div>}{kind === 'admin' ? <nav className="admin-quick-actions" aria-label="Quick actions">{modules.filter(([, path]) => path !== '/admin/staff-clock-settings' || permissions.includes('staff:clock:manage')).map(([label, path, category]) => <Link key={path} to={path}><small>{category}</small><span>{label}</span><b aria-hidden="true">→</b></Link>)}</nav> : modules.map(([label, path, category, description]) => <Link className="dashboard-tile" key={path} to={path}><small>{category}</small><h3>{label}</h3><p>{description}</p><span className="tile-arrow" aria-hidden="true">→</span></Link>)}</div>;
}
function PlaceholderPage() { const location = useLocation(); const segments = location.pathname.split('/').filter(Boolean); const title = segments[segments.length - 1]?.replace(/-/g, ' ') ?? 'Workspace'; return <div className="empty-state"><small>WORKSPACE</small><h2>{title.replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2><p className="muted">This module is connected to your role. Live records and actions will appear here as the module is configured.</p></div>; }

export function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [officeMode, setOfficeMode] = useState(() => localStorage.getItem('sapienza.officeMode') ?? '');
  const [schoolLogo, setSchoolLogo] = useState<SchoolLogo | null>(null);
  const [settings, setSettings] = useState<SchoolSettings>({
    themePreset: 'sacred-ivory-emerald',
    schoolName: 'School Name',
    tagline: 'Tagline',
    palette: {
      primary: '#14532D',
      secondary: '#FFFFFF',
      accent: '#92400E',
      background: '#F8F9F7',
      text: '#0F172A',
      muted: '#475569'
    }
  });
  const changeOfficeMode = (mode: string) => {
    if (mode && !user?.officeModes?.includes(mode)) return;
    if (mode) localStorage.setItem('sapienza.officeMode', mode);
    else localStorage.removeItem('sapienza.officeMode');
    setOfficeMode(mode);
    setUser((current) => current ? { ...current, officeMode: mode || undefined } : current);
  };
  const acceptAuthenticatedUser = (nextUser: SessionUser) => {
    localStorage.removeItem('sapienza.officeMode');
    setOfficeMode('');
    setUser({ ...nextUser, officeMode: undefined });
  };

  useEffect(() => {
    currentSchoolSettings().then(({ settings: nextSettings }) => setSettings(nextSettings)).catch(() => undefined);
    publicMedia().then(({ media }) => setSchoolLogo(media.find((asset) => asset.key === 'school.logo') ?? null)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!schoolLogo) return;
    let favicon = document.querySelector<HTMLLinkElement>('link#school-favicon');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.id = 'school-favicon';
      favicon.rel = 'icon';
      favicon.sizes = 'any';
      document.head.append(favicon);
    }
    favicon.href = schoolLogo.url;
  }, [schoolLogo]);

  useEffect(() => {
    const root = document.documentElement;
    document.title = `${settings.schoolName} | School Portal`;
    root.dataset.schoolTheme = settings.themePreset;
    root.style.setProperty('--color-primary', settings.palette.primary);
    root.style.setProperty('--color-secondary', settings.palette.secondary);
    root.style.setProperty('--color-accent', settings.palette.accent);
    root.style.setProperty('--color-background', settings.palette.background);
    root.style.setProperty('--color-text', settings.palette.text);
    root.style.setProperty('--color-muted', settings.palette.muted);
  }, [settings]);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('sapienza.token');
    if (!token) {
      setAuthReady(true);
      return () => { active = false; };
    }
    currentUser().then(({ user: nextUser }) => {
      if (!active) return;
      const savedMode = localStorage.getItem('sapienza.officeMode') ?? '';
      const validMode = !nextUser.mustChangePassword && savedMode && nextUser.officeModes?.includes(savedMode) ? savedMode : '';
      if (!validMode) localStorage.removeItem('sapienza.officeMode');
      setOfficeMode(validMode);
      setUser({ ...nextUser, officeMode: validMode || undefined });
    }).catch(() => {
      if (!active) return;
      localStorage.removeItem('sapienza.token');
      setUser(null);
    }).finally(() => {
      if (active) setAuthReady(true);
    });
    return () => { active = false; };
  }, []);

  return <OfficeModeContext.Provider value={{ mode: officeMode, setMode: changeOfficeMode }}><SchoolSettingsContext.Provider value={settings}><Routes>
    <Route element={<PublicLayout user={user} settings={settings} schoolLogo={schoolLogo} onLogout={() => { localStorage.removeItem('sapienza.token'); localStorage.removeItem('sapienza.officeMode'); setOfficeMode(''); setUser(null); }} />}>
      <Route path="/" element={<Landing user={user} settings={settings} />} />
      <Route path="/explore" element={<ExploreDirectory />} />
      <Route path="/explore/:slug" element={<ExplorePage />} />
      <Route path="/alumni" element={<AlumniPage />} />
      <Route path="/admissions" element={<PublicAdmissionsPage />} />
      <Route path="/login" element={<AuthPage onAuthenticated={acceptAuthenticatedUser} />} />
      <Route path="/register" element={<Navigate to="/login" replace />} />
    </Route>
    <Route element={<ProtectedRoute user={user} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/support" element={<SupportDesk user={{ ...user!, roles: activeRoles(user) }} />} />
      <Route path="/family/welfare" element={<StudentWelfareWorkspace view="family" />} />
      <Route path="/account/contact" element={<ContactProfileWorkspace />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['parent']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/family/fees" element={<StudentFeesPage />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission={['inventory:read', 'inventory:manage']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/inventory" element={<FacilitiesWorkspace view="inventory" user={{ ...user!, roles: activeRoles(user) }} />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission={['maintenance:submit', 'maintenance:manage']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/maintenance" element={<FacilitiesWorkspace view="maintenance" user={{ ...user!, roles: activeRoles(user) }} />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="staff:clock" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/time-clock" element={<MyStaffClockWorkspace />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="staff:attendance:read" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/staff-attendance" element={<StaffAttendanceWorkspace />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission={['content:manage', 'media:manage']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/content-management" element={<ContentManagement user={{ ...user!, roles: activeRoles(user) }} settings={settings} onSettingsChange={setSettings} schoolLogo={schoolLogo} onLogoChange={setSchoolLogo} />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="academics:manage" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/academic-setup" element={<AcademicSetupPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['student']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/student" element={<DashboardPage kind="student" />} />
      <Route path="/student/assignments" element={<AssignmentsWorkspace isStudent />} />
      <Route path="/student/records" element={<StudentResultsPage />} />
      <Route path="/student/welfare" element={<StudentWelfareWorkspace view="family" />} />
      <Route path="/student/fees" element={<StudentFeesPage />} />
      <Route path="/student/cbt" element={<CbtWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      <Route path="/student/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['teacher', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/staff" element={<DashboardPage kind="staff" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission="records:read" />}>
        <Route path="/staff/attendance" element={<AttendanceWorkspace />} />
        <Route path="/staff/attendance-command" element={<AttendanceCommandWorkspace />} />
        <Route path="/staff/assignments" element={<AssignmentsWorkspace isStudent={false} />} />
        <Route path="/staff/grades" element={<GradesWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="finance:invoice:submit" />}>
        <Route path="/staff/finance/invoices" element={<TeacherInvoiceWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="academics:enroll" />}>
        <Route path="/staff/students" element={<StudentEnrollmentPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="cbt:read" />}>
        <Route path="/staff/cbt" element={<CbtWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="records:publish" />}>
        <Route path="/staff/report-cards" element={<RegistrarRecordsPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="attendance:notifications:manage" />}>
        <Route path="/staff/attendance-notifications" element={<AbsenceNotificationSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission={['welfare:health:read', 'welfare:health:manage']} />}>
        <Route path="/staff/welfare/health" element={<StudentWelfareWorkspace view="health" user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission={['welfare:conduct:read', 'welfare:conduct:manage']} />}>
        <Route path="/staff/welfare/conduct" element={<StudentWelfareWorkspace view="conduct" user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="admissions:manage" />}>
        <Route path="/staff/admissions" element={<AdmissionsInquiryWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="guardians:manage" />}>
        <Route path="/staff/guardians" element={<GuardianContactsWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route path="/staff/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['bursar']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/bursar" element={<DashboardPage kind="bursar" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission={['finance:read', 'finance:manage']} />}>
        <Route path="/bursar/fees" element={<BursarFinancePage view="fees" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/invoices" element={<BursarFinancePage view="invoices" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/payments" element={<BursarFinancePage view="payments" {...getFinancePermissions(permissionNames(user))} />} />
      </Route>
      <Route path="/bursar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['registrar']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/registrar" element={<DashboardPage kind="registrar" permissions={permissionNames(user)} />} />
      <Route path="/registrar/students" element={<StudentEnrollmentPage />} />
      <Route path="/registrar/staff" element={<RegistrarStaffPage />} />
      <Route path="/registrar/classes" element={<AcademicSetupPage />} />
      <Route path="/registrar/records" element={<RegistrarRecordsPage />} />
      <Route path="/registrar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['admin', 'super_admin']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/admin" element={<DashboardPage kind="admin" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission="staff:clock:manage" />}>
        <Route path="/admin/staff-clock-settings" element={<StaffClockSettingsWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="records:read" />}>
        <Route path="/admin/attendance" element={<AttendanceCommandWorkspace canReadAcademics={permissionNames(user).includes('academics:read')} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="attendance:notifications:manage" />}>
        <Route path="/admin/attendance-notifications" element={<AbsenceNotificationSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="admissions:manage" />}>
        <Route path="/admin/admissions" element={<AdmissionsInquiryWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="guardians:manage" />}>
        <Route path="/admin/guardians" element={<GuardianContactsWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="users:read" />}>
        <Route path="/admin/staff-contacts" element={<StaffContactsWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="audit:read" />}>
        <Route path="/admin/audit-logs" element={<AuditLogWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission={['welfare:health:read', 'welfare:health:manage']} />}>
        <Route path="/admin/welfare/health" element={<StudentWelfareWorkspace view="health" user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission={['welfare:conduct:read', 'welfare:conduct:manage']} />}>
        <Route path="/admin/welfare/conduct" element={<StudentWelfareWorkspace view="conduct" user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="finance:gating:manage" />}>
        <Route path="/admin/finance/gating" element={<ResultGatingSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="records:publish" />}>
        <Route path="/admin/report-cards" element={<RegistrarRecordsPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="academics:read" />}>
        <Route path="/admin/classes/:classId" element={<ClassProfileWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
        <Route path="/admin/student-profiles" element={<StudentDirectoryWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="users:read" />}>
        <Route path="/admin/registers" element={<RegistersWorkspace />} />
        <Route path="/admin/registers/:role" element={<RegistersWorkspace />} />
        <Route path="/admin/users" element={<UserRoleManagement canManageUsers={!user?.officeMode && permissionNames(user).includes('users:manage')} />} />
        <Route path="/admin/users/:id" element={<UserAccountDetails user={{ ...user!, roles: activeRoles(user) }} canManage={!user?.officeMode && permissionNames(user).includes('users:manage')} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="academics:enroll" />}>
        <Route path="/admin/students" element={<StudentEnrollmentPage />} />
      </Route>
      <Route path="/admin/imports" element={<SpreadsheetCenterRoute user={user} />} />
      <Route element={<PermissionGate user={user} permission="academics:manage" />}>
        <Route path="/admin/academics" element={<AcademicSetupPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission={['finance:read', 'finance:manage']} />}>
        <Route path="/admin/finance" element={<BursarFinancePage view="invoices" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/fees" element={<BursarFinancePage view="fees" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/invoices" element={<BursarFinancePage view="invoices" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/payments" element={<BursarFinancePage view="payments" {...getFinancePermissions(permissionNames(user))} />} />
      </Route>
      {roleNames(user).includes('super_admin') && <Route path="/admin/finance/bank-account" element={<SchoolBankAccountSettings settings={settings} onSettingsChange={setSettings} />} />}
      <Route element={<PermissionGate user={user} permission="reports:read" />}>
        <Route path="/admin/reports" element={<ReportsWorkspace />} />
      </Route>
      <Route path="/admin/*" element={<PlaceholderPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></SchoolSettingsContext.Provider></OfficeModeContext.Provider>; }
