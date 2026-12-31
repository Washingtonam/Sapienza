import { useEffect, useState } from 'react';
import { request } from './api';
import { downloadCsv } from './csv-utils';
import './import-history.css';
type Kind = 'students' | 'staff' | 'parents';
type Job = {
  _id: string;
  kind: Kind;
  label: string;
  created: string;
  status: string;
  done: number;
  failed: number;
  total: number;
  message?: string;
};
type Item = {
  rowNumber: number;
  body: object;
  loginCode?: string;
  className?: string;
};
const endpoint = (kind: Kind) => '/imports/' + kind;
function post<T>(path: string, body: object) {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
export async function queueRoster(
  kind: Kind,
  label: string,
  rows: Item[],
  advance: (n: number) => void,
) {
  const bytes = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    bytes.encode(JSON.stringify(rows)),
  );
  const fingerprint = Array.from(new Uint8Array(digest), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
  const path = endpoint(kind);
  const job = await post<Job>(path, { label, total: rows.length, fingerprint });
  if (!job._id)
    throw Error('Import service unavailable. Please try again later.');
  if (job.status === 'uploading') {
    for (let start = 0; start < rows.length;) {
      let part = rows.slice(start, start + 500);
      while (bytes.encode(JSON.stringify(part)).length > 900000) {
        if (part.length === 1)
          throw Error('Check oversized data in row ' + part[0].rowNumber);
        part = part.slice(0, Math.ceil(part.length / 2));
      }
      await post(path + '/' + job._id + '/part', { start, rows: part });
      start += part.length;
      advance(start);
    }
    await post(path + '/' + job._id + '/start', {});
  }
  window.dispatchEvent(new Event('roster-change'));
  return job.status === 'uploading'
    ? 'Upload received. Processing continues in the background.'
    : 'This roster is already in your import history. No new job was created.';
}
export function ImportHistory({
  kind,
  onComplete,
}: {
  kind: Kind;
  onComplete: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [expanded, expand] = useState(false);
  const [callback] = useState(() => ({ current: onComplete }));
  callback.current = onComplete;
  useEffect(() => {
    let alive = true,
      seq = 0,
      timer: number;
    let previous: Job[] = [];
    async function refresh() {
      const index = ++seq;
      clearTimeout(timer);
      try {
        const data = await request<{ jobs: Job[] }>(endpoint(kind));
        if (!alive || index !== seq) return;
        const list = data.jobs;
        if (
          list.some(
            (j) =>
              j.status === 'complete' &&
              previous.some((p) => p._id === j._id && p.status !== 'complete'),
          )
        ) {
          setNotice(
            'Import finished. Download your report and store the credentials privately.',
          );
          callback.current();
        }
        previous = list;
        setJobs(list);
        if (list.some((j) => ['running', 'queued'].includes(j.status)))
          timer = window.setTimeout(refresh, 5000);
      } catch {
        if (alive && index === seq) {
          setError('Import history unavailable. Retrying…');
          timer = window.setTimeout(refresh, 30000);
        }
      }
    }
    void refresh();
    window.addEventListener('roster-change', refresh);
    return () => {
      alive = false;
      clearTimeout(timer);
      window.removeEventListener('roster-change', refresh);
    };
  }, [kind, callback]);
  async function action(job: Job, retry = false) {
    setBusy(true);
    setError('');
    const path = endpoint(kind) + '/' + job._id;
    try {
      if (retry) {
        await post(path + '/retry', {});
        setNotice('Resuming unfinished rows.');
        window.dispatchEvent(new Event('roster-change'));
        return;
      }
      const output = [
        [
          'row',
          'status',
          'classOrRole',
          'firstName',
          'lastName',
          'email',
          'loginCode',
          'temporaryPassword',
          'guardianEmail',
          'guardianPassword',
          'details',
        ],
      ];
      for (let start = 0; start < job.total; start += 500) {
        const { rows } = await post<{ rows: (string[] | null)[] }>(
          path + '/results',
          { start },
        );
        for (const row of rows)
          if (row) output.push(row.map((v) => String(v ?? '')));
      }
      downloadCsv(kind + '-' + job._id.slice(0, 8) + '-private.csv', output);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  if (!jobs.length && !error) return null;
  return (
    <section className="roster-history">
      <strong>Your {kind} imports · last 7 days</strong>
      <small>
        Download credentials within seven days of upload. Keep the CSV private.
      </small>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {jobs.slice(0, expanded ? jobs.length : 3).map((j) => (
        <article key={j._id}>
          <div>
            <strong>{j.label}</strong> · {new Date(j.created).toLocaleString()}{' '}
            · {j.status}
            {j.status === 'uploading' ? (
              <p>Select the same file and settings to finish uploading.</p>
            ) : (
              <>
                <progress value={j.done} max={j.total} />
                <small>
                  {j.done - j.failed} successful · {j.failed} failed ·{' '}
                  {j.total - j.done} remaining
                </small>
              </>
            )}
            {j.message && <p>{j.message}</p>}
          </div>
          {j.done > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void action(j)}
            >
              Report &amp; credentials
            </button>
          )}
          {(j.status === 'paused' ||
            (j.status === 'complete' && j.failed > 0)) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void action(j, true)}
            >
              {j.status === 'paused' ? 'Resume' : 'Retry failed rows'}
            </button>
          )}
        </article>
      ))}
      {jobs.length > 3 && (
        <button type="button" onClick={() => expand(!expanded)}>
          {expanded ? 'Show fewer' : 'Show all imports'}
        </button>
      )}
    </section>
  );
}
