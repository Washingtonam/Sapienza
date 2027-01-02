import {disconnectPush} from './DeviceAlerts';
import {MobileNav} from './MobileNav';
import { InstallApp } from './InstallApp';
import { ParentHome } from './PortalAccess';
import { portalMenu } from './portalMenu';
import {FinanceTabs} from './FinanceOverview';
import {StudentFeeReminder} from './FeeDates';
import {TimetableReviews} from './TimetableReviews';
import {OfficeHelp} from './OfficeHelp';
import { NoticeBadges } from './NoticeBadges';
import { NoticeFiles } from './NoticeFiles';
import {InboxBell, NotificationCentre} from './NotificationCentre';
import { AcademicReminders } from './AcademicReminders';
import {SchoolCalendar} from './SchoolCalendar';
import {PublishedTimetable} from './PublishedTimetable';
import { Remittances } from './Remittances';
import {Branding} from './Branding';
import {loginBrand,type SchoolBrand} from './api';
import { SchoolSetup } from './SchoolSetup';
import { Owner } from './Owner';
import { schoolCodeRequired } from './api';
import { Platform } from './Platform';
import "./mobile-dashboard.css";
import "./admin-home.css";
import "./mobile-records.css";
import { AdminMenu, Icon } from './AdminMenu';
import { DataManagement } from './DataManagement';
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

type Notice = { pinned?:boolean; urgent?:boolean; _id:string; files?: import('./api').NoticeFile[]; title: string; body: string; category: string };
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
  return <main className="page-shell"><nav className="site-nav"><Link className="brand" to="/school" onClick={closeMenu}>{schoolLogo && <img className="school-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} />}<span className="site-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span></Link><button className="nav-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="public-navigation" onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button><div className="site-menu" id="public-navigation" hidden={!menuOpen}><Link to="/school" onClick={closeMenu}>Home</Link><Link to="/explore" onClick={closeMenu}>Explore</Link><Link to="/alumni" onClick={closeMenu}>Alumni</Link><Link to="/school#portals" onClick={closeMenu}>Portals</Link><Link to="/admissions" onClick={closeMenu}>Admissions</Link><div className="nav-actions">{user ? <><Link to={homeFor(user)} onClick={closeMenu}>Open portal</Link><button onClick={() => { closeMenu(); onLogout(); }}>Sign out</button></> : <Link to="/login" onClick={closeMenu}>Sign in</Link>}</div></div></nav><Outlet /></main>;
}

function Landing({ user, settings }: { user: SessionUser | null; settings: SchoolSettings }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [heroImage, setHeroImage] = useState<string>();
  useEffect(() => { publicContent().then(([noticeData, mediaData]) => { setNotices(noticeData.notices); setHeroImage(mediaData.media.find((asset) => asset.key === 'homepage.hero')?.url); }).catch(() => undefined); }, []);
  const roles = roleNames(user);
  const destinations = [
    ['Student Portal', roles.includes('student') ? '/student' : '/login'],
    ['Parent Portal', roles.includes('parent') ? '/family/welfare' : '/login'],
    ['Staff Portal', roles.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role)) ? homeFor(user!) : '/login'],
    ['Admin Portal', roles.some((role) => ['admin', 'super_admin'].includes(role)) ? '/admin' : '/login']
  ];
  return <><section className="hero" style={heroImage ? { backgroundImage: `linear-gradient(90deg, rgba(244,241,233,.96), rgba(244,241,233,.2)), url(${heroImage})` } : undefined}><p className="eyebrow">{settings.schoolName}</p><h1>Learn with purpose.<br /><em>Live with faith.</em></h1><p className="intro">{settings.tagline}</p><div className="actions"><Link className="primary" to="/explore">Explore our school</Link><Link className="text-button" to="/admissions">Admissions <span>↗</span></Link></div></section><section id="portals" className="portal-strip portals"><div><small>PORTALS</small><h2>Choose the space that fits your role.</h2></div><div className="portal-links">{destinations.map(([label, path]) => <Link key={label} to={path}>{label} <span>→</span></Link>)}</div></section><section id="notices" className="portal-strip"><div><small>NOTICE BOARD</small><h2>What is happening at your school.</h2></div><div className="notice-list">{notices.length ? notices.slice(0, 3).map((notice) => <article key={notice._id}><NoticeBadges item={notice}/><small>{notice.category}</small><h3>{notice.title}</h3><p>{notice.body}</p><NoticeFiles files={notice.files} id={notice._id} scope="public"/></article>) : <p className="muted">New school announcements will appear here.</p>}</div></section></>;
}

function AuthPage({ onAuthenticated }: { onAuthenticated: (user: SessionUser) => void }) {
  const [requiredCode, setRequiredCode] = useState(false);
  useEffect(() => { schoolCodeRequired().then(setRequiredCode).catch(() => undefined); }, []);
  const linkedCode=new URLSearchParams(useLocation().search).get('school')?.trim().toUpperCase()||'';
  const [brand,setBrand]=useState<SchoolBrand>();
  const [broken,setBroken]=useState(false);
  useEffect(()=>{let live=true;setBroken(false);setBrand(undefined);if(linkedCode)loginBrand(linkedCode).then(b=>{if(live)setBrand(b)}).catch(()=>{if(live)setBroken(true)});return()=>{live=false}},[linkedCode]);
  const [schoolCode, setSchoolCode] = useState('');
  const [identifier, setIdentifier] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) { event.preventDefault(); setLoading(true); setError(''); try { const result = await login(identifier, password, linkedCode || schoolCode.trim() || undefined); localStorage.setItem('sapienza.token', result.token); const session = await currentUser(); onAuthenticated(session.user); window.location.replace(homeFor(session.user)); } catch (authError) { setError(authError instanceof Error ? authError.message : 'Unable to continue'); } finally { setLoading(false); } }
  if(linkedCode && (!brand||brand.code!==linkedCode))return <div className="auth-page">{broken?<p>School link unavailable. <Link to="/login">Use the main sign-in page</Link></p>:'Loading school…'}</div>;
  return <div className="auth-page"><form className="login-panel" style={brand?{background:'white',borderTop:'5px solid '+brand.palette.primary}:undefined} onSubmit={submit}>{brand?<div className="sms-brand-login">{brand.logo&&<img src={brand.logo} alt="School crest"/>}<h2 style={{color:brand.palette.primary}}>{brand.schoolName}</h2><p>{brand.tagline}</p><small style={{color:brand.palette.accent}}>School portal · {brand.code}</small><Link to="/login">Change school</Link></div>:<><small>SCHOOL PORTAL</small><h2>Sign in to continue.</h2><label>School code{requiredCode ? '' : ' (optional)'}<input required={requiredCode} placeholder={requiredCode ? 'Enter your school code' : 'Leave blank for the original school'} maxLength={32} autoCapitalize="characters" value={schoolCode} onChange={(event) => setSchoolCode(event.target.value)} /></label></>}<p className="access-tip"><strong>Students</strong> use the school-issued student code. <strong>Parents</strong> use the guardian email. Each account has its own password.</p><label>Email or student login code<input type="text" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>{error && <p className="form-error">{error}</p>}<button className="primary" style={brand?{background:brand.palette.primary,color:"white"}:undefined} disabled={loading}>{loading ? 'Please wait...' : 'Sign in'}</button></form></div>;
}

function PasswordChangeWorkspace({ user, onChanged }: { user: SessionUser; onChanged: () => void }) {
  const home = homeFor(user);
  const portal = home === '/student' ? 'Student portal' : home === '/family/welfare' ? 'Parent portal' : 'School portal';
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

  return <main className="auth-page"><form className="login-panel" onSubmit={submit}><small>{portal} · {user.firstName} {user.lastName}</small><h2>Set a new password</h2><p>Your temporary password must be changed before you can use the portal.</p><label>Temporary or current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label><label>New password<input type="password" minLength={8} autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required /></label><label>Confirm new password<input type="password" minLength={8} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="primary" disabled={saving}>{saving ? 'Saving...' : 'Change password'}</button><button type="button" disabled={saving} onClick={()=>{disconnectPush(); localStorage.removeItem('sapienza.token');window.location.replace('/login')}}>Wrong account? Sign out</button></form></main>;
}

function ProtectedRoute({ user, roles, schoolLogo, authReady }: { user: SessionUser | null; roles?: string[]; schoolLogo: SchoolLogo | null; authReady: boolean }) { if (!authReady) return <p className="auth-restoring" role="status">Restoring your session...</p>; if (!user) return <Navigate to="/login" replace />; if (roles && !roles.some((role) => roleNames(user).includes(role))) return <Navigate to={homeFor(user)} replace />; return <AuthenticatedLayout user={user} schoolLogo={schoolLogo} />; }
function PermissionRoute({ user, permission, schoolLogo, authReady }: { user: SessionUser | null; permission: string | string[]; schoolLogo: SchoolLogo | null; authReady: boolean }) { if (!authReady) return <p className="auth-restoring" role="status">Restoring your session...</p>; if (!user) return <Navigate to="/login" replace />; const required = Array.isArray(permission) ? permission : [permission]; if (!required.some((item) => permissionNames(user).includes(item))) return <Navigate to={homeFor(user)} replace />; return <AuthenticatedLayout user={user} schoolLogo={schoolLogo} />; }
function PermissionGate({ user, permission }: { user: SessionUser | null; permission: string | string[] }) { if (!user) return <Navigate to="/login" replace />; const required = Array.isArray(permission) ? permission : [permission]; if (!required.some((item) => permissionNames(user).includes(item))) return <Navigate to={homeFor(user)} replace />; return <Outlet />; }
function AuthenticatedLayout({ user, schoolLogo }: { user: SessionUser; schoolLogo: SchoolLogo | null }) {
  const settings = useContext(SchoolSettingsContext);
  const officeModeState = useContext(OfficeModeContext);
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => { if(location.state?.setup && location.hash === "#add-staff") document.getElementById("add-staff")?.scrollIntoView(); }, [location]);
  const [mobile,setMobile]=useState(()=>window.matchMedia('(max-width: 700px)').matches)
  const [menuOpen, setMenuOpen] = useState(!mobile);
  const [helpSlot,setHelpSlot]=useState<HTMLDivElement|null>(null)
  useEffect(()=>{
    const query=window.matchMedia('(max-width: 700px)')
    const resize=()=>{setMobile(query.matches);setMenuOpen(!query.matches)}
    query.addEventListener('change',resize)
    return ()=>query.removeEventListener('change',resize)
  },[])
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
    ? [['Dashboard', '/admin'], ...(!user.officeMode && permissions.includes('content:manage') ? [['School branding','/admin/branding']] : []), ...(!user.officeMode && permissions.includes('users:manage') ? [['School setup','/admin/setup']] : []), ...(canReadAcademics ? [['Student profiles', '/admin/student-profiles']] : []), ...(canEnrollStudents ? [['Student enrollment', '/admin/students']] : []), ...(canUseSpreadsheetCenter(permissions) ? [['Spreadsheet Center', '/admin/imports']] : []), ...(permissions.includes('users:read') ? [['Registers', '/admin/registers'], ['Staff contacts', '/admin/staff-contacts'], ['Users & roles', '/admin/users'], ...(!user.officeMode && permissions.includes('users:manage') ? [['Data management','/admin/data-management']] : [])] : []), ...(permissions.includes('audit:read') ? [['Audit trail', '/admin/audit-logs']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/admin/report-cards']] : []), ...(permissions.includes('records:read') ? [['Class Attendance', '/admin/attendance']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/admin/attendance-notifications']] : []), ...(permissions.includes('welfare:health:read') || permissions.includes('welfare:health:manage') ? [['Health & sickbay', '/admin/welfare/health']] : []), ...(permissions.includes('welfare:conduct:read') || permissions.includes('welfare:conduct:manage') ? [['Conduct & commendations', '/admin/welfare/conduct']] : []), ...(permissions.includes('staff:clock:manage') ? [['Staff clock settings', '/admin/staff-clock-settings']] : []), ...(canManageAcademics ? [['Academics', '/admin/academics']] : []), ...(permissions.includes('finance:read') || permissions.includes('finance:manage') ? [['Finance', '/admin/finance']] : []), ...(!user.officeMode && permissions.includes('finance:manage') ? [['Remittances','/admin/finance/remittances']] : []), ...(roles.includes('super_admin') ? [['School bank details', '/admin/finance/bank-account']] : []), ...(permissions.includes('finance:gating:manage') ? [['Result clearance', '/admin/finance/gating']] : []), ...(permissions.includes('reports:read') ? [['Reports', '/admin/reports']] : [])]
    : bursar ? [['Dashboard', '/bursar'], ...(permissions.includes('finance:read') || permissions.includes('finance:manage') ? [['Finance overview','/bursar/overview'], ['Fee structures', '/bursar/fees'], ['Invoices', '/bursar/invoices'], ['Payments', '/bursar/payments'], ['Fee newsletter', '/bursar/newsletter']] : [])]
      : registrar ? [['Dashboard', '/registrar'], ['Students', '/registrar/students'], ['Staff', '/registrar/staff'], ['Academic setup', '/registrar/classes'], ['Academic records', '/registrar/records']]
        : staff ? [['Dashboard', '/staff'], ...(permissions.includes('records:read') ? [['Mark attendance', '/staff/attendance'], ['Attendance overview', '/staff/attendance-command'], ['Assignments', '/staff/assignments'], ['Grades', '/staff/grades']] : []), ...(permissions.includes('finance:invoice:submit') ? [['Student invoices', '/staff/finance/invoices']] : []), ...(permissions.includes('attendance:notifications:manage') ? [['Absence notifications', '/staff/attendance-notifications']] : []), ...(permissions.includes('records:publish') ? [['Report cards', '/staff/report-cards']] : []), ...(permissions.includes('cbt:read') ? [['CBT', '/staff/cbt']] : [])]
        : roles.includes('parent') ? [['Family dashboard', '/family/welfare'], ['Fees', '/family/fees']]
          : [['Dashboard', '/student'], ['Academic records', '/student/records'], ['Assignments', '/student/assignments'], ['CBT', '/student/cbt'], ['Fees', '/student/fees']];
  const registerLink = canEnrollStudents && !registrar && !admin ? [['Student register', '/staff/students']] : [];
  const admissionsLink = permissions.includes('admissions:manage') ? [['Admissions inquiries', admin ? '/admin/admissions' : '/staff/admissions']] : [];
  const guardianLink = permissions.includes('guardians:manage') ? [['Guardian contacts', admin ? '/admin/guardians' : registrar ? '/registrar/guardians' : '/staff/guardians']] : [];
  const navigationLinks = [...links,
    ...(admin && permissions.includes('cbt:manage')?[['CBT & question bank','/admin/cbt']]:[]),
    ...(!admin&&!registrar&&!bursar&&permissions.includes('welfare:health:read')?[['Health log','/staff/welfare/health']]:[]),
    ...(!admin&&!registrar&&!bursar&&permissions.includes('welfare:conduct:read')?[['Conduct & commendations','/staff/welfare/conduct']]:[]),
    ...(!user.officeMode&&(admin||roles.includes('head_teacher'))?[['Timetable reviews','/timetable-reviews']]:[]), ...(!user.officeMode?[['Notifications','/notifications']]:[]), ['School calendar','/calendar'], ...(!user.officeMode && roles.some(role=>['teacher','student','parent'].includes(role)) ? [['Weekly timetable','/timetable']] : []), ...registerLink, ...admissionsLink, ...guardianLink, ...(roles.includes('parent') || roles.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role)) ? [['Contact details', '/account/contact']] : []), ['Support desk', '/support'], ...(roles.includes('student') ? [['Student welfare', '/student/welfare']] : []), ...(permissions.includes('inventory:read') || permissions.includes('inventory:manage') ? [['Inventory', '/operations/inventory']] : []), ...(permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage') ? [['Maintenance', '/operations/maintenance']] : []), ...(permissions.includes('staff:clock') ? [['My time clock', '/operations/time-clock']] : []), ...(permissions.includes('staff:attendance:read') ? [['Staff clock-in log', '/operations/staff-attendance']] : []), ...(canManageAcademics && !admin && !registrar ? [['Academic setup', '/academic-setup']] : []), ...(canManageSchoolContent ? [['Content & media', '/content-management']] : [])];
  if (user.mustChangePassword) return <PasswordChangeWorkspace user={user} onChanged={() => {
    if (admin && permissions.includes('users:manage') && !user.officeMode) {
      window.location.replace('/admin/setup');
    } else window.location.replace(homeFor(user));
  }} />;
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
    super_admin: 'School Owner',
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
  const navGroups: Array<[string, string[]]> = [
    ['Daily', ['/admin','/notifications','/admin/setup','/admin/attendance','/admin/finance','/admin/reports']],
    ['Students & families', ['/admin/student-profiles','/admin/students','/admin/admissions','/admin/guardians']],
    ['Staff & registers', ['/admin/staff-contacts','/admin/registers','/operations/staff-attendance','/operations/time-clock']],
    ['Academics', ['/admin/academics','/admin/cbt','/timetable-reviews','/calendar','/admin/report-cards','/admin/attendance-notifications']],
    ['Student welfare', ['/admin/welfare/health','/admin/welfare/conduct']],
    ['Operations', ['/operations/inventory','/operations/maintenance','/support','/content-management']],
    ['Administration', ['/admin/branding','/admin/users','/admin/data-management','/admin/imports','/admin/audit-logs','/admin/staff-clock-settings','/admin/finance/remittances','/admin/finance/bank-account','/admin/finance/gating']]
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
  const dashboard = ["/admin","/student","/staff","/bursar","/registrar","/family/welfare"].includes(location.pathname.replace(/\/+$/, ""))
  const adminHome = dashboard && admin && location.pathname.replace(/\/+$/, '')==='/admin'
  const homeView = ['#reports','#tools'].includes(location.hash) ? location.hash.slice(1) : 'today'
  const [showSearch,toggleSearch]=useState(false)
  const permittedGroups=admin ? adminNavGroups : portalMenu(roles,navigationLinks)
  return <main className={`portal-shell${menuOpen ? '' : ' nav-collapsed'}`}>
    <aside id="portal-navigation" className="admin-rail">
      <div className="sidebar-top">
        <Link className="brand" to="/">
          {schoolLogo ? <img className="portal-brand-logo" src={schoolLogo.url} alt={schoolLogo.altText} /> : <span className="portal-brand-mark" aria-hidden="true">{settings.schoolName.slice(0, 1).toUpperCase()}</span>}
          <span className="portal-brand-copy"><strong>{settings.schoolName}</strong><span>{settings.tagline}</span></span>
        </Link>
        <button className="sidebar-toggle" type="button" aria-label={menuOpen ? 'Close sidebar' : 'Open sidebar'} aria-expanded={menuOpen} aria-controls="portal-navigation" title={menuOpen ? 'Close sidebar' : 'Open sidebar'} onClick={() => setMenuOpen((open) => !open)}><span aria-hidden="true">{menuOpen ? '×' : '☰'}</span></button>
      </div>
      {!admin && <small className="portal-role">{bursar ? 'FINANCE OFFICE' : registrar ? 'REGISTRAR OFFICE' : roles.includes('secretary') ? 'SECRETARY OFFICE' : roles.includes('head_teacher') ? 'HEAD TEACHER' : roles.includes('school_nurse') ? 'SCHOOL NURSE' : roles.includes('pta_executive') ? 'PTA EXECUTIVE' : staff ? 'TEACHER PORTAL' : roles.includes('parent') ? 'PARENT PORTAL' : 'STUDENT PORTAL'}</small>}
      <AdminMenu groups={permittedGroups}
        expanded={menuOpen} setExpanded={setMenuOpen} key={location.pathname + user.officeMode} />
      {menuOpen && <InstallApp />}
      <button className="signout" aria-label="Sign out" title="Sign out" onClick={() => { disconnectPush(); localStorage.removeItem('sapienza.token'); officeModeState.setMode(''); navigate('/'); }}>Sign out</button>
    </aside>
    {menuOpen && mobile && <button className="portal-nav-backdrop" type="button" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <section className="portal-content" data-dashboard={dashboard || undefined} data-admin-home={adminHome?homeView:undefined}>
      <header className="portal-page-header">
        <div className="portal-header-top">
          {!menuOpen && <button className="menu-toggle" type="button" aria-label="Open sidebar" aria-expanded={false} aria-controls="portal-navigation" onClick={() => setMenuOpen(true)}><span aria-hidden="true">☰</span></button>}
          {admin ? <div className="portal-breadcrumb"><span>{settings.schoolName}</span><strong>ADMINISTRATOR</strong><b>/</b><strong>{pageTitle.toUpperCase()}</strong></div>
            : <small>{user.firstName} {user.lastName}</small>}
          {mobile && dashboard && admin && (canReadAcademics || canReadUsers) && <button type="button" className="dash-search" aria-label="Search school" aria-expanded={showSearch} onClick={()=>{
            toggleSearch(!showSearch)
            if (!showSearch) requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.portal-search input')?.focus())
          }}><Icon name="Search"/></button>}
          {mobile && <div className="mobile-help-slot" ref={setHelpSlot}/>}
          <div className="portal-header-actions">
            {availableOfficeModes.length > 0 && <label className="portal-view-switch"><span className="portal-view-icon" aria-hidden="true">▦</span><span className="portal-view-copy"><small>WORKSPACE</small><strong>{user.officeMode ? `Previewing ${officeLabel(user.officeMode)}` : roles.includes('super_admin') ? 'School Owner access' : 'My access'}</strong></span><select aria-label="Switch workspace view" value={user.officeMode ?? ''} onChange={(event) => changeMode(event.target.value)}><option value="">{roles.includes('super_admin') ? 'My access · School Owner' : 'My access'}</option>{availableOfficeModes.map((mode) => <option key={mode} value={mode}>{officeLabel(mode)} dashboard</option>)}</select><span className="portal-view-chevron" aria-hidden="true">⌄</span></label>}
            {user.officeMode && <span className="office-preview-status" role="status">Read-only preview</span>}
            {admin && <>{(canReadAcademics || canReadUsers) && <div className="portal-search-wrap" data-expanded={showSearch} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSearchOpen(false); }}>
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
            {!user.officeMode && <InboxBell key={user.id}/>}
            <span className="header-avatar" title={`${user.firstName} ${user.lastName}`}>{user.firstName[0]}{user.lastName[0]}</span>
          </div>
        </div>
      </header>
      <fieldset className="portal-workspace-controls" disabled={Boolean(user.officeMode)}>
        {user.officeMode && <legend>Read-only office preview</legend>}
        {admin && location.state?.setup && <Link className="guide-return" to="/admin/setup">← Return to school setup</Link>}
        {adminHome && <>
          <div className="home-welcome">
            <small>{new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Africa/Lagos'}).format(new Date())}</small>
            <h1>{settings.schoolName || 'School dashboard'}</h1>
            <span>Welcome, {user.firstName}</span>
          </div>
          <nav className="home-sections" aria-label="Dashboard sections">
            {['Today','Reports','Tools'].map(label=><Link key={label} aria-current={homeView===label.toLowerCase()?'page':undefined} to={label==='Today'?'/admin':'/admin#'+label.toLowerCase()}>{label}</Link>)}
          </nav>
        </>}
        {((mobile && dashboard && !adminHome) || (adminHome && homeView==='today')) && <DashboardActions items={permittedGroups} payments={permissions.includes('finance:manage')}/>}
        {dashboard && !adminHome && <AcademicReminders key={user.id+location.pathname} />}
        {admin && !user.officeMode && permissions.includes("users:read") && <OfficeHelp userId={user.id} />}
        {location.pathname.replace(/\/$/,'')==='/student' && !user.officeMode && roles.includes('student') && <StudentFeeReminder key={user.id}/>}
        <Outlet />
        {adminHome && homeView==='today' && <>
          <AcademicReminders key={user.id+location.pathname}/>
          {!user.officeMode && permissions.includes('users:manage') && <SchoolSetup compact permissions={permissions}/>}
        </>}
      </fieldset>
    </section>
    {mobile && !menuOpen && <MobileNav groups={permittedGroups} openMenu={()=>{setMenuOpen(true);requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('#portal-navigation .sidebar-toggle')?.focus())}}/>}
    <HelpAssistant userId={user.id} slot={mobile?helpSlot:null} key={user.id+roles.join()} roles={roles} permissions={permissions}/>
  </main>;
}

type DashboardModule = [string, string, string, string];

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

function DashboardActions({items,payments}:{items:ReturnType<typeof portalMenu>,payments:boolean}) {
  const daily=items.find(([title])=>title==='Daily')?.[1] ?? []
  const allowed=new Map(items.flatMap(([,links])=>links.map(([name,path])=>[path,name] as const)))
  const admin=daily[0]?.[1]==='/admin'
  const paths=admin ? ['/admin/students','/admin/finance','/admin/attendance','/admin/report-cards','/admin/reports'] : daily.slice(1).map(([,path])=>path)
  const labels:Record<string,string>={'/admin/students':'Enrol','/admin/finance':payments?'Payments':'Finance','/admin/attendance':'Attendance','/admin/report-cards':'Results','/staff/attendance':'Register','/staff/attendance-command':'Attendance','/timetable':'Timetable','/academic-setup':'Setup'}
  const links=paths.filter(path=>allowed.has(path)&&path!=='/notifications').slice(0,4)
  if(!links.length)return null
  return <nav className="dash-actions" aria-label="Dashboard shortcuts">
    {links.map(path=><Link key={path} to={path==='/admin/finance' && payments ? path+'/payments' : path}>
      <Icon name={path==='/admin/students'?'Students':allowed.get(path)!}/>{labels[path]??allowed.get(path)}
    </Link>)}
  </nav>
}

function DashboardPage({ kind, permissions = [] }: { kind: 'student' | 'staff' | 'admin' | 'bursar' | 'registrar'; permissions?: string[] }) {
  const {hash}=useLocation()
  if (kind === 'admin') return <div className="dashboard-grid admin-dashboard-grid">
    <div className="dashboard-wide"><AdminInteractiveOverview key={permissions.join(",")} permissions={permissions} /></div>
    {hash==='#tools' && permissions.includes('staff:clock') && <details className="so-panel"><summary>My time clock</summary><MyStaffClockWorkspace compact /></details>}
  </div>;
  const copy = {
    student: ['My classroom', 'Submit assignments, take tests and follow your progress.'],
    staff: ['Keep the school moving forward.', 'Open the workspaces assigned to your role.'],
    bursar: ['Finance office workspace.', 'Manage school fees, invoices, and payment records.'],
    registrar: ['School records workspace.', 'Maintain student, staff, class, and academic records.'],
  }[kind];
  const moduleSets: Record<typeof kind, DashboardModule[]> = {
    student: [
      ['Assignments', '/student/assignments', 'CLASSWORK', 'Open tasks and submit your answers.'],
      ['CBT', '/student/cbt', 'TESTS', 'Take scheduled tests and review scores.'],
      ['Weekly timetable', '/timetable', 'LESSONS', 'See your classes for the week.'],
      ['Academic records', '/student/records', 'PROGRESS', 'Check grades and attendance.'],
      ['Student welfare', '/student/welfare', 'WELLBEING', 'Review health updates and conduct.'],
      ['Fees', '/student/fees', 'ACCOUNT', 'Review school fees and payments.'],
      ['Support desk', '/support', 'HELP', 'Ask the school for help.']
    ],
    staff: [['Mark attendance', '/staff/attendance', 'CLASSROOM', 'Open class registers and attendance.'], ['Assignments', '/staff/assignments', 'LEARNING', 'Manage learning tasks and submissions.'], ['Grades', '/staff/grades', 'RECORDS', 'Enter and review student grades.'], ['CBT', '/staff/cbt', 'ASSESSMENTS', 'Manage computer-based tests.']],
    bursar: [['Finance overview','/bursar/overview','FINANCE','Track collections and outstanding balances.'], ['Fee structures', '/bursar/fees', 'FINANCE', 'Configure approved school fees.'], ['Invoices', '/bursar/invoices', 'ACCOUNTS', 'Create and review student invoices.'], ['Payments', '/bursar/payments', 'RECONCILIATION', 'Review receipts and payment status.'], ['Inventory', '/operations/inventory', 'ASSETS', 'Track school assets and supplies.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Submit and follow repair requests.']],
    registrar: [['Students', '/registrar/students', 'ENROLMENT', 'Maintain student records.'], ['Staff', '/registrar/staff', 'PEOPLE', 'Maintain staff profiles.'], ['Academic setup', '/registrar/classes', 'ACADEMICS', 'Review classes and assignments.'], ['Academic records', '/registrar/records', 'RECORDS', 'Manage school academic records.'], ['Maintenance', '/operations/maintenance', 'FACILITIES', 'Submit and follow repair requests.']],
  };
  const modules = kind === 'bursar'
    ? moduleSets.bursar.filter(([, path]) => path.startsWith('/bursar/')
      ? permissions.includes('finance:read') || permissions.includes('finance:manage')
      : path === '/operations/inventory'
        ? permissions.includes('inventory:read') || permissions.includes('inventory:manage')
        : permissions.includes('maintenance:submit') || permissions.includes('maintenance:manage'))
    : kind === 'staff'
    ? [
      ...(permissions.includes('academics:manage') ? [
        ['Academic setup','/academic-setup','ACADEMICS','Review sessions, subjects, teaching assignments and the weekly timetable.'] as DashboardModule,
        ['Classes & arms','/academic-setup#classes','CLASSES','Open the school session and manage classes and arms.'] as DashboardModule] : []),
      ...(permissions.includes('admissions:manage') ? [['Admissions inquiries','/staff/admissions','ADMISSIONS','Review applications and record follow-ups.'] as DashboardModule] : []),
      ...(permissions.includes('guardians:manage') ? [['Guardian contacts','/staff/guardians','FAMILIES','Link parent accounts to students.'] as DashboardModule] : []),
      ...(permissions.includes('records:read') ? [['Attendance overview','/staff/attendance-command','ATTENDANCE','Check progress and follow up on absences.'] as DashboardModule] : []),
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
  return <div className="dashboard-grid"><article className="dashboard-lead"><small>{kind === 'student' ? 'STUDENT PORTAL' : 'OVERVIEW'}</small><h2>{copy[0]}</h2><p>{copy[1]}</p></article>{kind !== 'student' && permissions.includes('staff:clock') && <div className="dashboard-wide"><MyStaffClockWorkspace compact /></div>}{modules.map(([label, path, category, description]) => <Link className="dashboard-tile" key={path} to={path}><small>{category}</small><h3>{label}</h3><p>{description}</p><span className="tile-arrow" aria-hidden="true">→</span></Link>)}</div>;
}
function PlaceholderPage() { const location = useLocation(); const segments = location.pathname.split('/').filter(Boolean); const title = segments[segments.length - 1]?.replace(/-/g, ' ') ?? 'Workspace'; return <div className="empty-state"><small>WORKSPACE</small><h2>{title.replace(/\b\w/g, (letter) => letter.toUpperCase())}</h2><p className="muted">This module is connected to your role. Live records and actions will appear here as the module is configured.</p></div>; }

export function App() {
  const { pathname } = useLocation();
  const platform = ['/', '/app', '/login', '/platform'].includes(pathname.toLowerCase().replace(/[/]+$/, '') || '/');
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
    if(localStorage.getItem('sms.push.endpoint')) disconnectPush();
    localStorage.removeItem('sapienza.officeMode');
    setOfficeMode('');
    setUser({ ...nextUser, officeMode: undefined });
  };

  useEffect(() => {
    if (platform) return;
    let active = true;
    currentSchoolSettings().then(({ settings: nextSettings }) => active && setSettings(nextSettings)).catch(() => undefined);
    publicMedia().then(({ media }) => active && setSchoolLogo(media.find((asset) => asset.key === 'school.logo') ?? null)).catch(() => undefined);
    return () => { active = false; };
  }, [platform]);
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (!e.key || e.key === 'sapienza.token') window.location.reload();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (platform) {
      document.querySelector('#school-favicon')?.remove();
      return;
    }
    if (!schoolLogo) { document.querySelector('#school-favicon')?.remove(); return; }
    let favicon = document.querySelector<HTMLLinkElement>('link#school-favicon');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.id = 'school-favicon';
      favicon.rel = 'icon';
      favicon.sizes = 'any';
      document.head.append(favicon);
    }
    favicon.href = schoolLogo.url;
  }, [schoolLogo, platform]);

  useEffect(() => {
    const root = document.documentElement;
    if (platform) {
      document.title = 'Marthington SMS | School Management System';
      delete root.dataset.schoolTheme;
      for (const key of Object.keys(settings.palette)) root.style.removeProperty('--color-' + key);
      return;
    }
    document.title = `${settings.schoolName} | School Portal`;
    root.dataset.schoolTheme = settings.themePreset;
    root.style.setProperty('--color-primary', settings.palette.primary);
    root.style.setProperty('--color-secondary', settings.palette.secondary);
    root.style.setProperty('--color-accent', settings.palette.accent);
    root.style.setProperty('--color-background', settings.palette.background);
    root.style.setProperty('--color-text', settings.palette.text);
    root.style.setProperty('--color-muted', settings.palette.muted);
  }, [settings, platform]);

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
      disconnectPush(); localStorage.removeItem('sapienza.token');
      setUser(null);
    }).finally(() => {
      if (active) setAuthReady(true);
    });
    return () => { active = false; };
  }, []);

  return <OfficeModeContext.Provider value={{ mode: officeMode, setMode: changeOfficeMode }}><SchoolSettingsContext.Provider value={settings}><Routes>
    <Route path="/app" element={authReady ? <Navigate replace to={user ? homeFor(user) : '/login'} /> : <p role="status">Opening Marthington SMS…</p>} />
    <Route path="/platform" element={<Owner />} />
    <Route element={<Platform destination={user ? homeFor(user) : '/login'} />}>
      <Route path="/" element={null} />
      <Route path="/login" element={<AuthPage onAuthenticated={acceptAuthenticatedUser} />} />
    </Route>
    <Route element={<PublicLayout user={user} settings={settings} schoolLogo={schoolLogo} onLogout={() => { disconnectPush(); localStorage.removeItem('sapienza.token'); localStorage.removeItem('sapienza.officeMode'); setOfficeMode(''); setUser(null); }} />}>
      <Route path="/school" element={<Landing user={user} settings={settings} />} />
      <Route path="/explore" element={<ExploreDirectory />} />
      <Route path="/explore/:slug" element={<ExplorePage />} />
      <Route path="/alumni" element={<AlumniPage />} />
      <Route path="/admissions" element={<PublicAdmissionsPage />} />

      <Route path="/register" element={<Navigate to="/login" replace />} />
    </Route>
    <Route element={<ProtectedRoute user={user} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/notifications" element={user?.officeMode ? <Navigate to="/" replace /> : <NotificationCentre permissions={permissionNames(user)} roles={roleNames(user)} records={permissionNames(user).includes('records:read')} key={user?.id} manage={permissionNames(user).includes('content:manage')} />} />
      <Route path="/calendar" element={<SchoolCalendar />} />
      <Route path="/timetable-reviews" element={<TimetableReviews />} />
      <Route path="/timetable" element={<PublishedTimetable school={settings.schoolName} />} />
      <Route path="/support" element={<SupportDesk user={{ ...user!, roles: activeRoles(user) }} />} />
      <Route path="/account/contact" element={<ContactProfileWorkspace />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['parent']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/family/welfare" element={<><ParentHome /><StudentWelfareWorkspace view="family" /></>} />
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
      <Route path="/student/welfare" element={<StudentWelfareWorkspace student view="family" />} />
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
        <Route path="/bursar/overview" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="overview" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/fees" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="fees" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/newsletter" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="newsletter" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/invoices" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="invoices" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/bursar/payments" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="payments" {...getFinancePermissions(permissionNames(user))} />} />
      </Route>
      <Route path="/bursar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['registrar']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route path="/registrar" element={<DashboardPage kind="registrar" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission="guardians:manage" />}>
        <Route path="/registrar/guardians" element={<GuardianContactsWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route path="/registrar/students" element={<StudentEnrollmentPage />} />
      <Route path="/registrar/staff" element={<RegistrarStaffPage />} />
      <Route path="/registrar/classes" element={<AcademicSetupPage />} />
      <Route path="/registrar/records" element={<RegistrarRecordsPage />} />
      <Route path="/registrar/*" element={<PlaceholderPage />} />
    </Route>
    <Route element={<ProtectedRoute user={user} roles={['admin', 'super_admin']} schoolLogo={schoolLogo} authReady={authReady} />}>
      <Route element={<PermissionGate user={user} permission="cbt:manage" />}>
        <Route path="/admin/cbt" element={<CbtWorkspace user={{ ...user!, roles: activeRoles(user) }} />} />
      </Route>
      <Route element={<PermissionGate user={user} permission="content:manage" />}>
        <Route path="/admin/branding" element={user?.officeMode?<Navigate to="/admin" replace/>:<Branding apply={(next,logo)=>{setSettings(next);setSchoolLogo(logo)}}/>}/>
      </Route>
      <Route path="/admin" element={<DashboardPage kind="admin" permissions={permissionNames(user)} />} />
      <Route element={<PermissionGate user={user} permission="users:manage" />}>
        <Route path="/admin/setup" element={user?.officeMode ? <Navigate to="/admin" replace/> : <SchoolSetup permissions={permissionNames(user)} onSave={({schoolName,tagline})=>setSettings(current=>({...current,schoolName,tagline}))}/>} />
      </Route>
      <Route element={<PermissionGate user={user} permission="users:manage" />}><Route path="/admin/data-management" element={<DataManagement />} /></Route>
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
        <Route path="/admin/finance" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="overview" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/overview" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="overview" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/fees" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="fees" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/newsletter" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="newsletter" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/invoices" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="invoices" {...getFinancePermissions(permissionNames(user))} />} />
        <Route path="/admin/finance/payments" element={<BursarFinancePage direct={!user?.officeMode && roleNames(user).includes('super_admin')} view="payments" {...getFinancePermissions(permissionNames(user))} />} />
        {!user?.officeMode && permissionNames(user).includes('finance:manage') && <Route path="/admin/finance/remittances" element={<section className="bursar-workspace"><FinanceTabs base="/admin/finance" view="remittances" manage search=""/><Remittances /></section>} />}
      </Route>
      {roleNames(user).includes('super_admin') && <Route path="/admin/finance/bank-account" element={<SchoolBankAccountSettings settings={settings} onSettingsChange={setSettings} />} />}
      <Route element={<PermissionGate user={user} permission="reports:read" />}>
        <Route path="/admin/reports" element={<ReportsWorkspace />} />
      </Route>
      <Route path="/admin/*" element={<PlaceholderPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></SchoolSettingsContext.Provider></OfficeModeContext.Provider>; }
