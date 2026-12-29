import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getAlertSettings,
  saveAlertSettings,
  type AlertCategory,
  type AlertSettings,
} from './api';

const labels: Record<AlertCategory, string> = {
  assignment: 'New assignments',
  results: 'Published report cards',
  payment: 'Confirmed fee payments',
  timetable: 'Timetable changes',
  attendance: 'Attendance follow-up',
};
const categories = Object.keys(labels) as AlertCategory[];
export function AlertPreferences({
  roles,
  permissions,
}: {
  roles: string[];
  permissions: string[];
}) {
  const school = permissions.includes('users:manage');
  const manageAttendance = permissions.includes(
    'attendance:notifications:manage',
  );
  const family = roles.some((r) => r === 'student' || r === 'parent');
  const personal = categories.filter((k) =>
    k === 'attendance'
      ? roles.some((r) => r === 'parent' || r === 'teacher') ||
        permissions.includes('records:schoolwide')
      : family || (k === 'timetable' && roles.includes('teacher')),
  );
  const [data, set] = useState<AlertSettings>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const [scope, switchTo] = useState<'personal' | 'school'>(
    personal.length ? 'personal' : 'school',
  );
  const [muted, edit] = useState<AlertCategory[]>([]);
  const current = data?.[scope];
  const dirty =
    current &&
    categories.some((k) => current.muted.includes(k) !== muted.includes(k));
  const isSchool = scope === 'school';
  async function load(save = false) {
    if (busy) return;
    if (
      save &&
      isSchool &&
      !confirm(
        'Apply these in-app notification settings to all eligible users at this school?',
      )
    )
      return;
    wait(true);
    fail('');
    tell('');
    try {
      const next =
        save && current
          ? await saveAlertSettings(scope, {
              revision: current.revision,
              muted,
            })
          : await getAlertSettings();
      set(next);
      edit(next[scope].muted);
      if (save)
        tell(
          isSchool ? 'School settings saved.' : 'Your preferences were saved.',
        );
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update settings.');
    } finally {
      wait(false);
    }
  }
  if (!school && !personal.length && !manageAttendance) return null;
  return (
    <details
      className="ap-panel"
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !busy) void load();
      }}
    >
      <summary>Notification preferences</summary>
      {busy && !data && <p>Loading settings…</p>}
      {data && (
        <>
          {school && !!personal.length && (
            <div className="ap-actions">
              {(['personal', 'school'] as const).map((s) => (
                <button
                  key={s}
                  disabled={busy}
                  aria-pressed={scope === s}
                  onClick={() => {
                    if (
                      s === scope ||
                      (dirty && !confirm('Discard unsaved changes?'))
                    )
                      return;
                    switchTo(s);
                    edit(data[s].muted);
                    tell('');
                    fail('');
                  }}
                >
                  {s === 'personal' ? 'My alerts' : 'School settings'}
                </button>
              ))}
            </div>
          )}
          <p>
            {isSchool
              ? 'Choose which automatic alerts the school sends to eligible accounts.'
              : 'Choose which automatic alerts reach your inbox.'}{' '}
            Changes apply to future in-app alerts only. Announcements and
            existing messages stay in your inbox.
          </p>
          {(isSchool
            ? school
              ? categories.filter((c) => c !== 'attendance')
              : []
            : personal
          ).map((k) => {
            const locked =
              !isSchool &&
              (k === 'attendance'
                ? !data.attendanceEnabled
                : data.school.muted.includes(k));
            return (
              <label key={k}>
                <input
                  type="checkbox"
                  disabled={busy || locked}
                  checked={!locked && !muted.includes(k)}
                  onChange={(e) => {
                    tell('');
                    edit(
                      e.target.checked
                        ? muted.filter((m) => m !== k)
                        : [...muted, k],
                    );
                  }}
                />
                <span>{labels[k]}</span>
                {locked && <small>Off at school level</small>}
              </label>
            );
          })}
          {isSchool && (
            <p>
              In-app attendance alerts are{' '}
              {data.attendanceEnabled ? 'on' : 'off'}.{' '}
              {manageAttendance && (
                <Link
                  to={
                    roles.some((r) => r === 'admin' || r === 'super_admin')
                      ? '/admin/attendance-notifications'
                      : '/staff/attendance-notifications'
                  }
                >
                  Manage absence policy →
                </Link>
              )}
            </p>
          )}
          {!isSchool && manageAttendance && !school && (
            <p>
              <Link to="/staff/attendance-notifications">
                Manage absence policy →
              </Link>
            </p>
          )}
          {(!isSchool || school) && (
            <div className="ap-actions">
              <button disabled={!dirty || busy} onClick={() => load(true)}>
                {isSchool ? 'Save school settings' : 'Save my preferences'}
              </button>
              <button
                disabled={!dirty || busy}
                onClick={() => {
                  edit(data[scope].muted);
                  fail('');
                }}
              >
                Cancel changes
              </button>
            </div>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button disabled={busy} onClick={() => load()}>
            Reload settings
          </button>
        </p>
      )}
    </details>
  );
}
