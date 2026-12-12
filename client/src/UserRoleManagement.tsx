import { useEffect, useState } from 'react';
import { assignUserRoles, createParentAccount, createStaffAccount, createStaffProfile, managedRoles, managedStaffProfiles, managedUsers, resetUserPassword, updateUserStatus, type ManagedRole, type ManagedUser, type StaffRecord, type StaffRoleName } from './api';
import { downloadCsv } from './csv-utils';
import { generateTemporaryPassword } from './temporary-password';
import { downloadRosterWorkbook, readRosterFile } from './roster-workbooks';
import './user-role-management.css';
import './staff-account.css';
import './roster-details.css';

const staffRoleNames = new Set(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive', 'admin', 'super_admin']);
const assignableStaffRoles = new Set<StaffRoleName>(['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive']);

export function UserRoleManagement() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<ManagedRole[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffRecord[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<Record<string, string[]>>({});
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

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [userData, roleData, staffData] = await Promise.all([managedUsers(), managedRoles(), managedStaffProfiles()]);
      setUsers(userData.users);
      setRoles(roleData.roles);
      setStaffProfiles(staffData.staff);
      setSelectedRoles(Object.fromEntries(userData.users.map((user) => [user._id, user.roleIds.map((role) => role._id)])));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load user roles');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function updateRoleSelection(user: ManagedUser, role: ManagedRole, checked: boolean) {
    setNotice('');
    setSelectedRoles((current) => {
      const selected = current[user._id] ?? [];
      const selectedNames = roles.filter((item) => selected.includes(item._id)).map((item) => item.name);
      if (role.name === 'student' && checked && selectedNames.some((name) => staffRoleNames.has(name))) return current;
      if (staffRoleNames.has(role.name) && checked && selectedNames.includes('student')) return current;
      return { ...current, [user._id]: checked ? [...selected, role._id] : selected.filter((id) => id !== role._id) };
    });
  }

  async function saveRoles(user: ManagedUser) {
    const roleIds = selectedRoles[user._id] ?? [];
    if (!roleIds.length) {
      setError('Every account must have at least one role.');
      return;
    }
    setSavingId(user._id);
    setError('');
    setNotice('');
    try {
      await assignUserRoles(user._id, roleIds);
      setNotice(`Roles updated for ${user.firstName} ${user.lastName}.`);
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update roles');
    } finally {
      setSavingId('');
    }
  }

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
      setNotice(`Staff account created for ${staffDraft.firstName} ${staffDraft.lastName}. Their school code and temporary password are shown once below.`);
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
      if (!window.confirm(`Import up to ${rows.length} staff rows? Each created account receives a school code and strong temporary password in a separate credentials download.`)) return;

      const credentials: string[][] = [['firstName', 'lastName', 'email', 'staffCode', 'role', 'temporaryPassword']];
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

      if (credentials.length > 1) downloadCsv('staff-temporary-credentials.csv', credentials);
      const failureSummary = failures.slice(0, 6).join('; ');
      const remainingFailures = failures.length > 6 ? `; and ${failures.length - 6} more` : '';
      setNotice(`${credentials.length - 1} staff account${credentials.length === 2 ? '' : 's'} created.${credentials.length > 1 ? ' Temporary credentials downloaded; store and share them securely.' : ''}${failures.length ? ` ${failures.length} row${failures.length === 1 ? '' : 's'} need attention: ${failureSummary}${remainingFailures}` : ''}`);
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
      setNotice(`Temporary password reset for ${user.firstName} ${user.lastName}. Their login ID and new password are shown once below.`);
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

  return <section className="user-role-management">
    <div className="role-management-heading"><div><small>ACCESS CONTROL</small><h2>Users &amp; roles</h2></div><button type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="role-management-notice" role="status">{notice}</p>}
    {issuedCredential && <div className="temporary-credential" role="status"><strong>{issuedCredential.name} — first sign-in details</strong><span>Login ID (school code or email)</span><code>{issuedCredential.loginCode}</code><span>Temporary password</span><code>{issuedCredential.password}</code><button type="button" onClick={() => { void navigator.clipboard.writeText(`Login ID: ${issuedCredential.loginCode}\nTemporary password: ${issuedCredential.password}`).then(() => setCredentialCopied(true)).catch(() => setError('Unable to copy the credentials. Select and copy them manually.')); }}>{credentialCopied ? 'Copied' : 'Copy credentials'}</button><small>Share securely. The staff member must choose a new password at next sign-in.</small></div>}
    <section className="staff-account-section">
      <header><small>STAFF ACCOUNTS</small><h3>Add staff</h3></header>
      <form className="staff-account-form" onSubmit={createStaff}>
        <label>First name<input value={staffDraft.firstName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, firstName: event.target.value }))} required /></label>
        <label>Surname<input value={staffDraft.lastName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, lastName: event.target.value }))} required /></label>
        <label>Work email<input type="email" autoComplete="email" value={staffDraft.email} onChange={(event) => setStaffDraft((draft) => ({ ...draft, email: event.target.value }))} required /></label>
        <label>Phone number<input type="tel" autoComplete="tel" value={staffDraft.phoneNumber} onChange={(event) => setStaffDraft((draft) => ({ ...draft, phoneNumber: event.target.value }))} /></label>
        <label>National ID (optional)<input autoComplete="off" value={staffDraft.nationalId} onChange={(event) => setStaffDraft((draft) => ({ ...draft, nationalId: event.target.value }))} /><small>Encrypted at rest; visible only to Super Admins and Administrators.</small></label>
        <label>Temporary password<div className="temporary-password-control"><input type="text" autoComplete="new-password" value={staffDraft.password} onChange={(event) => setStaffDraft((draft) => ({ ...draft, password: event.target.value }))} required /><button type="button" onClick={() => { setCredentialCopied(false); setStaffDraft((draft) => ({ ...draft, password: generateTemporaryPassword() })); }}>Generate</button></div></label>
        <label>Role<select value={staffDraft.roleName} onChange={(event) => setStaffDraft((draft) => ({ ...draft, roleName: event.target.value as StaffRoleName }))}><option value="teacher">Teacher</option><option value="bursar">Bursar</option><option value="registrar">Registrar</option><option value="secretary">Secretary</option><option value="head_teacher">Head Teacher</option><option value="school_nurse">School Nurse</option><option value="pta_executive">PTA Executive</option></select></label>
        <label>Job title<input value={staffDraft.jobTitle} onChange={(event) => setStaffDraft((draft) => ({ ...draft, jobTitle: event.target.value }))} required /></label>
        <label>Department (optional)<input value={staffDraft.department} onChange={(event) => setStaffDraft((draft) => ({ ...draft, department: event.target.value }))} /></label>
        <label>Hire date (optional)<input type="date" value={staffDraft.hireDate} onChange={(event) => setStaffDraft((draft) => ({ ...draft, hireDate: event.target.value }))} /></label>
        <button type="submit" disabled={creatingStaff}>{creatingStaff ? 'Creating...' : 'Create staff account'}</button>
      </form>
    </section>
    <section className="staff-account-section">
      <header><small>BULK ONBOARDING</small><h3>Import staff roster</h3></header>
      <p className="muted">Use the formatted Excel workbook or a CSV. Roles: teacher, bursar, registrar, secretary, head_teacher, school_nurse, or pta_executive. School codes and strong temporary passwords are generated during import and downloaded separately.</p>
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
    {loading ? <p className="muted" aria-live="polite">Loading users and roles...</p> : users.length === 0 ? <p className="muted">No accounts have been created yet.</p> : <div className="role-table-wrap"><table className="role-table"><thead><tr><th>Account</th><th>Current access</th><th>Assign roles</th><th>Account actions</th></tr></thead><tbody>{users.map((user) => {
      const selected = selectedRoles[user._id] ?? [];
      const selectedNames = roles.filter((role) => selected.includes(role._id)).map((role) => role.name);
      return <tr key={user._id}>
        <td><strong>{user.firstName} {user.lastName}</strong><span>{user.loginCode ?? user.email}</span><small>{user.status}{user.mustChangePassword ? ' · password change required' : ''}</small>{staffProfiles.find((profile) => profile.userId._id === user._id)?.jobTitle && <small>{staffProfiles.find((profile) => profile.userId._id === user._id)?.jobTitle}</small>}{staffProfiles.find((profile) => profile.userId._id === user._id)?.phoneNumber && <small>Phone: {staffProfiles.find((profile) => profile.userId._id === user._id)?.phoneNumber}</small>}{staffProfiles.find((profile) => profile.userId._id === user._id)?.nationalId && <small>National ID: {staffProfiles.find((profile) => profile.userId._id === user._id)?.nationalId}</small>}</td>
        <td>{user.roleIds.map((role) => role.name).join(', ')}</td>
        <td><div className="role-checkboxes">{roles.map((role) => {
          const isStudentConflict = role.name === 'student' && selectedNames.some((name) => staffRoleNames.has(name));
          const isStaffConflict = staffRoleNames.has(role.name) && selectedNames.includes('student');
          return <label key={role._id} title={role.permissions.length ? role.permissions.join(', ') : 'No permissions'}><input type="checkbox" checked={selected.includes(role._id)} disabled={savingId === user._id || (!selected.includes(role._id) && (isStudentConflict || isStaffConflict))} onChange={(event) => updateRoleSelection(user, role, event.target.checked)} />{role.name.replace(/_/g, ' ')}</label>;
        })}</div></td>
        <td className="user-account-actions">{selectedNames.includes('teacher') && (!staffProfiles.some((profile) => profile.userId._id === user._id) || staffProfiles.some((profile) => profile.userId._id === user._id && profile.employmentStatus === 'ended')) && <button type="button" disabled={savingId === user._id || Boolean(profileDraft)} onClick={() => { const profile = staffProfiles.find((item) => item.userId._id === user._id); setProfileDraft({ userId: user._id, jobTitle: profile?.jobTitle ?? 'Teacher', department: profile?.department ?? '', hireDate: profile?.hireDate?.slice(0, 10) ?? '', phoneNumber: profile?.phoneNumber ?? '', nationalId: profile?.nationalId ?? '' }); }}>{staffProfiles.some((profile) => profile.userId._id === user._id) ? 'Reactivate staff profile' : 'Create staff profile'}</button>}<button type="button" disabled={savingId === user._id} onClick={() => void resetPassword(user)}>{savingId === user._id ? 'Working...' : 'Reset password'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, user.status === 'suspended' ? 'active' : 'suspended')}>{user.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button><button type="button" disabled={savingId === user._id || user.status === 'archived'} onClick={() => void changeStatus(user, 'archived')}>Archive</button><button type="button" disabled={savingId === user._id || selected.length === 0} onClick={() => void saveRoles(user)}>{savingId === user._id ? 'Saving...' : 'Save roles'}</button></td>
      </tr>;
    })}</tbody></table></div>}
  </section>;
}