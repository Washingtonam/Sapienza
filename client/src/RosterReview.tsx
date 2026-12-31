import { useEffect } from 'react';
import { downloadCsv } from './csv-utils';
import './roster-review.css';

export type Outcome = { rowNumber: number; status: string; detail: string };
export function skipped(
  rows: { rowNumber: number; issues: string[] }[],
): Outcome[] {
  return rows
    .filter((row) => row.issues.length)
    .map((row) => ({
      rowNumber: row.rowNumber,
      status: 'Skipped',
      detail: row.issues.join(' '),
    }));
}
function download(kind: string, results: Outcome[]) {
  downloadCsv(kind + '-row-report.csv', [
    ['sourceRow', 'status', 'details'],
    ...[...results]
      .sort((a, b) => a.rowNumber - b.rowNumber)
      .map((r) => [String(r.rowNumber), r.status, r.detail]),
  ]);
}
export function RosterReport({
  kind,
  results,
}: {
  kind: string;
  results: Outcome[];
}) {
  if (!results.length) return null;
  const issues = results.filter(
    (r) => r.status === 'Skipped' || r.status === 'Check',
  );
  return (
    <div className="roster-check">
      <strong>
        {results.length} rows processed · {issues.length} to check
      </strong>
      <button type="button" onClick={() => download(kind, results)}>
        Download row report
      </button>
      {issues.length > 0 && (
        <details>
          <summary>Review rows before retrying</summary>
          <p>
            Check the register before retrying an unconfirmed save. Submit only
            the rows that still need work.
          </p>
          <ul>
            {issues.map((r) => (
              <li key={r.rowNumber}>
                Row {r.rowNumber} · {r.status} · {r.detail}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
export function ReviewTools({
  rows,
  kind,
  filtered,
  toggle,
  progress,
}: {
  rows: { rowNumber: number; issues: string[]; warnings?: string[] }[];
  kind: string;
  filtered: boolean;
  toggle: (v: boolean) => void;
  progress: number | null;
}) {
  const problems = rows.filter((r) => r.issues.length || r.warnings?.length);
  const valid = rows.filter((r) => !r.issues.length).length;
  useEffect(() => {
    if (progress === null) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [progress !== null]);
  if (progress !== null)
    return (
      <div className="roster-check" role="status">
        <progress max={valid} value={progress} /> {progress} of {valid}{' '}
        uploaded. Keep this page open until the upload finishes.
      </div>
    );
  if (!problems.length) return null;
  return (
    <div className="roster-check">
      <button
        type="button"
        aria-pressed={filtered}
        onClick={() => toggle(!filtered)}
      >
        {filtered
          ? 'Show all rows'
          : 'Show flagged rows (' + problems.length + ')'}
      </button>
      <button
        type="button"
        onClick={() =>
          download(
            kind,
            problems.map((r) => ({
              rowNumber: r.rowNumber,
              status: r.issues.length ? 'Blocked' : 'Warning',
              detail: [...r.issues, ...(r.warnings || [])].join(' '),
            })),
          )
        }
      >
        Download checks
      </button>
      <small>
        Filtering changes the preview only. All valid rows will be imported.
      </small>
    </div>
  );
}
