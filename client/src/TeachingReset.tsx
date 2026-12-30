import { useState } from 'react';
import {
  confirmTeachingReset,
  previewTeachingReset,
  type SchoolYear,
} from './api';
import './teaching.css';

export function TeachingReset({
  year,
  busy,
  wait,
  reload,
}: {
  year: SchoolYear;
  busy: boolean;
  wait: (v: boolean) => void;
  reload: () => void;
}) {
  const [plan, set] =
    useState<Awaited<ReturnType<typeof previewTeachingReset>>>();
  const [message, tell] = useState('');
  const [checked, check] = useState(false);
  async function review() {
    wait(true);
    tell('');
    check(false);
    try {
      set(await previewTeachingReset(year._id));
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Could not check assignments.');
    } finally {
      wait(false);
    }
  }
  async function clear() {
    if (!checked || !plan || busy) return;
    wait(true);
    try {
      const result = await confirmTeachingReset(year._id, plan.token);
      tell(
        result.deletedCount +
          ' assignments removed from ' +
          year.name +
          '. Teacher accounts were kept.',
      );
      reload();
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Refresh before trying again.');
    } finally {
      set(undefined);
      wait(false);
    }
  }
  return (
    <div className="ta-reset">
      {!plan ? (
        <button disabled={busy} onClick={review}>
          Reset assignments
        </button>
      ) : (
        <div className="ta-confirm">
          <strong>Reset subject teachers for {year.name}?</strong>
          <p>
            {plan.count} assignments can be removed across all classes,
            including results hidden by search. {plan.protectedCount} linked to
            timetables will stay.
          </p>
          <p>
            Teachers lose access through removed assignments. Staff accounts,
            class teachers and subject plans stay unchanged.
          </p>
          {plan.count > 0 && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => check(e.target.checked)}
                />{' '}
                I understand this cannot be undone.
              </label>
              <button disabled={!checked || busy} onClick={clear}>
                Remove {plan.count} assignments
              </button>
            </>
          )}
          <button disabled={busy} onClick={() => set(undefined)}>
            Cancel
          </button>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
