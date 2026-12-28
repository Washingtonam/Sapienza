import { RoleReview, roleLabel } from './RoleReview';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { assignUserRoles, managedRoles, managedStaffProfiles, managedUsers, resetUserPassword, updateManagedUserProfile, updateUserStatus, type ManagedRole, type ManagedUser, type SessionUser, type StaffRecord } from './api';
import { generateTemporaryPassword } from './temporary-password';

export function UserAccountDetails({ user: actor, canManage }: { user: SessionUser; canManage: boolean }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [account, setAccount] = useState<ManagedUser | null>(null);
  const [roles, setRoles] = useState<ManagedRole[]>([]);
  const [staff, setStaff] = useState<StaffRecord | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [draft, setDraft] = useState({ firstName: '', lastName: '', email: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [credential, setCredential] = useState<{ loginId: string; password: string } | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [userData, roleData, staffData] = await Promise.all([managedUsers(), managedRoles(), managedStaffProfiles()]);
      const selected = userData.users.find((item) => item._id === id);
      if (!selected) throw new Error('Account not found');
      setAccount(selected);
      setRoles(roleData.roles);
      setStaff(staffData.staff.find((item) => item.userId._id === id) ?? null);
      setSelectedRoleIds(selected.roleIds.map((role) => role._id));
      setDraft({ firstName: selected.firstName, lastName: selected.lastName, email: selected.email });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load account details');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [id]);

  const accountIsSuperAdmin = account?.roleIds.some((role) => role.name === 'super_admin') ?? false;
  const actorIsSuperAdmin = actor.roles?.some((role) => role.name === 'super_admin') ?? false;
  const canEditAccount = canManage && (!accountIsSuperAdmin || actorIsSuperAdmin);
  const selectedRoleNames = roles.filter((role) => selectedRoleIds.includes(role._id)).map((role) => role.name);

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!account) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await updateManagedUserProfile(account._id, draft);
      setAccount({ ...account, ...result.user });
      setNotice('Account details updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update account details');
    } finally {
      setSaving(false);
    }
  }

  async function saveRoles() {
    if (!account) return;
    if (!selectedRoleIds.length) { setError('Every account must have at least one role.'); return; }
    if (selectedRoleNames.includes('student') && selectedRoleNames.some((name) => ['teacher', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive', 'admin', 'super_admin'].includes(name))) {
      setError('Student and staff roles cannot be assigned to the same account.');
      return;
    }
    const oldNames = account.roleIds.map(r => roleLabel(r.name)).join(', ');
    if (!window.confirm(`Change roles for ${account.firstName} ${account.lastName} from ${oldNames} to ${selectedRoleNames.map(roleLabel).join(', ')}? They will need to sign in again.`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await assignUserRoles(account._id, selectedRoleIds, account.roleIds.map(r => r._id));
      setNotice('Account roles updated.');
      await load();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to update roles');
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword() {
    if (!account) return;
    const password = generateTemporaryPassword();
    setSaving(true);
    setError('');
    setNotice('');
    setCredential(null);
    try {
      await resetUserPassword(account._id, password);
      setCredential({ loginId: account.loginCode ?? account.email, password });
      setNotice('Password updated. Copy and share these credentials securely.');
      await load();
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : 'Unable to reset password');
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(status: ManagedUser['status']) {
    if (!account || !window.confirm(`${status === 'archived' ? 'Archive' : status === 'suspended' ? 'Suspend' : 'Reactivate'} ${account.firstName} ${account.lastName}'s account?`)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateUserStatus(account._id, status);
      setNotice(`Account ${status === 'active' ? 'reactivated' : status}.`);
      await load();
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Unable to update account status');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="user-role-management"><p className="muted" aria-live="polite">Loading account details...</p></section>;
  if (!account) return <section className="user-role-management"><p className="form-error" role="alert">{error || 'Account not found'}</p><Link to="/admin/users">Back to users and roles</Link></section>;

  return <section className="user-role-management user-account-detail">
    <div className="role-management-heading"><div><small>ACCOUNT MANAGEMENT</small><h2>{account.firstName} {account.lastName}</h2></div><button type="button" onClick={() => navigate('/admin/users')}>Back to users</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="role-management-notice" role="status">{notice}</p>}
    {credential && <div className="temporary-credential" role="status"><strong>Updated credentials</strong><span>Login ID</span><code>{credential.loginId}</code><span>Password</span><code>{credential.password}</code><button type="button" onClick={() => void navigator.clipboard.writeText(`Login ID: ${credential.loginId}\nPassword: ${credential.password}`).then(() => setNotice('Credentials copied.')).catch(() => setError('Unable to copy the credentials. Select and copy them manually.'))}>Copy credentials</button><small>Share securely. This is the password they will use to sign in.</small></div>}
    <div className="account-detail-grid">
      <form className="staff-account-section" onSubmit={(event) => void saveProfile(event)}>
        <header><small>IDENTITY</small><h3>Account details</h3></header>
        <label>First name<input value={draft.firstName} onChange={(event) => setDraft((current) => ({ ...current, firstName: event.target.value }))} disabled={!canEditAccount} required /></label>
        <label>Last name<input value={draft.lastName} onChange={(event) => setDraft((current) => ({ ...current, lastName: event.target.value }))} disabled={!canEditAccount} required /></label>
        <label>Email<input type="email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} disabled={!canEditAccount} required /></label>
        <p><strong>School login code:</strong> {account.loginCode ?? 'Uses email'}</p>
        <p><strong>Status:</strong> {account.status}{account.mustChangePassword ? ' · Password change required' : ''}</p>
        {canEditAccount && <button type="submit" className="primary" disabled={saving}>{saving ? 'Saving...' : 'Save identity'}</button>}
      </form>
      <section className="staff-account-section">
        <header><small>ACCESS LEVEL</small><h3>Assigned roles</h3></header>
        {actor.roles?.some(r => r.permissions.includes("audit:read")) && <Link to={"/admin/audit-logs?account=" + account._id}>View account history</Link>}
        {actor.id !== account._id && canEditAccount && actor.roles?.some(r => r.permissions.includes('roles:manage'))
          && (actorIsSuperAdmin || !account.roleIds.some(r => r.name === 'admin')) ?
          <RoleReview roles={roles.filter(r => actorIsSuperAdmin || !['admin','super_admin'].includes(r.name))}
            original={account.roleIds.map(r => r._id)} selected={selectedRoleIds} change={setSelectedRoleIds}
            busy={saving} save={() => void saveRoles()} />
          : <><p>{account.roleIds.map(r => roleLabel(r.name)).join(', ')}</p>
          <small>{actor.id === account._id ? 'You cannot change your own roles.' : 'You have read-only access to these roles.'}</small></>}
        {staff && <div className="account-staff-details"><h4>Staff profile</h4><p>{staff.jobTitle}{staff.department ? ` · ${staff.department}` : ''}</p>{staff.employeeNumber && <p>Employee number: {staff.employeeNumber}</p>}{staff.phoneNumber && <p>Phone: {staff.phoneNumber}</p>}{staff.nationalId && <p>National ID: {staff.nationalId}</p>}</div>}
      </section>
    </div>
    <section className="staff-account-section account-security-actions">
      <header><small>SECURITY &amp; STATUS</small><h3>Account actions</h3></header>
      {canEditAccount && !accountIsSuperAdmin && actor.id !== id && <Link to={'/admin/data-management?account=' + id}>Review linked records</Link>}
      <button type="button" disabled={!canEditAccount || saving} onClick={() => void resetPassword()}>{saving ? 'Working...' : 'Set new password'}</button>
      <button type="button" disabled={!canEditAccount || saving || account.status === 'archived'} onClick={() => void changeStatus(account.status === 'suspended' ? 'active' : 'suspended')}>{account.status === 'suspended' ? 'Reactivate account' : 'Suspend account'}</button>
      <button type="button" disabled={!canEditAccount || saving || account.status === 'archived'} onClick={() => void changeStatus('archived')}>Archive account</button>
    </section>
  </section>;
}
