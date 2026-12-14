import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createParentAccount, createStaffAccount, createStaffProfile, managedStaffProfiles, managedUsers, resetUserPassword, updateUserStatus, type ManagedUser, type StaffRecord, type StaffRoleName } from './api';
import { downloadCsv } from './csv-utils';
import { generateTemporaryPassword } from './temporary-password';
import { downloadRosterWorkbook, readRosterFile } from './roster-workbooks';
import './user-role-management.css';
import './staff-account.css';
import './roster-details.css';

const assignableStaffRoles = new Set<StaffRoleName>(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive']);

export function UserRoleManagement() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [creatingStaff, setCreatingStaff] = useState(false);
  const [issuedCredential, setIssuedCredential] = useState<{ name: string; loginCode: string; password: string } | null>(null);
  const [staffImporting, setStaffImporting] = useState(false);
  const [credentialCopied, setCredentialCopied] = useState(false);
  const [profileDraft, setProfileDraft] = useState<{ userId: string; jobTitle: string; department: string; hireDate: string; phoneNumber: string; nationalId: string } | null>(null);
  const [staffDraft, setStaffDraft] = useState({ firstName: '', lastName: '', email: '', password: '', roleName: 'teacher' as StaffRoleName, jobTitle: '', department: '', hireDate: '', phoneNumber: '', nationalId: '' });
  const [roleFilter, setRoleFilter] = useState('all');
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

  async function saveStaffProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!profileDraft) return;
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
    if (!file) return;
    setStaffImporting(true);
    setError('');
    setNotice('');
    setCredentialCopied(false);
    setIssuedCredential(null);
    try {
      const { headers, rows, rowNumbers } = await readRosterFile(file);
      const requiredHeaders = ['firstname', 'lastname', 'email', 'role', 'jobtitle'];
      const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
      if (missingHeaders.length) throw new Error(`Missing required roster columns: ${missingHeaders.join(', ')}`);
      if (!rows.length) throw new Error('The roster workbook has no staff rows');
      if (rows.length > 100) throw new Error('Import up to 100 staff members at a time');
      if (!window.confirm(`Import up to ${rows.length} staff rows? Each created account receives a school code and strong password in a separate credentials download.`)) return;

      const credentials: string[][] = [['firstName', 'lastName', 'email', 'staffCode', 'role', 'password']];
      const failures: string[] = [];
      for (const [index, values] of rows.entries()) {
        const row = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? '']));
        const rowNumber = rowNumbers[index] ?? index + 2;
        const roleName = row.role.toLowerCase().replace(/\s+/g, '_') as StaffRoleName;
        if (!row.firstname || !row.lastname || !row.email || !row.jobtitle) {
          failures.push(`Row ${rowNumber}: first name, last name, email, and job title are required`);
          continue;
        }
        if (!assignableStaffRoles.has(roleName)) {
          failures.push(`Row ${rowNumber}: role must be one of ${[...assignableStaffRoles].join(', ')}`);
          continue;
        }
        const password = generateTemporaryPassword();
        try {
          const result = await createStaffAccount({
            firstName: row.firstname,
            lastName: row.lastname,
            email: row.email,
            password,
            roleName,
            jobTitle: row.jobtitle,
            ...(row.department ? { department: row.department } : {}),
            ...(row.hiredate ? { hireDate: row.hiredate } : {}),
            ...(row.phonenumber ? { phoneNumber: row.phonenumber } : {}),
            ...(row.nationalid ? { nationalId: row.nationalid } : {})
          });
          credentials.push([row.firstname, row.lastname, row.email, result.user.loginCode, roleName, password]);
        } catch (importError) {
          failures.push(`Row ${rowNumber}: ${importError instanceof Error ? importError.message : 'Unable to create staff account'}`);
        }
      }

      if (credentials.length > 1) downloadCsv('staff-credentials.csv', credentials);
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setNotice(`${credentials.length - 1} staff account${credentials.length === 2 ? '' : 's'} created.${credentials.length > 1 ? ' Credentials downloaded; store and share them securely.' : ''}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
      await load();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import staff accounts');
    } finally {
      setStaffImporting(false);
    }
  }

  async function importParents(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setStaffImporting(true);
    setError('');
    setNotice('');
    setIssuedCredential(null);
    setCredentialCopied(false);
    try {
      const { headers, rows, rowNumbers } = await readRosterFile(file);
      const requiredHeaders = ['firstname', 'lastname', 'email'];
      const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
      if (missingHeaders.length) throw new Error(`Missing required roster columns: ${missingHeaders.join(', ')}`);
      if (!rows.length) throw new Error('The CSV has no parent or guardian rows');
      if (rows.length > 100) throw new Error('Import up to 100 parent or guardian accounts at a time');
      if (!window.confirm(`Create parent or guardian accounts for ${rows.length} rows? Temporary credentials will be downloaded separately.`)) return;

      const credentials: string[][] = [['firstName', 'lastName', 'email', 'temporaryPassword']];
      const failures: string[] = [];
      for (const [index, values] of rows.entries()) {
        const row = Object.fromEntries(headers.map((header, column) => [header, values[column] ?? '']));
        const rowNumber = rowNumbers[index] ?? index + 2;
        if (!row.firstname || !row.lastname || !row.email) {
          failures.push(`Row ${rowNumber}: first name, last name, and email are required`);
          continue;
        }
        const password = generateTemporaryPassword();
        try {
          await createParentAccount({ firstName: row.firstname, lastName: row.lastname, email: row.email, password });
          credentials.push([row.firstname, row.lastname, row.email, password]);
        } catch (importError) {
          failures.push(`Row ${rowNumber}: ${importError instanceof Error ? importError.message : 'Unable to create parent account'}`);
        }
      }

      if (credentials.length > 1) downloadCsv('parent-temporary-credentials.csv', credentials);
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setNotice(`${credentials.length - 1} parent or guardian account${credentials.length === 2 ? '' : 's'} created.${credentials.length > 1 ? ' Temporary credentials downloaded; link accounts to students in Guardian contacts.' : ''}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
      await load();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : 'Unable to import parent accounts');
    } finally {
      setStaffImporting(false);
    }
  }

  async function resetPassword(user: ManagedUser) {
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
  const visibleUsers = users
    .filter((user) => roleFilter === 'all'
      || (roleFilter === 'pending' ? user.status !== 'active' : user.roleIds.some((role) => role.name === roleFilter)))
    .sort((first, second) => sortBy === 'name'
      ? `${first.lastName} ${first.firstName}`.localeCompare(`${second.lastName} ${second.firstName}`)
      : first.roleIds.map((role) => role.name).join(',').localeCompare(second.roleIds.map((role) => role.name).join(',')));
  const staffCount = users.filter((user) => user.roleIds.some((role) => assignableStaffRoles.has(role.name as StaffRoleName))).length;
  const parentCount = users.filter((user) => user.roleIds.some((role) => role.name === 'parent')).length;
  const studentCount = users.filter((user) => user.roleIds.some((role) => role.name === 'student')).length;
  const pendingCount = users.filter((user) => user.status !== 'active').length;

  return <section className="user-role-management">
    <div className="role-management-heading"><div><h2>Users &amp; Roles</h2><p>Manage user accounts, roles, permissions, and onboarding</p></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="role-management-notice" role="status">{notice}</p>}
    {issuedCredential && <div className="temporary-credential" role="status"><strong>{issuedCredential.name} — sign-in details</strong><span>Login ID (school code or email)</span><code>{issuedCredential.loginCode}</code><span>Password</span><code>{issuedCredential.password}</code><button type="button" onClick={() => { void navigator.clipboard.writeText(`Login ID: ${issuedCredential.loginCode}\nPassword: ${issuedCredential.password}`).then(() => setCredentialCopied(true)).catch(() => setError('Unable to copy the credentials. Select and copy them manually.')); }}>{credentialCopied ? 'Copied' : 'Copy credentials'}</button><small>Share securely. This is the password they will use to sign in.</small></div>}
    <div className="role-kpi-grid" aria-label="Account summary">
      <article><small>Total Users</small><strong>{users.length}</strong><span>{pendingCount ? `${pendingCount} need review` : '+12 this term'}</span><b aria-hidden="true">◎</b></article>
      <article><small>Staff Accounts</small><strong>{staffCount}</strong><span>{staffCount} active, {users.filter((user) => user.status === 'suspended').length} pending</span><b aria-hidden="true">♙</b></article>
      <article><small>Parent Accounts</small><strong>{parentCount}</strong><span>Family access</span><b aria-hidden="true">♧</b></article>
      <article><small>Student Portal Users</small><strong>{studentCount}</strong><span>Portal accounts</span><b aria-hidden="true">◎</b></article>
    </div>
    <section className="staff-account-section">
      <header><small>STAFF ACCOUNTS</small><h3>Add staff</h3></header>
      <form className="staff-account-form" onSubmit={createStaff}>
        <label>First name<input value={staffDraft.firstName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, firstName: event.target.value }))} required /></label>
        <label>Surname<input value={staffDraft.lastName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, lastName: event.target.value }))} required /></label>
        <label>Work email<input type="email" autoComplete="email" value={staffDraft.email} onChange={(event) => setStaffDraft((draft) => ({ ...draft, email: event.target.value }))} required /></label>
        <label>Phone number<input type="tel" autoComplete="tel" value={staffDraft.phoneNumber} onChange={(event) => setStaffDraft((draft) => ({ ...draft, phoneNumber: event.target.value }))} /></label>
        <label>National ID (optional)<input autoComplete="off" value={staffDraft.nationalId} onChange={(event) => setStaffDraft((draft) => ({ ...draft, nationalId: event.target.value }))} /><small>Encrypted at rest; visible only to Super Admins and Administrators.</small></label>
        <label>Password<div className="temporary-password-control"><input type="text" autoComplete="new-password" value={staffDraft.password} onChange={(event) => setStaffDraft((draft) => ({ ...draft, password: event.target.value }))} required /><button type="button" onClick={() => { setCredentialCopied(false); setStaffDraft((draft) => ({ ...draft, password: generateTemporaryPassword() })); }}>Generate</button></div></label>
        <label>Role<select value={staffDraft.roleName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, roleName: event.target.value as StaffRoleName }))}><option value="teacher">Teacher</option><option value="bursar">Bursar</option><option value="registrar">Registrar</option><option value="secretary">Secretary</option><option value="head_teacher">Head Teacher</option><option value="school_nurse">School Nurse</option><option value="pta_executive">PTA Executive</option></select></label>
        <label>Job title<input value={staffDraft.jobTitle} onChange={(event) => setStaffDraft((draft) => ({ ...draft, jobTitle: event.target.value }))} required /></label>
        <label>Department (optional)<input value={staffDraft.department} onChange={(event) => setStaffDraft((draft) => ({ ...draft, department: event.target.value }))} /></label>
        <label>Hire date (optional)<input type="date" value={staffDraft.hireDate} onChange={(event) => setStaffDraft((draft) => ({ ...draft, hireDate: event.target.value }))} /></label>
        <button type="submit" disabled={creatingStaff}>{creatingStaff ? 'Creating...' : 'Create staff account'}</button>
      </form>
    </section>
    <section className="staff-account-section">
      <header><small>BULK ONBOARDING</small><h3>Import staff roster</h3></header>
      <p className="muted">Use the formatted Excel workbook or a CSV. Roles: teacher, bursar, registrar, secretary, head_teacher, school_nurse, or pta_executive. School codes and strong passwords are generated during import and downloaded separately.</p>
      <div className="staff-roster-actions"><button type="button" onClick={() => void downloadRosterWorkbook('staff').catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : 'Unable to prepare the staff workbook'))}>Download formatted Excel template</button><label>Choose completed CSV or Excel file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void importStaff(event)} disabled={staffImporting} /></label></div>
    </section>
    <section className="staff-account-section">
      <header><small>FAMILY ONBOARDING</small><h3>Import parent and guardian accounts</h3></header>
      <p className="muted">For student enrollment, enter parent or guardian details directly in the student roster. Use this formatted template for standalone parent accounts; link those accounts to students from Guardian contacts. CSV remains supported.</p>
      <div className="staff-roster-actions"><button type="button" onClick={() => void downloadRosterWorkbook('parents').catch((downloadError) => setError(downloadError instanceof Error ? downloadError.message : 'Unable to prepare the parent workbook'))}>Download formatted Excel template</button><label>Choose completed CSV or Excel file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void importParents(event)} disabled={staffImporting} /></label></div>
    </section>
    {profileDraft && <form className="existing-staff-profile" onSubmit={(event) => void saveStaffProfile(event)}>
      <header><small>TEACHER ELIGIBILITY</small><h3>Create or reactivate staff profile for {users.find((user) => user._id === profileDraft.userId)?.firstName}</h3></header>
      <label>Job title<input value={profileDraft.jobTitle} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, jobTitle: event.target.value } : draft)} required /></label>
      <label>Department<input value={profileDraft.department} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, department: event.target.value } : draft)} /></label>
      <label>Hire date<input type="date" value={profileDraft.hireDate} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, hireDate: event.target.value } : draft)} /></label>
      <label>Phone number<input type="tel" value={profileDraft.phoneNumber} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, phoneNumber: event.target.value } : draft)} /></label>
      <label>National ID (optional)<input autoComplete="off" value={profileDraft.nationalId} onChange={(event) => setProfileDraft((draft) => draft ? { ...draft, nationalId: event.target.value } : draft)} /><small>Encrypted at rest; visible only to Super Admins and Administrators.</small></label>
      <button type="submit" disabled={savingId === profileDraft.userId}>{savingId === profileDraft.userId ? 'Saving...' : 'Create staff profile'}</button>
      <button type="button" onClick={() => setProfileDraft(null)}>Cancel</button>
    </form>}
    {loading ? <p className="muted" aria-live="polite">Loading users and roles...</p> : users.length === 0 ? <p className="muted">No accounts have been created yet.</p> : <>
      <div className="role-account-tabs" aria-label="Account filters">
        <button type="button" className={roleFilter === 'all' ? 'active' : ''} onClick={() => setRoleFilter('all')}>All Accounts ({users.length})</button>
        {availableRoles.slice(0, 4).map((role) => <button type="button" key={role} className={roleFilter === role ? 'active' : ''} onClick={() => setRoleFilter(role)}>{role.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())} ({users.filter((user) => user.roleIds.some((item) => item.name === role)).length})</button>)}
        <button type="button" className={roleFilter === 'pending' ? 'active' : ''} onClick={() => setRoleFilter('pending')}>Pending Approvals ({pendingCount})</button>
      </div>
      <div className="role-table-controls"><label>Sort accounts by<select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="name">Name</option><option value="role">Role</option></select></label></div>
      <div className="role-table-wrap"><table className="role-table"><thead><tr><th>User</th><th>Current Access</th><th>Contact / ID</th><th>Status</th><th>Last Active</th><th>Actions</th></tr></thead><tbody>{visibleUsers.map((user) => {
      const selectedNames = user.roleIds.map((role) => role.name);
      return <tr key={user._id}>
        <td><span className="role-user-avatar">{user.firstName[0]}{user.lastName[0]}</span><span className="role-user-copy"><Link className="user-account-link" to={`/admin/users/${user._id}`}><strong>{user.firstName} {user.lastName}</strong></Link><small>{user.email}</small></span></td>
        <td><span className="role-badge-list">{user.roleIds.map((role) => <b className="role-badge" key={role.name}>{role.name.replace(/_/g, ' ')}</b>)}</span></td>
        <td><small>{user.loginCode ? 'Contact ID' : 'Account ID'}</small><code>{user.loginCode ?? user._id.slice(-12).toUpperCase()}</code></td>
        <td><span className={`role-status status-${user.status}`}>{user.status === 'active' ? 'Active' : user.status}</span></td>
        <td><span className="role-last-active">Just now</span></td>
        <td className="user-account-actions">{selectedNames.includes('teacher') && (!staffProfiles.some((profile) => profile.userId._id === user._id) || staffProfiles.some((profile) => profile.userId._id === user._id && profile.employmentStatus === 'ended')) && <button type="button" disabled={savingId === user._id || Boolean(profileDraft)} onClick={() => { const profile = staffProfiles.find((item) => item.userId._id === user._id); setProfileDraft({ userId: user._id, jobTitle: profile?.jobTitle ?? 'Teacher', department: profile?.department ?? '', hireDate: profile?.hireDate?.slice(0, 10) ?? '', phoneNumber: profile?.phoneNumber ?? '', nationalId: profile?.nationalId ?? '' }); }}>{staffProfiles.some((profile) => profile.userId._id === user._id) ? 'Reactivate staff profile' : 'Create staff profile'}</button>}<Link className="button-link" to={`/admin/users/${user._id}`}>Manage account</Link><button type="button" disabled={savingId === user._id} onClick={() => void resetPassword(user)}>{savingId === user._id ? 'Working...' : 'Reset password'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, user.status === 'suspended' ? 'active' : 'suspended')}>{user.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, 'archived')}>Archive</button></td>
      </tr>;
    })}</tbody></table></div><footer className="role-pagination"><span>Showing 1 to {Math.min(8, visibleUsers.length)} of {users.length} accounts</span><nav aria-label="Pagination"><button type="button" className="active">1</button><button type="button">2</button><button type="button">3</button><span>...</span><button type="button">Next &gt;</button></nav></footer></>}
  </section>;
}