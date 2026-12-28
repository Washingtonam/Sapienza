import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { prepareSession, type SchoolYear } from './api';

export function SessionPreparation({
  years,
  target,
  refresh,
}: {
  years: SchoolYear[];
  target: SchoolYear;
  refresh: () => void;
}) {
  const previous = years
    .filter((y) => new Date(y.endsAt) < new Date(target.startsAt))
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt));
  const [source, select] = useState(previous[0]?._id ?? '');
  const [preview, show] =
    useState<Awaited<ReturnType<typeof prepareSession>>>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [saved, done] = useState(false);
  const path = useLocation().pathname.startsWith('/registrar')
    ? '/registrar/students'
    : '/admin/students';
  if (target.status !== 'planned' || !previous.length) return null;
  const rows = preview?.rows ?? [];
  const creates = rows.filter((r) => r.action === 'Create').length;
  const fills = rows.filter((r) => r.action === 'Fill empty plan').length;
  async function run(token?: string) {
    if (busy) return;
    wait(true);
    fail('');
    done(false);
    try {
      show(await prepareSession(source, target._id, token));
      if (token) {
        done(true);
        refresh();
      }
    } catch (e) {
      show(undefined);
      fail(e instanceof Error ? e.message : 'Unable to prepare session.');
    } finally {
      wait(false);
    }
  }
  return (
    <section className="roll-panel">
      <h3>Prepare {target.name}</h3>
      <p>
        Carry forward classes, arms and planned subjects. Existing classes keep
        their names and any saved plans. Teachers, fees and students stay
        unchanged.
      </p>
      <div className="roll-line">
        <label>
          Copy from
          <select
            disabled={busy}
            value={source}
            onChange={(e) => {
              select(e.target.value);
              show(undefined);
              done(false);
              fail('');
            }}
          >
            {previous.map((y) => (
              <option value={y._id} key={y._id}>
                {y.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="primary"
          disabled={busy}
          onClick={() => run()}
        >
          {busy ? 'Working…' : 'Preview rollover'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <p role="status">
            {saved ? 'Saved. ' : ''}
            {rows.length
              ? creates +
                ' new classes · ' +
                fills +
                ' empty plans filled on approval · ' +
                (rows.length - creates - fills) +
                ' unchanged'
              : 'No classes in the source session.'}
          </p>
          <div className="roll-list">
            {rows.map((r) => (
              <div
                className="roll-line"
                style={{ paddingBlock: 10, borderBottom: '1px solid #d7e4dc' }}
                key={r.id}
              >
                <div>
                  <strong>{r.name}</strong>
                  <br />
                  <small>
                    {r.count} planned subjects ·{' '}
                    {saved && r.action === 'Create'
                      ? 'Created'
                      : saved && r.action === 'Fill empty plan'
                        ? 'Plan filled'
                        : r.action}
                  </small>
                </div>
                {(saved || (!creates && !fills)) && (
                  <Link
                    to={
                      path +
                      '?review=' +
                      r.id +
                      '&destination=' +
                      target._id +
                      '#progression'
                    }
                  >
                    Review students →
                  </Link>
                )}
              </div>
            ))}
          </div>
          {!saved && creates + fills > 0 && (
            <>
              <p>
                Only rows marked Create or Fill empty plan will change. Review
                flagged classes separately.
              </p>
              <button
                className="primary"
                type="button"
                disabled={busy}
                onClick={() => run(preview.token)}
              >
                Apply to {target.name}
              </button>
            </>
          )}
        </>
      )}
    </section>
  );
}
