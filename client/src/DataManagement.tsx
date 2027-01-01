import {FinanceReset} from './FinanceReset';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  applyRecords,
  recordDirectory,
  reviewRecords,
  type RecordDirectory,
  type RecordPreview,
  type RecordSelection,
} from './api';
import './data-management.css';

const categories = {
  attendance: 'Attendance & delivery logs',
  billing: 'Unpaid invoices & failed payments',
  results: 'Assessments, grades & report cards',
  coursework: 'Assignments, exams & submissions',
  clocks: 'Staff time logs',
  support: 'Support tickets',
  maintenance: 'Maintenance requests',
  guardians: 'Guardian links',
};
const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
const date = (s: string) => new Date(s).toLocaleString('en-GB');
const labels = {
  archive: 'Archive',
  delete: 'Move to recycle bin',
  reset: 'Reset test data',
  restore: 'Restore batch',
  purge: 'Delete permanently',
};
function Counts({ counts }: { counts: Record<string, number> }) {
  return (
    <ul className="dm-counts">
      {Object.entries(counts).map(([k, n]) => (
        <li key={k}>
          {k === 'Class' ? 'Class teacher links' : k.replace(/([a-z])([A-Z])/g, '$1 $2')} <b>{n}</b>
        </li>
      ))}
    </ul>
  );
}

export function DataManagement() {
  const [params] = useSearchParams();
  const [data, setData] = useState<RecordDirectory>();
  const [tab, setTab] = useState('People');
  const [kind, filter] = useState('All');
  const [q, search] = useState(params.get('account') || '');
  const [users, select] = useState<string[]>([]);
  const [groups, choose] = useState<string[]>([]);
  const [review, setReview] = useState<{ selection: RecordSelection; impact: RecordPreview }>();
  const [confirmation, type] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [notice, notify] = useState('');
  async function load() {
    try {
      setData(await recordDirectory());
    } catch (e) {
      fail((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function preview(selection: RecordSelection) {
    wait(true);
    fail('');
    notify('');
    type('');
    try {
      setReview({ selection, impact: await reviewRecords(selection) });
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function confirm() {
    if (!review || confirmation !== review.impact.phrase) return;
    wait(true);
    fail('');
    try {
      const result = await applyRecords(review.selection, review.impact.review, confirmation);
      if (!result.done) throw new Error('Unable to verify completion. Reload before retrying.');
      notify(labels[review.selection.action] + ' completed. The audit trail has been updated.');
      setReview(undefined);
      select([]);
      choose([]);
      search('');
      setData(undefined);
      setTab('Recovery');
      await load();
    } catch (e) {
      fail((e as Error).message);
      setReview(undefined);
      await load();
    } finally {
      wait(false);
    }
  }
  const people =
    data?.people.filter(
      (p) =>
        (kind === 'All' || p.kind === kind) &&
        [p.name, p.code, p.id].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())),
    ) || [];
  const available = people.filter((p) => !p.locked).map((p) => p.id);
  const all = available.length > 0 && available.every((key) => users.includes(key));
  const reset = tab === 'Test reset';
  return (
    <section className="dm">
      <header>
        <small>PEOPLE &amp; ACCESS</small>
        <h2>Data management</h2>
        <p>
          Manage school records and their linked accounts. To block sign-in only, use{' '}
          <Link to="/admin/users">Users &amp; roles</Link>.
        </p>
      </header>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            onClick={() => {
              fail('');
              void load();
            }}
          >
            Refresh
          </button>
        </p>
      )}
      {data?.financeTest && <FinanceReset/>}
      {!data && !error && <p>Loading records…</p>}
      {data && (
        <fieldset disabled={busy}>
          <legend>Record controls</legend>
          {review ? (
            <article>
              <button onClick={() => setReview(undefined)}>← Back to selection</button>
              <h3>{labels[review.selection.action]} · review impact</h3>
              <p>
                {
                  {
                    archive:
                      'Records leave active lists and sign-in stops. This archive is kept until restored.',
                    delete:
                      'Records leave active lists and sign-in stops. Restore the batch for at least 30 days. Permanent deletion requires a separate action.',
                    reset:
                      'Selected people and their linked records will be removed. Selected categories cover the entire school. A recovery copy is kept for at least 30 days.',
                    restore:
                      'Restore the whole batch, including previous login access and class assignments. Conflicts stop the restore.',
                    purge:
                      'This permanently erases the recovery copy. You cannot undo it here. Audit history remains.',
                  }[review.selection.action]
                }
              </p>
              {review.selection.groups?.length ? (
                <p role="alert">
                  School-wide categories ·{' '}
                  {review.selection.groups.map((k) => categories[k as keyof typeof categories]).join(', ')}
                </p>
              ) : null}
              <h4>{review.impact.people.length} selected accounts</h4>
              <div className="dm-list">
                {review.impact.people.map((p) => (
                  <p key={p.id}>
                    {p.name} · {p.kind} · {p.code}
                  </p>
                ))}
              </div>
              <Counts counts={review.impact.counts} />
              <p>
                School settings, class definitions and audit history stay in place. Class teacher links are
                detached on removal. Shared historical references and uploaded files are retained.
              </p>
              {review.impact.issues.length ? (
                review.impact.issues.map((x) => (
                  <p role="alert" key={x}>
                    {x}
                  </p>
                ))
              ) : (
                <>
                  <label>
                    Type <b>{review.impact.phrase}</b> to confirm
                    <input autoComplete="off" value={confirmation} onChange={(e) => type(e.target.value)} />
                  </label>
                  <button
                    className="dm-danger"
                    disabled={confirmation !== review.impact.phrase}
                    onClick={confirm}
                  >
                    {busy ? 'Working…' : labels[review.selection.action]}
                  </button>
                </>
              )}
            </article>
          ) : (
            <>
              <nav>
                {['People', 'Recovery', ...(data.root ? ['Test reset'] : [])].map((t) => (
                  <button
                    aria-pressed={t === tab}
                    key={t}
                    onClick={() => {
                      setTab(t);
                      select([]);
                      choose([]);
                      notify('');
                      fail('');
                    }}
                  >
                    {t}
                  </button>
                ))}
              </nav>
              {tab === 'Recovery' ? (
                <article>
                  <h3>Archive &amp; recycle bin</h3>
                  <p>
                    Restore a batch together. Archives have no expiry. Recycle bin entries remain until a
                    School Owner permanently deletes them after 30 days.
                  </p>
                  {!data.batches.length && <p>No batches available.</p>}
                  {data.batches.map((b) => (
                    <details key={b._id}>
                      <summary>
                        {date(b.createdAt)} · {labels[b.action as keyof typeof labels]} · {b.people.length}{' '}
                        accounts
                      </summary>
                      <p>{b.people.map((p) => p.name).join(', ')}</p>
                      <Counts counts={b.counts} />
                      <button onClick={() => preview({ action: 'restore', batch: b._id })}>
                        Review restore
                      </button>
                      {data.root && b.purgeAfter && (
                        <>
                          <p>Eligible for permanent removal from {date(b.purgeAfter)}</p>
                          <button
                            disabled={Date.now() < Date.parse(b.purgeAfter)}
                            onClick={() => preview({ action: 'purge', batch: b._id })}
                          >
                            Review permanent deletion
                          </button>
                        </>
                      )}
                    </details>
                  ))}
                </article>
              ) : reset && !data.test ? (
                <article>
                  <h3>Test reset is locked</h3>
                  <p>
                    School-wide reset requires a dedicated test database and server configuration. Never
                    enable it on a school database containing real records.
                  </p>
                </article>
              ) : (
                <article>
                  <h3>{reset ? 'Select test accounts' : 'Students, staff & guardians'}</h3>
                  <p>
                    Administrator and shared accounts are protected. Selecting a person includes linked
                    records. Review the full list before confirming.
                  </p>
                  <div className="dm-line">
                    <input
                      type="search"
                      aria-label="Search people"
                      placeholder="Search name or ID"
                      value={q}
                      onChange={(e) => search(e.target.value)}
                    />
                    <select aria-label="Filter by role" value={kind} onChange={(e) => filter(e.target.value)}>
                      {['All', 'Student', 'Staff', 'Guardian'].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <button
                      disabled={!available.length}
                      onClick={() =>
                        select(
                          all
                            ? users.filter((u) => !available.includes(u))
                            : [...new Set([...users, ...available])],
                        )
                      }
                    >
                      {all ? 'Deselect' : 'Select'} eligible results ({available.length})
                    </button>
                  </div>
                  <div className="dm-list">
                    {!people.length && <p>No matching profiles.</p>}
                    {people.map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          disabled={p.locked}
                          checked={users.includes(p.id)}
                          onChange={() => select(toggle(users, p.id))}
                        />
                        <span>
                          {p.name}
                          <small>
                            {p.kind} · {p.code}
                          </small>
                        </span>
                        <b>{p.locked ? 'Protected' : p.status}</b>
                      </label>
                    ))}
                  </div>
                  {reset && (
                    <>
                      <h4>Optional school-wide cleanup</h4>
                      <p role="alert">
                        These categories affect everyone, even people outside your selection. Leave unchecked
                        to remove only linked records.
                      </p>
                      {Object.entries(categories).map(([key, label]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={groups.includes(key)}
                            onChange={() => choose(toggle(groups, key))}
                          />
                          {label}
                        </label>
                      ))}
                    </>
                  )}
                  <div className="dm-line">
                    <strong>{users.length} selected across filters</strong>
                    <button
                      onClick={() => {
                        select([]);
                        choose([]);
                      }}
                    >
                      Clear
                    </button>
                    {users.length > 200 ? (
                      <p>Select up to 200 people.</p>
                    ) : reset ? (
                      <button
                        disabled={!users.length && !groups.length}
                        onClick={() => preview({ action: 'reset', users, groups })}
                      >
                        Review test reset
                      </button>
                    ) : (
                      <>
                        <button
                          disabled={!users.length}
                          onClick={() => preview({ action: 'archive', users })}
                        >
                          Review archive
                        </button>
                        {data.root && (
                          <button
                            disabled={!users.length}
                            onClick={() => preview({ action: 'delete', users })}
                          >
                            Review deletion
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              )}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
