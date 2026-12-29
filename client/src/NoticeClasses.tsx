import { useEffect, useState } from 'react';
import { getNoticeClasses, type NoticeClass } from './api';

export function NoticeClasses({
  ids,
  change,
}: {
  ids: string[];
  change: (ids: string[]) => void;
}) {
  const [classes, setClasses] = useState<NoticeClass[]>();
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    getNoticeClasses()
      .then((data) =>
        setClasses(
          data.classes.sort((a, b) =>
            a.name.localeCompare(b.name, 'en', { numeric: true }),
          ),
        ),
      )
      .catch(() => setError(true));
  }, []);
  if (error)
    return <p role="alert">Unable to load classes. Refresh to try again.</p>;
  if (!classes) return <p>Loading classes…</p>;
  if (!classes.length)
    return <p>No classes in the active session. Check academic setup.</p>;
  const visible = classes.filter((c) =>
    [c.name, c.section, c.arm]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const selected = classes.filter((c) => ids.includes(c._id));
  return (
    <fieldset className="wide-field notice-classes">
      <legend>Active session · {ids.length} selected</legend>
      <input
        type="search"
        aria-label="Search classes"
        placeholder="Search by class or section"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div>
        {visible.map((c) => (
          <label key={c._id}>
            <input
              type="checkbox"
              checked={ids.includes(c._id)}
              onChange={(e) =>
                change(
                  e.target.checked
                    ? [...ids, c._id]
                    : ids.filter((x) => x !== c._id),
                )
              }
            />
            {c.name}
          </label>
        ))}
        {!visible.length && 'No matching classes.'}
      </div>
      {ids.length > 0 && (
        <small>
          {selected.map((c) => c.name).join(' · ')}{' '}
          <button type="button" onClick={() => change([])}>
            Clear selection
          </button>
        </small>
      )}
      {selected.length !== ids.length && (
        <p role="alert">
          A saved class is no longer available. Clear the selection and choose
          again.
        </p>
      )}
    </fieldset>
  );
}
