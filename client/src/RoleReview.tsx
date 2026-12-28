import type { ManagedRole } from './api';
import './role-review.css';

export const roleLabel = (name: string) =>
  name === 'super_admin' ? 'School Owner' : name.replace(/_/g, ' ');
const readable = (permission: string) =>
  permission.replace(/:/g, ' · ').replace(/_/g, ' ');
export function RoleReview({
  roles,
  original,
  selected,
  change,
  busy,
  save,
}: {
  roles: ManagedRole[];
  original: string[];
  selected: string[];
  change: (ids: string[]) => void;
  busy: boolean;
  save: () => void;
}) {
  const grants = (ids: string[]) =>
    [
      ...new Set(
        roles.filter((r) => ids.includes(r._id)).flatMap((r) => r.permissions),
      ),
    ].sort();
  const before = grants(original),
    after = grants(selected);
  const added = after.filter((p) => !before.includes(p)),
    removed = before.filter((p) => !after.includes(p));
  const changed = roles.some(
    (r) => original.includes(r._id) !== selected.includes(r._id),
  );
  return (
    <div className="role-review">
      <p>
        Choose one or more roles. Shared permissions stay in place while another
        selected role grants them.
      </p>
      <div className="role-choices">
        {roles.map((r) => (
          <label key={r._id}>
            <input
              type="checkbox"
              checked={selected.includes(r._id)}
              disabled={busy}
              onChange={(e) =>
                change(
                  e.target.checked
                    ? [...selected, r._id]
                    : selected.filter((id) => id !== r._id),
                )
              }
            />
            {roleLabel(r.name)}
          </label>
        ))}
      </div>
      <details>
        <summary>{after.length} permissions with these roles</summary>
        <p>Class assignments and account status can limit access.</p>
        <ul>
          {after.map((p) => (
            <li key={p}>{readable(p)}</li>
          ))}
        </ul>
      </details>
      {changed && (
        <div role="status">
          {added.length > 0 && (
            <p>
              <strong>Gains</strong> {added.map(readable).join(', ')}
            </p>
          )}
          {removed.length > 0 && (
            <p>
              <strong>Loses</strong> {removed.map(readable).join(', ')}
            </p>
          )}
          {!added.length && !removed.length && (
            <p>No change to permission grants.</p>
          )}
          {!selected.length && <p>Choose at least one role.</p>}
          <p>Saving signs this account out on all devices.</p>
        </div>
      )}
      <div>
        <button
          type="button"
          disabled={busy || !changed || !selected.length}
          onClick={save}
        >
          {busy ? 'Saving…' : 'Save roles'}
        </button>{' '}
        {changed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => change(original)}
          >
            Discard changes
          </button>
        )}
      </div>
    </div>
  );
}
