import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { managedRoles, managedStaffProfiles, managedUsers, type ManagedRole, type ManagedUser, type StaffRecord } from './api';
import './registers-workspace.css';

const roleLabels: Record<string, string> = {
  super_admin: 'Super admins',
  admin: 'Admins',
  bursar: 'Bursars',
  parent: 'Parents and guardians',
  registrar: 'Registrars',
  secretary: 'Secretaries',
  head_teacher: 'Head teachers',
  school_nurse: 'School nurses',
  pta_executive: 'PTA executives',
  alumni: 'Alumni',
  student: 'Students',
  teacher: 'Teachers'
};

function displayRole(role: ManagedRole) {
  return roleLabels[role.name] ?? role.name.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function RegistersWorkspace() {
  const { role: selectedRole } = useParams<{ role: string }>();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<ManagedRole[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([managedUsers(), managedRoles(), managedStaffProfiles()])
      .then(([userData, roleData, staffData]) => {
        if (!active) return;
        setUsers(userData.users);
        setRoles(roleData.roles);
        setStaff(staffData.staff);
      })
      .catch((loadError) => { if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load registers'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const knownRoles = useMemo(() => {
    const preferredOrder = ['teacher', 'student', 'parent', 'bursar', 'registrar', 'secretary', 'head_teacher', 'school_nurse', 'pta_executive', 'alumni', 'admin', 'super_admin'];
    return [...roles].sort((left, right) => {
      const leftOrder = preferredOrder.indexOf(left.name);
      const rightOrder = preferredOrder.indexOf(right.name);
      return (leftOrder < 0 ? preferredOrder.length : leftOrder) - (rightOrder < 0 ? preferredOrder.length : rightOrder) || left.name.localeCompare(right.name);
    });
  }, [roles]);

  const selectedRoleRecord = roles.find((role) => role.name === selectedRole);
  const filteredUsers = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return users.filter((user) => {
      if (selectedRole && !user.roleIds.some((role) => role.name === selectedRole)) return false;
      const member = staff.find((entry) => typeof entry.userId !== 'string' && entry.userId._id === user._id);
      return !normalizedQuery || [
        user.firstName,
        user.lastName,
        user.email,
        user.loginCode,
        member?.employeeNumber,
        member?.jobTitle,
        member?.department
      ].some((value) => value?.toLowerCase().includes(normalizedQuery));
    });
  }, [query, selectedRole, staff, users]);

  const title = selectedRoleRecord ? displayRole(selectedRoleRecord) : 'People registers';
  return <section className="registers-workspace">
    <header className="registers-heading">
      <div><small>PEOPLE &amp; ACCOUNTS</small><h2>{title}</h2><p>Browse school accounts by role. Student enrolment and class records remain in the student register.</p></div>
      {selectedRole && <Link to="/admin/registers">All registers</Link>}
    </header>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="muted" aria-live="polite">Loading school registers...</p> : selectedRole && !selectedRoleRecord ? <p className="muted">That role is not configured.</p> : selectedRole ? <>
      <div className="registers-tools"><label>Search this register<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, email, employee number" /></label><span>{filteredUsers.length} {filteredUsers.length === 1 ? 'account' : 'accounts'}</span></div>
      <div className="registers-table-wrap"><table className="registers-table"><thead><tr><th>Name</th><th>Contact / login</th>{selectedRole === 'teacher' && <th>Staff profile</th>}<th>Status</th></tr></thead><tbody>
        {filteredUsers.map((user) => {
          const member = staff.find((entry) => typeof entry.userId !== 'string' && entry.userId._id === user._id);
          return <tr key={user._id}>
            <td><strong>{user.firstName} {user.lastName}</strong></td>
            <td>{user.email || user.loginCode || '—'}{user.loginCode && user.email && <small>Login code: {user.loginCode}</small>}</td>
            {selectedRole === 'teacher' && <td>{member ? `${member.employeeNumber} · ${member.jobTitle}` : 'Staff profile required'}</td>}
            <td className="register-status">{user.status.replace('_', ' ')}{user.mustChangePassword ? ' · password reset required' : ''}</td>
          </tr>;
        })}
      </tbody></table>{filteredUsers.length === 0 && <p className="muted">No accounts match this register and search.</p>}</div>
      <p className="registers-manage-link"><Link to="/admin/users">Manage accounts, passwords, status, and roles →</Link></p>
    </> : <>
      <div className="registers-card-grid">
        <Link className="register-card register-card-featured" to="/admin/students"><small>ENROLMENT</small><strong>Student register</strong><span>{users.filter((user) => user.roleIds.some((role) => role.name === 'student')).length} student accounts · open class registers →</span></Link>
        {knownRoles.filter((role) => role.name !== 'student').map((role) => {
          const count = users.filter((user) => user.roleIds.some((userRole) => userRole.name === role.name)).length;
          return <Link className="register-card" to={`/admin/registers/${encodeURIComponent(role.name)}`} key={role._id}>
            <small>ACCOUNT REGISTER</small><strong>{displayRole(role)}</strong><span>{count} {count === 1 ? 'account' : 'accounts'} →</span>
          </Link>;
        })}
        <Link className="register-card" to="/admin/users"><small>ACCESS CONTROL</small><strong>All users &amp; roles</strong><span>Manage accounts, access, passwords, and status →</span></Link>
      </div>
    </>}
  </section>;
}
