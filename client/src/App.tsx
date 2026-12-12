import { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { adminDashboard, attendanceCommand, changePassword, currentSchoolSettings, currentUser, login, publicContent, publicMedia, type AdminDashboard, type AttendanceCommand, type SchoolLogo, type SchoolSettings, type SessionUser } from './api';
import { ContentManagement } from './ContentManagement';
import { AcademicSetupPage } from './AcademicSetupPage';
import { StudentResultsPage } from './StudentResultsPage';
import { UserRoleManagement } from './UserRoleManagement';
import { UserAccountDetails } from './UserAccountDetails';
import { ResultGatingSettings } from './ResultGatingSettings';
import { StudentEnrollmentPage } from './StudentEnrollmentPage';
import { BursarFinancePage } from './BursarFinancePage';
import { TeacherInvoiceWorkspace } from './TeacherInvoiceWorkspace';
import { StudentFeesPage } from './StudentFeesPage';
import { RegistrarRecordsPage, RegistrarStaffPage } from './RegistrarWorkspaces';
import { ExploreDirectory, ExplorePage } from './ExploreSapienza';
import { CbtWorkspace } from './CbtWorkspace';
import { AssignmentsWorkspace, AttendanceCommandWorkspace, AttendanceWorkspace, GradesWorkspace, ReportsWorkspace } from './RecordsWorkspaces';
import { SupportDesk } from './SupportDesk';
import { FacilitiesWorkspace } from './FacilitiesWorkspace';
import { MyStaffClockWorkspace, StaffAttendanceWorkspace } from './StaffAttendanceWorkspace';
import { StudentWelfareWorkspace } from './StudentWelfareWorkspace';
import { AuditLogWorkspace } from './AuditLogWorkspace';
import { AdmissionsInquiryWorkspace, PublicAdmissionsPage } from './AdmissionsPage';
import { GuardianContactsWorkspace } from './GuardianContactsWorkspace';
import { AbsenceNotificationSettings } from './AbsenceNotificationSettings';
import { RegistersWorkspace } from './RegistersWorkspace';
import { SchoolBankAccountSettings } from './SchoolBankAccountSettings';
import { StaffContactsWorkspace } from './StaffContactsWorkspace';
import { ContactProfileWorkspace } from './ContactProfileWorkspace';
import './academic.css';
import './dashboard-attendance.css';

type Notice = { title: string; body: string; category: string };
const SchoolSettingsContext = createContext<SchoolSettings>({
  themePreset: 'wine-and-beige',
  schoolName: 'School Name',
  tagline: 'Tagline',
  palette: { primary: '#4F1D2F', secondary: '#F4E9D8', accent: '#B77A59', background: '#F8F4EE', text: '#1F2937', muted: '#5F6C6D' }
});
const OfficeModeContext = createContext<{ mode: string; setMode: (mode: string) => void }>({ mode: '', setMode: () => undefined });

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function activeRoles(user: SessionUser | null) {
  if (!user?.roles) return [];
  return user.officeMode ? user.roles.filter((role) => role.name === user.officeMode) : user.roles;
}
function roleNames(user: SessionUser | null) { return activeRoles(user).map((role) => role.name); }
function permissionNames(user: SessionUser | null) {
  const selectedPermissions = activeRoles(user).flatMap((role) => role.permissions);
  if (!user?.officeMode) return selectedPermissions;
  const actorPermissions = new Set(user.roles?.flatMap((role) => role.permissions) ?? []);
  return selectedPermissions.filter((permission) => actorPermissions.has(permission));
}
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
  return <main className="page-shell"><nav className="site-nav"><Link className="brand" to="/" onClick={closeMenu}>{schoolLogo && <img className="school-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} />}<span className="site-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span></Link><button className="nav-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="public-navigation" onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button><div className="site-menu" id="public-navigation" hidden={!menuOpen}><Link to="/" onClick={closeMenu}>Home</Link><Link to="/explore" onClick={closeMenu}>Explore</Link><Link to="/#portals" onClick={closeMenu}>Portals</Link><Link to="/admissions" onClick={closeMenu}>Admissions</Link><div className="nav-actions">{user ? <><Link to={homeFor(user)} onClick={closeMenu}>Open portal</Link><button onClick={() => { closeMenu(); onLogout(); }}>Sign out</button></> : <Link to="/login" onClick={closeMenu}>Sign in</Link>}</div></div></nav><Outlet /></main>;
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
function PermissionRoute({ user, permission, schoolLogo, authReady }: { user: SessionUser | null; permission: string; schoolLogo: SchoolLogo | null; authReady: boolean }) { if (!authReady) return <p className="auth-restoring" role="status">Restoring your session...</p>; if (!user) return <Navigate to="/login" replace />; if (!permissionNames(user).includes(permission)) return <Navigate to={homeFor(user)} replace />; return <AuthenticatedLayout user={user} schoolLogo={schoolLogo} />; }
function PermissionGate({ user, permission }: { user: SessionUser | null; permission: string }) { if (!user) return <Navigate to="/login" replace />; if (!permissionNames(user).includes(permission)) return <Navigate to={homeFor(user)} replace />; return <Outlet />; }
function AuthenticatedLayout({ user, schoolLogo }: { user: SessionUser; schoolLogo: SchoolLogo | null }) {
  const settings = useContext(SchoolSettingsContext);
  const officeModeState = useContext(OfficeModeContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(() => window.matchMedia('(min-width: 701px)').matches);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const roles = roleNames(user);
  const permissions = permissionNames(user);
  const admin = roles.includes('admin') || roles.includes('super_admin');
  const bursar = roles.includes('bursar');
  const registrar = roles.includes('registrar');
  const staff = roles.some((role) => ['teacher', 'secretary', 'head_teacher', 'school_nurse', 'bursar', 'registrar', 'admin', 'super_admin', 'pta_executive'].includes(role));
  const canManageSchoolContent = permissions.includes('content:manage') || permissions.includes('media:manage');
  const canManageAcademics = permissions.includes('academics:manage');
  const canReadAcademics = permissions.includes('academics:read') || canManageAcademics;
  const canEnrollStudents = permissions.includes('academics:enroll');
  const links = admin
    ? [['Dashboard', '/admin'], ...(permissions.includes('users:read') ? [['Registers', '/admin/registers'], ['Staff contacts', '/admin/staff-contacts']] : []), ...(permissions.includes('users:manage') ? [['Users & roles', '/admin/users']] : []), ...(permissions.includes('audit:read') ? [['Audit trail', '/admin/audit-logs']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/admin/report-cards']] : []), ...(permissions.includes('records:read') ? [['Attendance pulse', '/admin/attendance']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/admin/attendance-notifications']] : []), ...(canReadAcademics ? [['Academics', '/admin/academics']] : []), ...(permissions.includes('finance:read') ? [['Finance', '/admin/finance']] : []), ...(roles.includes('super_admin') ? [['School bank details', '/admin/finance/bank-account']] : []), ...(permissions.includes('finance:gating:manage') ? [['Result clearance', '/admin/finance/gating']] : []), ...(permissions.includes('reports:read') ? [['Reports', '/admin/reports']] : [])]
    : bursar ? [['Dashboard', '/bursar'], ['Fee structures', '/bursar/fees'], ['Invoices', '/bursar/invoices'], ['Payments', '/bursar/payments']]
      : registrar ? [['Dashboard', '/registrar'], ['Students', '/registrar/students'], ['Staff', '/registrar/staff'], ['Classes', '/registrar/classes'], ['Academic records', '/registrar/records']]
        : staff ? [['Dashboard', '/staff'], ...(permissions.includes('records:read') ? [['Attendance', '/staff/attendance'], ['Attendance pulse', '/staff/attendance-command'], ['Assignments', '/staff/assignments'], ['Grades', '/staff/grades']] : []), ...(permissions.includes('finance:invoice:submit') ? [['Student invoices', '/staff/finance/invoices']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/staff/attendance-notifications']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/staff/report-cards']] : []), ...(permissions.includes('cbt:read') ? [['CBT', '/staff/cbt']] : [])]
          : [['Dashboard', '/student'], ['Academic records', '/student/records'], ['Assignments', '/student/assignments'], ['CBT', '/student/cbt'], ['Fees', '/student/fees']];
  const registerLink = canEnrollStudents && !registrar && !admin ? [['Student register', '/staff/students']] : [];
  const admissionsLink = permissions.includes('admissions:manage') ? [['Admissions inquiries', admin ? '/admin/admissions' : '/staff/admissions']] : [];
  const guardianLink = permissions.includes('guardians:manage') ? [['Guardian contacts', admin ? '/admin/guardians' : '/staff/guardians']] : [];
  const navigationLinks = [...links, ...registerLink, ...admissionsLink, ...guardianLink, ...(roles.includes('parent') || roles.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role)) ? [['Contact details', '/account/contact']] : []), ['Support desk', '/support'], ...(roles.includes('parent') || roles.includes('student') ? [['Student welfare', roles.includes('student') ? '/student/welfare' : '/family/welfare']] : []), ...(permissions.includes('inventory:read') ? [['Inventory', '/operations/inventory']] : []), ...(permissions.includes('maintenance:submit') ? [['Maintenance', '/operations/maintenance']] : []), ...(permissions.includes('staff:clock') ? [['My time clock', '/operations/time-clock']] : []), ...(permissions.includes('staff:attendance:read') ? [['Staff clock-in log', '/operations/staff-attendance']] : []), ...(canManageAcademics && !admin && !registrar ? [['Academic setup', '/academic-setup']] : []), ...(canManageSchoolContent ? [['Content & media', '/content-management']] : [])];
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
  const officeLabel = (name: string) => name.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const pageTitle = navigationLinks.find(([, path]) => path === location.pathname)?.[0]
    ?? (location.pathname.startsWith('/admin/users/') ? 'Account details' : 'Dashboard');
  return <main className={`portal-shell${menuOpen ? '' : ' nav-collapsed'}`}>
    <aside id="portal-navigation">
      <div className="sidebar-top">
        <Link className="brand" to="/">
          {schoolLogo ? <img className="portal-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} /> : <span className="portal-brand-mark" aria-hidden="true">{settings.schoolName.slice(0, 1).toUpperCase()}</span>}
          <span className="portal-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span>
        </Link>
        <button className="sidebar-toggle" type="button" aria-label={menuOpen ? 'Collapse sidebar' : 'Expand sidebar'} aria-expanded={menuOpen} aria-controls="portal-navigation" title={menuOpen ? 'Collapse sidebar' : 'Expand sidebar'} onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '‹' : '›'}</span></button>
      </div>
      {user.officeModes && user.officeModes.length > 0 && <label className="portal-mode-switch">Office view<select aria-label="Office preview mode" value={user.officeMode ?? ''} onChange={(event) => changeMode(event.target.value)}><option value="">My access</option>{user.officeModes.map((mode) => <option key={mode} value={mode}>{officeLabel(mode)}</option>)}</select></label>}
      {user.officeMode && <p className="office-preview-notice" role="status">Read-only preview: {officeLabel(user.officeMode)}</p>}
      <small className="portal-role">{admin ? 'ADMINISTRATION' : bursar ? 'FINANCE OFFICE' : registrar ? 'REGISTRAR OFFICE' : roles.includes('secretary') ? 'SECRETARY OFFICE' : roles.includes('head_teacher') ? 'HEAD TEACHER' : roles.includes('school_nurse') ? 'SCHOOL NURSE' : roles.includes('pta_executive') ? 'PTA EXECUTIVE' : staff ? 'TEACHER PORTAL' : 'STUDENT PORTAL'}</small>
      <nav className="side-links" aria-label="Portal navigation">{navigationLinks.map(([label, path]) => <Link aria-label={label} aria-current={location.pathname === path ? 'page' : undefined} title={label} className={location.pathname === path ? 'active' : ''} key={path} to={path}><span className="nav-label">{label}</span><span aria-hidden="true">→</span></Link>)}</nav>
      <button className="signout" onClick={() => { localStorage.removeItem('sapienza.token'); officeModeState.setMode(''); navigate('/'); }}>Sign out</button>
    </aside>
    {menuOpen && window.matchMedia('(max-width: 700px)').matches && <button className="portal-nav-backdrop" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <section className="portal-content">
      <header><div className="portal-header-top">{!menuOpen && <button className="menu-toggle" type="button" aria-label="Open sidebar" aria-expanded={false} aria-controls="portal-navigation" onClick={() => setMenuOpen(true)}><span aria-hidden="true">☰</span></button>}<small>{user.firstName} {user.lastName}</small></div><h1>{pageTitle}</h1></header>
      <Outlet />
    </section>
  </main>;
}

function AdminOverview({ canReadAttendance, canReadUsers }: { canReadAttendance: boolean; canReadUsers: boolean }) {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pulseDate, setPulseDate] = useState(localDate);
  const [pulse, setPulse] = useState<AttendanceCommand | null>(null);
  const [pulseError, setPulseError] = useState('');
  const [pulseLoading, setPulseLoading] = useState(true);
  const [pulseRefreshKey, setPulseRefreshKey] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    adminDashboard().then((result) => { if (active) setData(result); }).catch((requestError) => { if (active) setError(requestError instanceof Error ? requestError.message : 'Unable to load dashboard data'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retryKey]);
  useEffect(() => {
    if (!canReadAttendance) {
      setPulse(null);
      setPulseLoading(false);
      return;
    }
    let active = true;
    setPulseLoading(true);
    setPulseError('');
    attendanceCommand(pulseDate)
      .then((result) => { if (active) setPulse(result); })
      .catch((requestError) => { if (active) setPulseError(requestError instanceof Error ? requestError.message : 'Unable to load today’s attendance pulse'); })
      .finally(() => { if (active) setPulseLoading(false); });
    const timer = window.setInterval(() => setPulseRefreshKey((key) => key + 1), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [canReadAttendance, pulseDate, pulseRefreshKey]);
  const number = (value: number) => new Intl.NumberFormat().format(value);
  const money = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
  if (loading) return <section className="admin-overview" aria-live="polite"><p className="muted">Loading school overview...</p></section>;
  if (error) return <section className="admin-overview overview-error" role="alert"><p>{error}</p><button type="button" onClick={() => setRetryKey((key) => key + 1)}>Try again</button></section>;
  if (!data) return null;
  const attendanceTotal = data.attendance.reduce((total, item) => total + item.count, 0);
  return <section className="admin-overview" aria-label="School overview">
    <div className="overview-metrics">
      {canReadUsers && <Link className="overview-metric" to="/admin/registers"><small>PEOPLE REGISTERS</small><strong>Open registers</strong><span>Browse students and people by role →</span></Link>}
      <Link className="overview-metric" to="/admin/students"><small>ACTIVE STUDENTS</small><strong>{number(data.students)}</strong><span>{data.students === 0 ? 'Register your first students →' : 'Open the student register →'}</span></Link>
      <Link className="overview-metric" to="/admin/reports"><small>ATTENDANCE RECORDS</small><strong>{number(attendanceTotal)}</strong><span>Across all recorded statuses →</span></Link>
      <Link className="overview-metric" to="/admin/finance/payments"><small>COLLECTED</small><strong>{money(data.finance.collected)}</strong><span>{data.finance.billed === 0 ? 'Configure fee structures →' : `Of ${money(data.finance.billed)} billed →`}</span></Link>
      <Link className="overview-metric" to="/admin/finance/invoices"><small>OUTSTANDING</small><strong>{money(data.finance.outstanding)}</strong><span>{number(data.invoices.reduce((total, invoice) => total + invoice.count, 0))} invoices →</span></Link>
      <Link className="overview-metric" to="/admin/reports"><small>CBT ATTEMPTS</small><strong>{number(data.cbt.attempts)}</strong><span>{data.cbt.averagePercentage.toFixed(1)}% average score →</span></Link>
      <Link className="overview-metric" to="/support"><small>UNRESOLVED SUPPORT TICKETS</small><strong>{number(data.support.openTickets)}</strong><span>{data.support.openTickets ? 'Review the ticket queue →' : 'No open suggestions or incidents →'}</span></Link>
      <Link className="overview-metric" to="/operations/maintenance"><small>OPEN MAINTENANCE REQUESTS</small><strong>{number(data.maintenance.openRequests)}</strong><span>{data.maintenance.openRequests ? 'Review repair approvals →' : 'No open repair requests →'}</span></Link>
      <Link className="overview-metric" to="/operations/staff-attendance"><small>STAFF CLOCKED IN</small><strong>{number(data.staff.currentlyClockedIn)}</strong><span>Open the live staff attendance log →</span></Link>
      <Link className="overview-metric" to="/admin/admissions"><small>NEW ADMISSIONS INQUIRIES</small><strong>{number(data.admissions.newInquiries)}</strong><span>{data.admissions.newInquiries ? 'Review prospective family questions →' : 'No new inquiries awaiting review →'}</span></Link>
    </div>
    {canReadAttendance && <section className="overview-attendance-pulse" aria-label="Daily attendance pulse">
      <header><div><small>LIVE CLASS MONITORING</small><h3>Daily attendance pulse</h3><p>Class totals and follow-up alerts for the selected date.</p></div><label>Date<input type="date" value={pulseDate} onChange={(event) => setPulseDate(event.target.value)} /></label></header>
      {pulseError && <p className="overview-pulse-error" role="alert">{pulseError}<button type="button" onClick={() => setPulseRefreshKey((key) => key + 1)}>Retry</button></p>}
      {pulseLoading && !pulse ? <p className="muted" aria-live="polite">Loading class attendance...</p> : pulse && <>
        <div className="overview-pulse-summary"><span><strong>{number(pulse.classes.reduce((total, item) => total + item.enrolled, 0))}</strong> Enrolled</span><span><strong>{number(pulse.classes.reduce((total, item) => total + item.counts.present, 0))}</strong> Present</span><span><strong>{number(pulse.classes.reduce((total, item) => total + item.counts.absent, 0))}</strong> Absent</span><span><strong>{number(pulse.classes.reduce((total, item) => total + item.counts.unmarked, 0))}</strong> Unmarked</span></div>
        <div className="overview-pulse-table-wrap"><table className="overview-pulse-table"><thead><tr><th>Class</th><th>Enrolled</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Unmarked</th></tr></thead><tbody>{pulse.classes.map((item) => <tr key={item._id}><td><strong>{item.name}</strong><small>{item.level}</small></td><td>{item.enrolled}</td><td>{item.counts.present}</td><td>{item.counts.absent}</td><td>{item.counts.late}</td><td>{item.counts.excused}</td><td>{item.counts.unmarked}</td></tr>)}</tbody></table>{!pulse.classes.length && <p className="muted">No classes are in the attendance scope.</p>}</div>
        <div className="overview-pulse-footer"><strong>{number(pulse.absenceAlerts.length)} consecutive-absence alerts</strong><Link to="/admin/attendance">Open attendance command view →</Link></div>
      </>}
    </section>}
    <div className="overview-attendance"><div><small>ALL-TIME ATTENDANCE RECORDS</small><h3>Recorded status totals</h3></div>{data.attendance.length ? <dl>{data.attendance.map((item) => <div key={item._id}><dt>{item._id}</dt><dd>{number(item.count)}</dd></div>)}</dl> : <div><p className="muted">No attendance records yet.</p><Link className="overview-action" to="/admin/academics">Set up classes to prepare roll call →</Link></div>}</div>
  </section>;
}

type DashboardModule = [string, string, string, string];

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
    admin: [['Users & roles', '/admin/users', 'PEOPLE', 'Manage accounts and access.'], ['Attendance pulse', '/admin/attendance', 'OPERATIONS', 'Review daily class attendance and absence alerts.'], ['Staff clock-in log', '/operations/staff-attendance', 'STAFF OPERATIONS', 'Monitor active shifts and recent arrivals.'], ['Health log', '/admin/welfare/health', 'STUDENT WELFARE', 'Review protected clinic records.'], ['Conduct & commendations', '/admin/welfare/conduct', 'STUDENT WELFARE', 'Review behavior and recognition records.'], ['Support desk', '/support', 'OPERATIONS', 'Review, assign, and resolve community submissions.'], ['Inventory', '/operations/inventory', 'ASSETS', 'Track school property, stock, and usage.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Approve repairs and record costs.'], ['Academics', '/admin/academics', 'LEARNING', 'Open classes, subjects, and school years.'], ['Finance', '/admin/finance', 'OPERATIONS', 'Review fees and payment records.'], ['Reports', '/admin/reports', 'INSIGHTS', 'Open school reporting tools.']]
  };
  const modules = kind === 'staff'
    ? [
      ...moduleSets.staff.filter(([, path]) => path === '/staff/attendance' || path === '/staff/assignments' || path === '/staff/grades' ? permissions.includes('records:read') : permissions.includes('cbt:read')),
      ...(permissions.includes('support:manage') || permissions.includes('support:assigned') ? [['Support desk', '/support', 'SCHOOL COMMUNITY', 'Review assigned concerns and follow-up actions.'] as DashboardModule] : []),
      ...(permissions.includes('inventory:read') ? [['Inventory', '/operations/inventory', 'ASSETS', 'View equipment and stock records.'] as DashboardModule] : []),
      ...(permissions.includes('maintenance:submit') ? [['Maintenance', '/operations/maintenance', 'FACILITIES', 'Report repairs and review request status.'] as DashboardModule] : []),
      ...(permissions.includes('staff:clock') ? [['My time clock', '/operations/time-clock', 'STAFF OPERATIONS', 'Clock in and review your recent shifts.'] as DashboardModule] : []),
      ...(permissions.includes('staff:attendance:read') ? [['Staff clock-in log', '/operations/staff-attendance', 'STAFF OPERATIONS', 'View active shifts and recent staff arrivals.'] as DashboardModule] : []),
      ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/staff/attendance-notifications', 'ATTENDANCE FOLLOW-UP', 'Configure notification channels and review delivery outcomes.'] as DashboardModule] : []),
      ...(permissions.includes('welfare:health:read') ? [['Health log', '/staff/welfare/health', 'STUDENT WELFARE', 'Review authorized student clinic records.'] as DashboardModule] : []),
      ...(permissions.includes('welfare:conduct:read') ? [['Conduct & commendations', '/staff/welfare/conduct', 'STUDENT WELFARE', 'Review records in your authorized class scope.'] as DashboardModule] : []),
      ...(permissions.includes('academics:enroll') ? [['Student register', '/staff/students', 'ENROLMENT', 'Register students in your authorized classes.'] as DashboardModule] : []),
      ...(permissions.includes('records:publish') ? [['Report cards', '/staff/report-cards', 'ACADEMIC RECORDS', 'Review and publish student report cards.'] as DashboardModule] : [])
    ]
    : moduleSets[kind];
  return <div className="dashboard-grid"><article className="dashboard-lead"><small>OVERVIEW</small><h2>{copy[0]}</h2><p>{copy[1]}</p></article>{kind === 'admin' && <div className="dashboard-wide"><AdminOverview canReadAttendance={permissions.includes('records:read')} canReadUsers={permissions.includes('users:read')} /></div>}{modules.map(([label, path, category, description]) => <Link className="dashboard-tile" key={path} to={path}><small>{category}</small><h3>{label}</h3><p>{description}</p><span className="tile-arrow" aria-hidden="true">→</span></Link>)}</div>;
}
function PlaceholderPage() { const location = useLocation(); const segments = location.pathname.split('/').filter(Boolean); const title = segments[segments.length - 1]?.replace(/-/g, ' ') ?? 'Workspace'; return <div className="empty-state"><small>WORKSPACE</small><h2>{title.replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2><p className="muted">This module is connected to your role. Live records and actions will appear here as the module is configured.</p></div>; }

export function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [officeMode, setOfficeMode] = useState(() => localStorage.getItem('sapienza.officeMode') ?? '');
  const [schoolLogo, setSchoolLogo] = useState<SchoolLogo | null>(null);
  const [settings, setSettings] = useState<SchoolSettings>({
    themePreset: 'wine-and-beige',
    schoolName: 'School Name',
    tagline: 'Tagline',
    palette: {
      primary: '#4F1D2F',
      secondary: '#F4E9D8',
      accent: '#B77A59',
      background: '#F8F4EE',
      text: '#1F2937',
      muted: '#5F6C6D'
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
      <Route path="/admissions" element={<PublicAdmissionsPage />} />
      <Route path="/login" element={<AuthPage onAuthenticated={acceptAuthenticatedUser} />} />
      <Route path="/register" element={<Navigate to="/login" replace />} />
    </Route>
    <Route element={<ProtectedRoute user={user} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/support" element={<SupportDesk user={user!} />} />
      <Route path="/family/welfare" element={<StudentWelfareWorkspace view="family" />} />
      <Route path="/account/contact" element={<ContactProfileWorkspace />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="inventory:read" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/inventory" element={<FacilitiesWorkspace view="inventory" user={user!} />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="maintenance:submit" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/maintenance" element={<FacilitiesWorkspace view="maintenance" user={user!} />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="staff:clock" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/time-clock" element={<MyStaffClockWorkspace />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="staff:attendance:read" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/operations/staff-attendance" element={<StaffAttendanceWorkspace />} />
    </Route>
    <Route element={<PermissionRoute user={user} permission="content:manage" schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/content-management" element={<ContentManagement user={user!} settings={settings} onSettingsChange={setSettings} schoolLogo={schoolLogo} onLogoChange={setSchoolLogo} />} />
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
      <Route path="/student/cbt" element={<CbtWorkspace user={user!} />} />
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
        <Route path="/staff/cbt" element={<CbtWorkspace user={user!} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="records:publish" />}>
        <Route path="/staff/report-cards" element={<RegistrarRecordsPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="attendance:notifications:manage" />}>
        <Route path="/staff/attendance-notifications" element={<AbsenceNotificationSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="welfare:health:read" />}>
        <Route path="/staff/welfare/health" element={<StudentWelfareWorkspace view="health" user={user!} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="welfare:conduct:read" />}>
        <Route path="/staff/welfare/conduct" element={<StudentWelfareWorkspace view="conduct" user={user!} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="admissions:manage" />}>
        <Route path="/staff/admissions" element={<AdmissionsInquiryWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="guardians:manage" />}>
        <Route path="/staff/guardians" element={<GuardianContactsWorkspace />} />
      </Route>
      <Route path="/staff/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['bursar']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/bursar" element={<DashboardPage kind="bursar" />} />
      <Route path="/bursar/fees" element={<BursarFinancePage view="fees" />} />
      <Route path="/bursar/invoices" element={<BursarFinancePage view="invoices" />} />
      <Route path="/bursar/payments" element={<BursarFinancePage view="payments" />} />
      <Route path="/bursar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['registrar']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/registrar" element={<DashboardPage kind="registrar" />} />
      <Route path="/registrar/students" element={<StudentEnrollmentPage />} />
      <Route path="/registrar/staff" element={<RegistrarStaffPage />} />
      <Route path="/registrar/classes" element={<AcademicSetupPage />} />
      <Route path="/registrar/records" element={<RegistrarRecordsPage />} />
      <Route path="/registrar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['admin', 'super_admin']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/admin" element={<DashboardPage kind="admin" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission="records:read" />}>
        <Route path="/admin/attendance" element={<AttendanceCommandWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="attendance:notifications:manage" />}>
        <Route path="/admin/attendance-notifications" element={<AbsenceNotificationSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="admissions:manage" />}>
        <Route path="/admin/admissions" element={<AdmissionsInquiryWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="guardians:manage" />}>
        <Route path="/admin/guardians" element={<GuardianContactsWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="users:read" />}>
        <Route path="/admin/staff-contacts" element={<StaffContactsWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="audit:read" />}>
        <Route path="/admin/audit-logs" element={<AuditLogWorkspace />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="welfare:health:read" />}>
        <Route path="/admin/welfare/health" element={<StudentWelfareWorkspace view="health" user={user!} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="welfare:conduct:read" />}>
        <Route path="/admin/welfare/conduct" element={<StudentWelfareWorkspace view="conduct" user={user!} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="finance:gating:manage" />}>
        <Route path="/admin/finance/gating" element={<ResultGatingSettings />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="records:publish" />}>
        <Route path="/admin/report-cards" element={<RegistrarRecordsPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="users:read" />}>
        <Route path="/admin/registers" element={<RegistersWorkspace />} />
        <Route path="/admin/registers/:role" element={<RegistersWorkspace />} />
        <Route path="/admin/users" element={<UserRoleManagement />} />
        <Route path="/admin/users/:id" element={<UserAccountDetails user={{ ...user!, roles: activeRoles(user) }} canManage={permissionNames(user).includes('users:manage')} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="academics:enroll" />}>
        <Route path="/admin/students" element={<StudentEnrollmentPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="academics:manage" />}>
        <Route path="/admin/academics" element={<AcademicSetupPage />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="finance:read" />}>
        <Route path="/admin/finance" element={<BursarFinancePage view="invoices" />} />
        <Route path="/admin/finance/fees" element={<BursarFinancePage view="fees" />} />
        <Route path="/admin/finance/invoices" element={<BursarFinancePage view="invoices" />} />
        <Route path="/admin/finance/payments" element={<BursarFinancePage view="payments" />} />
      </Route>
      {roleNames(user).includes('super_admin') && <Route path="/admin/finance/bank-account" element={<SchoolBankAccountSettings settings={settings} onSettingsChange={setSettings} />} />}
      <Route element={<PermissionGate user={user} permission="reports:read" />}>
        <Route path="/admin/reports" element={<ReportsWorkspace />} />
      </Route>
      <Route path="/admin/*" element={<PlaceholderPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></SchoolSettingsContext.Provider></OfficeModeContext.Provider>; }
