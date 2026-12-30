import { checkParentColumns } from './roster-checks';
import {ReviewTools,RosterReport,skipped,type Outcome} from './RosterReview';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { createParentAccount, createStaffAccount, createStaffProfile, managedStaffProfiles, managedUsers, resetUserPassword, updateUserStatus, type ManagedUser, type StaffRecord, type StaffRoleName } from './api';
import { downloadCsv } from './csv-utils';
import { generateTemporaryPassword } from './temporary-password';
import { downloadRosterWorkbook, readRosterFile } from './roster-workbooks';
import { buildStaffImportPreview, type StaffImportRow } from './staff-import-validation';
import './user-role-management.css';
import './staff-account.css';
import './roster-details.css';

type ParentImportRow = { rowNumber: number; firstName: string; lastName: string; email: string; issues: string[] };

export function UserRoleManagement({ canManageUsers }: { canManageUsers: boolean }) {
  const location = useLocation();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [issuedCredential, setIssuedCredential] = useState<{ name: string; loginCode: string; password: string } | null>(null);
  const [staffImporting, setStaffImporting] = useState(false);
  const [staffImportPreview, setStaffImportPreview] = useState<StaffImportRow[] | null>(null);
  const [staffImportReport,setStaffImportReport]=useState<Outcome[]>([]);
  const [flagged,filterRows]=useState(false);
  const [progress,advance]=useState<number|null>(null);
  const [parentImportPreview, setParentImportPreview] = useState<ParentImportRow[] | null>(null);
  const [parentImportReport, setParentImportReport] = useState<string[]>([]);
  const [credentialCopied, setCredentialCopied] = useState(false);
  const [profileDraft, setProfileDraft] = useState<{ userId: string; jobTitle: string; department: string; hireDate: string; phoneNumber: string; nationalId: string } | null>(null);
  const [staffDraft, setStaffDraft] = useState({ firstName: '', lastName: '', email: '', password: '', roleName: 'teacher' as StaffRoleName, jobTitle: '', department: '', hireDate: '', phoneNumber: '', nationalId: '' });
  const [roleFilter, setRoleFilter] = useState('all');
  const [accountQuery, setAccountQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'role'>('name');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [userData, staffData] = await Promise.all([managedUsers(), managedStaffProfiles()]);
      setUsers(userData.users);
      setStaffProfiles(staffData.staff);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load user roles');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!['#staff-import', '#parent-import', '#add-staff'].includes(location.hash)) return;
    const targetId = location.hash.slice(1);
    window.setTimeout(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  }, [location.hash]);

  async function saveStaffProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!canManageUsers || !profileDraft) return;
    setSavingId(profileDraft.userId);
    setError('');
    setNotice('');
    try {
      const result = await createStaffProfile({
        userId: profileDraft.userId,
        jobTitle: profileDraft.jobTitle,
        ...(profileDraft.department ? { department: profileDraft.department } : {}),
        ...(profileDraft.hireDate ? { hireDate: profileDraft.hireDate } : {}),
        ...(profileDraft.phoneNumber ? { phoneNumber: profileDraft.phoneNumber } : {}),
        ...(profileDraft.nationalId ? { nationalId: profileDraft.nationalId } : {})
      });
      setNotice(`Staff profile created. School login code: ${result.loginCode}. Save the teacher role to complete class assignment eligibility.`);
      setProfileDraft(null);
      await load();
    } catch (profileError) {
      setError(profileError instanceof Error ? profileError.message : 'Unable to create staff profile');
    } finally {
      setSavingId('');
    }
  }

  async function createStaff(event: React.FormEvent) {
    event.preventDefault();
    if (!canManageUsers) return;
    setCreatingStaff(true);
    setError('');
    setNotice('');
    setIssuedCredential(null);
    setCredentialCopied(false);
    try {
      const result = await createStaffAccount({ ...staffDraft, ...(staffDraft.department ? {} : { department: undefined }), ...(staffDraft.hireDate ? {} : { hireDate: undefined }), ...(staffDraft.phoneNumber ? {} : { phoneNumber: undefined }), ...(staffDraft.nationalId ? {} : { nationalId: undefined }) });
      setIssuedCredential({ name: `${staffDraft.firstName} ${staffDraft.lastName}`, loginCode: result.user.loginCode, password: staffDraft.password });
      setNotice(`Staff account created for ${staffDraft.firstName} ${staffDraft.lastName}. Their school code and password are shown once below.`);
      setStaffDraft({ firstName: '', lastName: '', email: '', password: '', roleName: 'teacher', jobTitle: '', department: '', hireDate: '', phoneNumber: '', nationalId: '' });
      await load();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Unable to create staff account');
    } finally {
      setCreatingStaff(false);
    }
  }

  async function importStaff(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canManageUsers) return;
    setStaffImporting(true);
    setError('');
    setNotice('');
    setCredentialCopied(false);
    setIssuedCredential(null);
    setStaffImportPreview(null);
    filterRows(false);
    try {
      const { headers, rows, rowNumbers } = await readRosterFile(file);
      setStaffImportPreview(buildStaffImportPreview(headers, rows, rowNumbers, users.map((user) => user.email)));
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import staff accounts');
    } finally {
      setStaffImporting(false);
    }
  }

  async function commitStaffImport() {
    if (!canManageUsers || !staffImportPreview) return;
    const validRows = staffImportPreview.filter((row): row is StaffImportRow & { roleName: StaffRoleName } => row.issues.length === 0 && row.roleName !== '');
    if (!validRows.length) return;
    if(!window.confirm(`Create ${validRows.length} staff accounts and skip ${staffImportPreview.length-validRows.length} rows? Check the roles and keep the downloaded credentials private.`))return;
    const outcomes=skipped(staffImportPreview);
    advance(0);
    setStaffImporting(true);
    setError('');
    setNotice('');
    setStaffImportReport([]);
    const credentials: string[][] = [['firstName', 'lastName', 'email', 'staffCode', 'role', 'password']];
    const failures = staffImportPreview.filter((row) => row.issues.length > 0)
      .map((row) => `Row ${row.rowNumber}: ${row.issues.join(' ')}`);
    try {
      for (const row of validRows) {
        const password = generateTemporaryPassword();
        try {
          const result = await createStaffAccount({
            firstName: row.firstName,
            lastName: row.lastName,
            email: row.email,
            password,
            roleName: row.roleName,
            jobTitle: row.jobTitle,
            ...(row.department ? { department: row.department } : {}),
            ...(row.hireDate ? { hireDate: row.hireDate } : {}),
            ...(row.phoneNumber ? { phoneNumber: row.phoneNumber } : {}),
            ...(row.nationalId ? { nationalId: row.nationalId } : {})
          });
          credentials.push([row.firstName, row.lastName, row.email, result.user.loginCode, row.roleName, password]);
          outcomes.push({rowNumber:row.rowNumber,status:'Created',detail:row.roleName});
        } catch (importError) {
          const detail=importError instanceof Error?importError.message:'Unable to create staff account';
          failures.push(`Row ${row.rowNumber}: ${detail}`);
          outcomes.push({rowNumber:row.rowNumber,status:'Check',detail});
        } finally {advance(n=>(n??0)+1);}
      }
      let credentialDownloadError = '';
      if (credentials.length > 1) {
        try {
          downloadCsv('staff-credentials.csv', credentials);
        } catch (downloadError) {
          credentialDownloadError = downloadError instanceof Error ? downloadError.message : 'Unable to download staff credentials';
        }
      }
      const createdCount = credentials.length - 1;
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setStaffImportReport(outcomes);
      setStaffImportPreview(null);
      await load();
      setNotice(`${createdCount} staff account${createdCount === 1 ? '' : 's'} created.${createdCount ? credentialDownloadError ? ` Credentials could not be downloaded: ${credentialDownloadError}` : ' Credentials downloaded; store and share them securely.' : ''}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to complete staff import');
    } finally {
      advance(null);
      setStaffImporting(false);
    }
  }

  async function importParents(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canManageUsers) return;
    setStaffImporting(true);
    setError('');
    setNotice('');
    setIssuedCredential(null);
    setCredentialCopied(false);
    setParentImportPreview(null);
    setParentImportReport([]);
    try {
      const { headers, rows, rowNumbers } = await readRosterFile(file);
      checkParentColumns(headers, rows);
      const requiredHeaders = ['firstname', 'lastname', 'email'];
      const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
      if (missingHeaders.length) throw new Error(`Missing required roster columns: ${missingHeaders.join(', ')}`);
      if (!rows.length) throw new Error('The roster workbook has no parent or guardian rows');
      if (rows.length > 100) throw new Error('Import up to 100 parent or guardian accounts at a time');
      const records = rows.map((values) => Object.fromEntries(headers.map((header, column) => [header, (values[column] ?? '').trim()])));
      const emailCounts = new Map<string, number>();
      records.forEach((row) => {
        const email = (row.email ?? '').toLowerCase();
        if (email) emailCounts.set(email, (emailCounts.get(email) ?? 0) + 1);
      });
      const existingEmails = new Set(users.map((user) => user.email.toLowerCase()));
      setParentImportPreview(records.map((row, index) => {
        const email = (row.email ?? '').toLowerCase();
        const issues: string[] = [];
        if (!row.firstname || !row.lastname || !email) issues.push('First name, last name, and email are required.');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) issues.push('Enter a valid email address.');
        if (email && (emailCounts.get(email) ?? 0) > 1) issues.push('This email appears more than once in the file.');
        if (email && existingEmails.has(email)) issues.push('An account with this email already exists.');
        return { rowNumber: rowNumbers[index] ?? index + 2, firstName: row.firstname ?? '', lastName: row.lastname ?? '', email, issues };
      }));
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to prepare parent account import');
    } finally {
      setStaffImporting(false);
    }
  }

  async function commitParentImport() {
    if (!canManageUsers || !parentImportPreview) return;
    const validRows = parentImportPreview.filter((row) => row.issues.length === 0);
    if (!validRows.length) return;
    setStaffImporting(true);
    setError('');
    setNotice('');
    setParentImportReport([]);
    const credentials: string[][] = [['firstName', 'lastName', 'email', 'temporaryPassword']];
    const failures = parentImportPreview.flatMap((row) => row.issues.map((issue) => `Row ${row.rowNumber}: ${issue}`));
    try {
      for (const row of validRows) {
        const password = generateTemporaryPassword();
        try {
          await createParentAccount({ firstName: row.firstName, lastName: row.lastName, email: row.email, password });
          credentials.push([row.firstName, row.lastName, row.email, password]);
        } catch (importError) {
          failures.push(`Row ${row.rowNumber}: ${importError instanceof Error ? importError.message : 'Unable to create parent account'}`);
        }
      }

      let credentialDownloadError = '';
      if (credentials.length > 1) {
        try { downloadCsv('parent-temporary-credentials.csv', credentials); }
        catch (downloadError) { credentialDownloadError = downloadError instanceof Error ? downloadError.message : 'Unable to download parent credentials'; }
      }
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setParentImportReport(failures);
      setParentImportPreview(null);
      setNotice(`${credentials.length - 1} parent or guardian account${credentials.length === 2 ? '' : 's'} created.${credentials.length > 1 && !credentialDownloadError ? ' Temporary credentials downloaded; link accounts to students in Guardian contacts.' : ''}${credentialDownloadError ? ` Credentials could not be downloaded: ${credentialDownloadError}` : ''}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
      await load();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import parent accounts');
    } finally {
      setStaffImporting(false);
    }
  }

  async function resetPassword(user: ManagedUser) {
    if (!canManageUsers) return;
    const password = generateTemporaryPassword();
    setSavingId(user._id);
    setError('');
    setNotice('');
    setIssuedCredential(null);
    setCredentialCopied(false);
    try {
      await resetUserPassword(user._id, password);
      setIssuedCredential({ name: `${user.firstName} ${user.lastName}`, loginCode: user.loginCode ?? user.email, password });
      setNotice(`Password updated for ${user.firstName} ${user.lastName}. Their login ID and new password are shown once below.`);
      await load();
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Unable to reset password');
    } finally {
      setSavingId('');
    }
  }

  async function changeStatus(user: ManagedUser, status: ManagedUser['status']) {
    if (!canManageUsers) return;
    const action = status === 'archived' ? 'archive' : status === 'suspended' ? 'suspend' : 'reactivate';
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} ${user.firstName} ${user.lastName}'s account?`)) return;
    setSavingId(user._id);
    setError('');
    setNotice('');
    try {
      await updateUserStatus(user._id, status);
      setNotice(`Account ${status === 'active' ? 'reactivated' : status}.`);
      await load();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Unable to update account status');
    } finally {
      setSavingId('');
    }
  }

  const availableRoles = [...new Set(users.flatMap((user) => user.roleIds.map((role) => role.name)))].sort();
  const normalizedAccountQuery = accountQuery.trim().toLowerCase();
  const visibleUsers = users
    .filter((user) => roleFilter === 'all'
      || (roleFilter === 'pending' ? user.status !== 'active' : user.roleIds.some((role) => role.name === roleFilter)))
    .filter((user) => !normalizedAccountQuery || `${user.firstName} ${user.lastName} ${user.email} ${user.loginCode ?? ''}`.toLowerCase().includes(normalizedAccountQuery))
    .sort((first, second) => sortBy === 'name'
      ? `${first.lastName} ${first.firstName}`.localeCompare(`${second.lastName} ${second.firstName}`)
      : first.roleIds.map((role) => role.name).join(',').localeCompare(second.roleIds.map((role) => role.name).join(',')));
  const isStaffAccount = (user: ManagedUser) => user.roleIds.some((role) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive'].includes(role.name));
  const staffCount = users.filter(isStaffAccount).length;
  const activeStaffCount = users.filter((user) => user.status === 'active' && isStaffAccount(user)).length;
  const parentCount = users.filter((user) => user.roleIds.some((role) => role.name === 'parent')).length;
  const studentCount = users.filter((user) => user.roleIds.some((role) => role.name === 'student')).length;
  const activeCount = users.filter((user) => user.status === 'active').length;
  const inactiveCount = users.length - activeCount;
  const validImportCount = staffImportPreview?.filter((row) => row.issues.length === 0).length ?? 0;
  const validParentImportCount = parentImportPreview?.filter((row) => row.issues.length === 0).length ?? 0;

  return <section className="user-role-management">
    <div className="role-management-heading"><div><h2>Users &amp; Roles</h2><p>Manage user accounts, roles, permissions, and onboarding</p></div><nav className="role-management-actions" aria-label="User management actions">{canManageUsers && <><Link to="/admin/users#add-staff">Add Staff Member</Link><Link to="/admin/users#staff-import">Import staff</Link></>}<button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></nav></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="role-management-notice" role="status">{notice}</p>}
    {parentImportReport.length > 0 && <section className="staff-import-report" aria-label="Parent import errors"><h3>Parent rows needing attention</h3><ul>{parentImportReport.map((item) => <li key={item}>{item}</li>)}</ul></section>}
    {issuedCredential && <div className="temporary-credential" role="status"><strong>{issuedCredential.name} — sign-in details</strong><span>Login ID (school code or email)</span><code>{issuedCredential.loginCode}</code><span>Password</span><code>{issuedCredential.password}</code><button type="button" onClick={() => { void navigator.clipboard.writeText(`Login ID: ${issuedCredential.loginCode}\nPassword: ${issuedCredential.password}`).then(() => setCredentialCopied(true)).catch(() => setError('Unable to copy the credentials. Select and copy them manually.')); }}>{credentialCopied ? 'Copied' : 'Copy credentials'}</button><small>Share securely. This is the password they will use to sign in.</small></div>}
    <div className="role-kpi-grid" aria-label="Account summary">
      <article><small>Total Users</small><strong>{users.length}</strong><span>{activeCount} active · {inactiveCount} inactive</span><b aria-hidden="true">◎</b></article>
      <article><small>Staff Accounts</small><strong>{staffCount}</strong><span>{activeStaffCount} active · {staffCount - activeStaffCount} inactive</span><b aria-hidden="true">♙</b></article>
      <article><small>Parent Accounts</small><strong>{parentCount}</strong><span>Family access</span><b aria-hidden="true">♧</b></article>
      <article><small>Student Portal Users</small><strong>{studentCount}</strong><span>Portal accounts</span><b aria-hidden="true">◎</b></article>
    </div>
    {canManageUsers && <section className="staff-account-section" id="add-staff">
      <header><small>STAFF ACCOUNTS</small><h3>Add staff</h3></header>
      <form className="staff-account-form" onSubmit={createStaff}>
        <label>First name<input value={staffDraft.firstName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, firstName: event.target.value }))} required /></label>
        <label>Surname<input value={staffDraft.lastName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, lastName: event.target.value }))} required /></label>
        <label>Work email<input type="email" autoComplete="email" value={staffDraft.email} onChange={(event) => setStaffDraft((draft) => ({ ...draft, email: event.target.value }))} required /></label>
        <label>Phone number<input type="tel" autoComplete="tel" value={staffDraft.phoneNumber} onChange={(event) => setStaffDraft((draft) => ({ ...draft, phoneNumber: event.target.value }))} /></label>
        <label>National ID (optional)<input autoComplete="off" value={staffDraft.nationalId} onChange={(event) => setStaffDraft((draft) => ({ ...draft, nationalId: event.target.value }))} /><small>Encrypted at rest; visible only to School Owners and Administrators.</small></label>
        <label>Password<div className="temporary-password-control"><input type="text" autoComplete="new-password" value={staffDraft.password} onChange={(event) => setStaffDraft((draft) => ({ ...draft, password: event.target.value }))} required /><button type="button" onClick={() => { setCredentialCopied(false); setStaffDraft((draft) => ({ ...draft, password: generateTemporaryPassword() })); }}>Generate</button></div></label>
        <label>Role<select value={staffDraft.roleName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, roleName: event.target.value as StaffRoleName }))}><option value="teacher">Teacher</option><option value="bursar">Bursar</option><option value="registrar">Registrar</option><option value="secretary">Secretary</option><option value="head_teacher">Head Teacher</option><option value="school_nurse">School Nurse</option><option value="pta_executive">PTA Executive</option></select></label>
        <label>Job title<input value={staffDraft.jobTitle} onChange={(event) => setStaffDraft((draft) => ({ ...draft, jobTitle: event.target.value }))} required /></label>
        <label>Department (optional)<input value={staffDraft.department} onChange={(event) => setStaffDraft((draft) => ({ ...draft, department: event.target.value }))} /></label>
        <label>Hire date (optional)<input type="date" value={staffDraft.hireDate} onChange={(event) => setStaffDraft((draft) => ({ ...draft, hireDate: event.target.value }))} /></label>
        <button type="submit" disabled={creatingStaff}>{creatingStaff ? 'Creating...' : 'Create staff account'}</button>
      </form>
    </section>}
    {canManageUsers && <section className="staff-account-section" id="staff-import">
      <header><small>BULK ONBOARDING</small><h3>Import staff roster</h3></header>
      <p className="muted">Import up to 100 staff using the formatted Excel workbook or a CSV. Roles: teacher, bursar, registrar, secretary, head_teacher, school_nurse, or pta_executive. School codes and strong passwords are generated during import and downloaded separately.</p>
      <div className="staff-roster-actions"><button type="button" disabled={staffImporting || loading} onClick={() => void downloadRosterWorkbook('staff').catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : 'Unable to prepare the staff workbook'))}>Download formatted Excel template</button><label>Choose completed CSV or Excel file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void importStaff(event)} disabled={staffImporting || loading} /></label></div>
      <RosterReport kind="staff" results={staffImportReport}/>
      {staffImportPreview && <section className="staff-import-preview" aria-label="Staff import preview">
        <header><div><small>IMPORT PREVIEW</small><h4>{validImportCount} ready · {staffImportPreview.length - validImportCount} need attention</h4></div><p>Rows with errors will be skipped. Credentials are downloaded only for accounts created successfully.</p></header>
        <ReviewTools kind="staff" rows={staffImportPreview} filtered={flagged} toggle={filterRows} progress={progress}/>
        <div className="staff-import-preview-table"><table><thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Role</th><th>Status / issues</th></tr></thead><tbody>{staffImportPreview.filter(r=>!flagged||r.issues.length).map((row) => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{row.firstName} {row.lastName}</td><td>{row.email || '—'}</td><td>{row.roleName || '—'}</td><td>{row.issues.length ? row.issues.join(' ') : 'Ready to import'}</td></tr>)}</tbody></table></div>
        <footer><button type="button" onClick={() => setStaffImportPreview(null)} disabled={staffImporting}>Cancel</button><button type="button" onClick={() => void commitStaffImport()} disabled={staffImporting || validImportCount === 0}>{staffImporting ? 'Creating accounts...' : `Create ${validImportCount} valid account${validImportCount === 1 ? '' : 's'}`}</button></footer>
      </section>}
    </section>}
    {canManageUsers && <section className="staff-account-section" id="parent-import">
      <header><small>FAMILY ONBOARDING</small><h3>Import parent and guardian accounts</h3></header>
      <p className="muted">For student enrollment, enter parent or guardian details directly in the student roster. Use this formatted template for standalone parent accounts; link those accounts to students from Guardian contacts. CSV remains supported.</p>
      <div className="staff-roster-actions"><button type="button" disabled={staffImporting} onClick={() => void downloadRosterWorkbook('parents').catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : 'Unable to prepare the parent workbook'))}>Download formatted Excel template</button><label>Choose completed CSV or Excel file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void importParents(event)} disabled={staffImporting} /></label></div>
      {parentImportPreview && <section className="staff-import-preview" aria-label="Parent account import preview">
        <header><div><small>IMPORT PREVIEW</small><h4>{validParentImportCount} ready · {parentImportPreview.length - validParentImportCount} need attention</h4></div><p>Only valid rows will be submitted. New account credentials are downloaded separately.</p></header>
        <div className="staff-import-preview-table"><table><thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Status / issues</th></tr></thead><tbody>{parentImportPreview.map((row) => <tr key={row.rowNumber}><td>{row.rowNumber}</td><td>{row.firstName} {row.lastName}</td><td>{row.email || '—'}</td><td>{row.issues.length ? row.issues.join(' ') : 'Ready to import'}</td></tr>)}</tbody></table></div>
        <footer><button type="button" onClick={() => setParentImportPreview(null)} disabled={staffImporting}>Cancel</button><button type="button" onClick={() => void commitParentImport()} disabled={staffImporting || validParentImportCount === 0}>{staffImporting ? 'Creating accounts...' : `Create ${validParentImportCount} valid account${validParentImportCount === 1 ? '' : 's'}`}</button></footer>
      </section>}
    </section>}
    {canManageUsers && profileDraft && <form className="existing-staff-profile" onSubmit={(event) => void saveStaffProfile(event)}>
      <header><small>TEACHER ELIGIBILITY</small><h3>Create or reactivate staff profile for {users.find((user) => user._id === profileDraft.userId)?.firstName}</h3></header>
      <label>Job title<input value={profileDraft.jobTitle} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, jobTitle: event.target.value } : draft)} required /></label>
      <label>Department<input value={profileDraft.department} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, department: event.target.value } : draft)} /></label>
      <label>Hire date<input type="date" value={profileDraft.hireDate} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, hireDate: event.target.value } : draft)} /></label>
      <label>Phone number<input type="tel" value={profileDraft.phoneNumber} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, phoneNumber: event.target.value } : draft)} /></label>
      <label>National ID (optional)<input autoComplete="off" value={profileDraft.nationalId} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, nationalId: event.target.value } : draft)} /><small>Encrypted at rest; visible only to School Owners and Administrators.</small></label>
      <button type="submit" disabled={savingId === profileDraft.userId}>{savingId === profileDraft.userId ? 'Saving...' : 'Create staff profile'}</button>
      <button type="button" onClick={() => setProfileDraft(null)}>Cancel</button>
    </form>}
    {loading ? <p className="muted" aria-live="polite">Loading users and roles...</p> : users.length === 0 ? <p className="muted">No accounts have been created yet.</p> : <>
      <div className="role-table-controls"><label>Filter by role<select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">All roles</option>{availableRoles.map((role) => <option key={role} value={role}>{role==='super_admin'?'School Owner':role.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}<option value="pending">Non-active accounts</option></select></label><label>Search accounts<input type="search" value={accountQuery} onChange={(event) => setAccountQuery(event.target.value)} placeholder="Name, email, or school code" /></label><label>Sort accounts by<select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="name">Name</option><option value="role">Role</option></select></label></div>
      <div className="role-table-wrap"><table className="role-table"><thead><tr><th>User</th><th>Current Access</th><th>Contact / ID</th><th>Status</th><th>Last Login</th><th>{canManageUsers ? 'Actions' : 'View'}</th></tr></thead><tbody>{visibleUsers.map((user) => {
      const selectedNames = user.roleIds.map((role) => role.name);
      return <tr key={user._id}>
        <td><span className="role-user-avatar">{user.firstName[0]}{user.lastName[0]}</span><span className="role-user-copy"><Link className="user-account-link" to={`/admin/users/${user._id}`}><strong>{user.firstName} {user.lastName}</strong></Link><small>{user.email}</small></span></td>
        <td><span className="role-badge-list">{user.roleIds.map((role) => <b className="role-badge" key={role.name}>{role.name==='super_admin'?'School Owner':role.name.replace(/_/g, ' ')}</b>)}</span></td>
        <td><small>{user.loginCode ? 'Contact ID' : 'Account ID'}</small><code>{user.loginCode ?? user._id.slice(-12).toUpperCase()}</code></td>
        <td><span className={`role-status status-${user.status}`}>{user.status === 'active' ? 'Active' : user.status}</span></td>
        <td><span className="role-last-active">{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'Never'}</span></td>
        <td className="user-account-actions">{canManageUsers ? <>{selectedNames.includes('teacher') && (!staffProfiles.some((profile) => profile.userId._id === user._id) || staffProfiles.some((profile) => profile.userId._id === user._id && profile.employmentStatus === 'ended')) && <button type="button" disabled={savingId === user._id || Boolean(profileDraft)} onClick={() => { const profile = staffProfiles.find((item) => item.userId._id === user._id); setProfileDraft({ userId: user._id, jobTitle: profile?.jobTitle ?? 'Teacher', department: profile?.department ?? '', hireDate: profile?.hireDate?.slice(0, 10) ?? '', phoneNumber: profile?.phoneNumber ?? '', nationalId: profile?.nationalId ?? '' }); }}>{staffProfiles.some((profile) => profile.userId._id === user._id) ? 'Reactivate staff profile' : 'Create staff profile'}</button>}<Link className="button-link" to={`/admin/users/${user._id}`}>Manage account</Link><button type="button" disabled={savingId === user._id} onClick={() => void resetPassword(user)}>{savingId === user._id ? 'Working...' : 'Reset password'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, user.status === 'suspended' ? 'active' : 'suspended')}>{user.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, 'archived')}>Archive</button></> : <Link className="button-link" to={`/admin/users/${user._id}`}>View account</Link>}</td>
      </tr>;
    })}</tbody></table></div><p className="role-pagination" aria-live="polite">Showing {visibleUsers.length} of {users.length} accounts</p>{visibleUsers.length === 0 && <p className="muted">No accounts match your filters.</p>}</>}
  </section>;
}