import { DuePicker } from './FeeDates';
import { deadline, feeDate } from './fee-dates';
import { useState } from 'react';
import {
  createFeePlan,
  type FinanceClass,
  type SchoolTerm,
  type FeeStructureRecord,
  type TechnologyFee,
} from './api';
import './fee-planner.css';

type Charge = { name: string; scope: string; amounts: Record<string, string> };
const charge = (name: string): Charge => ({ name, scope: '', amounts: {} });
const presets = [
  'Tuition',
  'Books',
  'Uniform',
  'Shoes',
  'Development levy',
  'PTA levy',
  'Examination fee',
  'Graduation fee',
  'Transport',
  'Boarding',
];
const money = (n: number) => '₦' + n.toLocaleString('en-NG');
const toggle = (arr: string[], id: string) =>
  arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
const level = (c: FinanceClass) => (c.section || 'Other') + ' · ' + c.level;

export function FeePlanner({
  classes,
  terms,
  fees,
  technology,
  initial,
  refresh,
}: {
  classes: FinanceClass[];
  terms: SchoolTerm[];
  fees: FeeStructureRecord[];
  technology?: TechnologyFee;
  initial: string;
  refresh: () => Promise<void>;
}) {
  const years = [
    ...new Map(
      classes
        .filter((c) => c.schoolYearId && c.schoolYearId.status !== 'closed')
        .map((c) => [c.schoolYearId._id, c.schoolYearId]),
    ).values(),
  ];
  const [year, selectYear] = useState(
    () => years.find((y) => y._id === initial)?._id || years[0]?._id || '',
  );
  const [chosen, select] = useState<string[]>([]);
  const [dates, date] = useState<Record<string, string>>({});
  const [name, rename] = useState('School fees');
  const [charges, set] = useState<Charge[]>([charge('Tuition')]);
  const [message, tell] = useState('');
  const [busy, wait] = useState(false);
  const [review, show] = useState('');
  const groups = classes.filter((c) => c.schoolYearId?._id === year);
  const selected = groups.filter((c) => chosen.includes(c._id));
  const periods = terms
    .filter((t) => t.schoolYearId === year)
    .sort((a, b) => a.order - b.order);
  const active = periods.filter((t) => t._id in dates);
  const sections = [...new Set(groups.map((c) => c.section || 'Other'))];
  const sectionKey = (c: FinanceClass) => 'section/' + (c.section || 'Other');
  const selectedSections = [...new Set(selected.map(sectionKey))];
  const scopes = [...new Set(selected.map(level))];
  function patch(i: number, change: Partial<Charge>) {
    set(charges.map((r, j) => (i === j ? { ...r, ...change } : r)));
  }
  function switchYear(id: string) {
    selectYear(id);
    select([]);
    date({});
    set([charge('Tuition')]);
    show('');
    tell('');
  }
  const existing = new Set(
    fees.map((f) => f.classId?._id + '/' + f.termId?._id),
  );
  const sessionCovered = new Set(fees.filter(f=>f.schoolYearId._id===year && f.termId).map(f=>f.classId._id));
  const plan = selected.flatMap((c) =>
    active.map((t) => {
      const items = charges
        .filter(
          (r) =>
            (!r.scope ||
              r.scope === c._id ||
              r.scope === sectionKey(c) ||
              r.scope === level(c)) &&
            Number(r.amounts[t._id]) > 0,
        )
        .map((r) => ({
          name: r.name.trim(),
          amount: Number(r.amounts[t._id]),
        }));
      const skip = existing.has(c._id + '/' + t._id);
      const included = items.length && !skip && technology && (technology.frequency==='term' || !sessionCovered.has(c._id)) ? technology.amount : 0;
      if (included) sessionCovered.add(c._id);
      return {
        included,
        c,
        t,
        items,
        total: items.reduce((n, i) => n + i.amount, 0),
        skip,
      };
    }),
  );
  const next = plan.filter((p) => !p.skip && p.total);
  const invalid = charges.some(
    (r) =>
      !r.name.trim() ||
      /^technology\s*fees?$/i.test(r.name.trim()) ||
      (r.scope &&
        !scopes.includes(r.scope) &&
        !selectedSections.includes(r.scope) &&
        !selected.some((c) => c._id === r.scope)) ||
      !active.some((t) => Number(r.amounts[t._id]) > 0) ||
      active.some(
        (t) =>
          r.amounts[t._id] &&
          (!/^\d{1,10}$/.test(r.amounts[t._id]) ||
            Number(r.amounts[t._id]) > 1000000000),
      ),
  );
  const duplicate = next.some(
    (p) =>
      new Set(p.items.map((i) => i.name.toLowerCase())).size !== p.items.length,
  );
  const issue = !selected.length
    ? 'Select classes to begin.'
    : !active.length
      ? 'Select at least one term.'
      : active.some((t) => !/^\d{4}-\d{2}-\d{2}$/.test(dates[t._id]))
        ? 'Choose a due date for each selected term.'
        : !charges.length || invalid
          ? 'Check each item has a name, a selected class or level and at least one positive whole-naira amount. Leave technology fees out.'
          : duplicate
            ? 'A charge appears twice for the same class and term. Check the item names and class selections.'
            : !next.length
              ? 'No new structures to create. Check existing schedules and amounts.'
              : !name.trim()
                ? 'Enter a schedule name.'
                : next.length > 500
                  ? 'Plan up to 500 schedules at once. Select fewer classes.'
                  : '';
  const payload = {
    schoolYearId: year,
    name: name.trim(),
    schedules: next.map(({ c, t, items }) => ({
      classId: c._id,
      termId: t._id,
      items,
      dueDate:
        dates[t._id] && /^\d{4}-\d{2}-\d{2}$/.test(dates[t._id])
          ? new Date(dates[t._id] + 'T23:59:59+01:00').toISOString()
          : '',
    })),
  };
  const signature = JSON.stringify({payload,technology});
  async function save() {
    if (busy || issue || review !== signature) return;
    wait(true);
    tell('');
    try {
      const result = await createFeePlan(payload);
      show('');
      select([]);
      set([charge('Tuition')]);
      date({});
      await refresh();
      tell(
        result.created +
          ' fee structures created. Existing schedules and invoices are unchanged.',
      );
    } catch (e) {
      tell(
        e instanceof Error
          ? e.message
          : 'Unable to create fee structures. Refresh and check before retrying.',
      );
      show('');
    } finally {
      wait(false);
    }
  }
  if (!years.length)
    return (
      <p>
        Create classes in an active or planned session before planning fees.
      </p>
    );
  return (
    <section className="fp">
      <header>
        <h3>Plan fees across classes</h3>
        <p>
          Set shared charges once, then choose the terms and classes that pay
          each extra.
        </p>
      </header>
      <fieldset disabled={busy}>
        {!review ? (
          <>
            <h4>
              <span className="fp-number">1</span> Choose classes
            </h4>
            <label>
              Session
              <select value={year} onChange={(e) => switchYear(e.target.value)}>
                {years.map((y) => (
                  <option key={y._id} value={y._id}>
                    {y.name} · {y.status}
                  </option>
                ))}
              </select>
            </label>
            <div className="fp-actions">
              {sections.map((section) => {
                const ids = groups
                  .filter((c) => (c.section || 'Other') === section)
                  .map((c) => c._id);
                const all = ids.every((id) => chosen.includes(id));
                return (
                  <button
                    key={section}
                    aria-pressed={all}
                    onClick={() =>
                      select(
                        all
                          ? chosen.filter((id) => !ids.includes(id))
                          : [...new Set([...chosen, ...ids])],
                      )
                    }
                  >
                    {section} ({ids.length})
                  </button>
                );
              })}
              <button onClick={() => select(groups.map((c) => c._id))}>
                Select all
              </button>
              <button onClick={() => select([])}>Clear</button>
            </div>
            <details>
              <summary>
                Choose individual classes or arms · {selected.length} selected
              </summary>
              <div className="fp-options">
                {groups.map((c) => (
                  <label key={c._id}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(c._id)}
                      onChange={() => select(toggle(chosen, c._id))}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </details>
            <h4>
              <span className="fp-number">2</span> Select terms and due dates
            </h4>
            {!periods.length && <p>Set up terms for this session first.</p>}
            {!!periods.length && (
              <p>
                Choose the terms to bill. The default deadline is four weeks
                after each term starts.
              </p>
            )}
            <div className="due-terms">
              {periods.map((t) => (
                <div key={t._id}>
                  <button
                    aria-pressed={t._id in dates}
                    onClick={() => {
                      const copy = { ...dates };
                      if (t._id in dates) delete copy[t._id];
                      else copy[t._id] = deadline(t.startsAt);
                      date(copy);
                    }}
                  >
                    {t.name}
                  </button>
                  {t._id in dates ? (
                    <DuePicker
                      term={t}
                      value={dates[t._id]}
                      change={(value) => date({ ...dates, [t._id]: value })}
                    />
                  ) : (
                    <small>
                      {t.startsAt
                        ? 'Starts ' + feeDate(t.startsAt)
                        : 'Choose a custom due date'}
                    </small>
                  )}
                </div>
              ))}
            </div>
            {active.length > 0 && selected.length > 0 && (
              <>
                <h4>
                  <span className="fp-number">3</span> Set charges per student
                </h4>
                <p>
                  Blank amounts are skipped. Include books, uniforms or shoes
                  only if every student in the chosen classes pays. New
                  enrolments can generate invoices automatically.
                </p>
                <div className="fp-grid">
                  <label>
                    Schedule name
                    <input
                      value={name}
                      maxLength={100}
                      onChange={(e) => rename(e.target.value)}
                    />
                  </label>
                  {!!fees.length && (
                    <label>
                      Reuse a saved structure
                      <select
                        value=""
                        onChange={(e) => {
                          const f = fees.find((x) => x._id === e.target.value);
                          if (
                            f &&
                            confirm(
                              'Replace draft charges with these items for the first selected term?',
                            )
                          )
                            set(
                              f.items.map((i) => ({
                                ...charge(i.name),
                                amounts: { [active[0]._id]: String(i.amount) },
                              })),
                            );
                        }}
                      >
                        <option value="">Copy items and prices…</option>
                        {fees.map((f) => (
                          <option value={f._id} key={f._id}>
                            {f.schoolYearId?.name} · {f.classId?.name} ·{' '}
                            {f.termId?.name} · {f.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {technology && <section className="fp-fixed">
                  <strong>Technology fee · Included</strong>
                  <small>Set by Marthington · Once per student per {technology.frequency}</small>
                  <div className="fp-grid">
                    {(technology.frequency==='term'?active:[active[0]]).map(t=>
                      <label key={t._id}>{technology.frequency==='term'?t.name:'Session'}
                        <input readOnly value={money(technology.amount)} aria-label={'Technology fee · '+t.name}/>
                      </label>)}
                  </div>
                  {selected.length===1 && plan.filter(p=>!p.skip && p.total).map(p=>
                    <strong key={p.t._id}>{p.t.name} total · {money(p.total+p.included)}</strong>)}
                </section>}
                <div className="fp-actions">
                  {[...presets, 'Custom'].map((x) => (
                    <button
                      key={x}
                      disabled={charges.length >= 40}
                      onClick={() =>
                        set([...charges, charge(x === 'Custom' ? '' : x)])
                      }
                    >
                      + {x}
                    </button>
                  ))}
                </div>
                {charges.map((r, i) => (
                  <div className="fp-charge" key={i}>
                    <div className="fp-grid">
                      <label>
                        Item
                        <input
                          maxLength={100}
                          value={r.name}
                          onChange={(e) => patch(i, { name: e.target.value })}
                        />
                      </label>
                      <label>
                        Applies to
                        <select
                          value={r.scope}
                          onChange={(e) => patch(i, { scope: e.target.value })}
                        >
                          <option value="">All selected classes</option>
                          {r.scope &&
                            !scopes.includes(r.scope) &&
                            !selectedSections.includes(r.scope) &&
                            !selected.some((c) => c._id === r.scope) && (
                              <option value={r.scope}>Reselect class</option>
                            )}
                          <optgroup label="Section">
                            {selectedSections.map((k) => (
                              <option key={k} value={k}>
                                {k.slice(8)}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Level including all arms">
                            {scopes.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Individual class">
                            {selected.map((c) => (
                              <option value={c._id} key={c._id}>
                                {c.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </label>
                      {active.map((t) => (
                        <label key={t._id}>
                          {t.name} (₦)
                          <input
                            inputMode="numeric"
                            placeholder="Skip"
                            value={r.amounts[t._id] ?? ''}
                            onChange={(e) =>
                              patch(i, {
                                amounts: {
                                  ...r.amounts,
                                  [t._id]: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <div className="fp-actions">
                      {active.length > 1 && (
                        <button
                          disabled={!r.amounts[active[0]._id]}
                          onClick={() =>
                            patch(i, {
                              amounts: {
                                ...r.amounts,
                                ...Object.fromEntries(
                                  active.map((t) => [
                                    t._id,
                                    r.amounts[active[0]._id],
                                  ]),
                                ),
                              },
                            })
                          }
                        >
                          Repeat {active[0].name} amount
                        </button>
                      )}
                      <button
                        onClick={() => set(charges.filter((_, j) => i !== j))}
                      >
                        Remove item
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
            {issue && <p>{issue}</p>}
            <button
              className="fp-primary"
              disabled={!!issue}
              onClick={() => {
                show(signature);
                tell('');
              }}
            >
              Review {next.length} structures
            </button>
          </>
        ) : (
          <>
            <h4>
              Review · {years.find((y) => y._id === year)?.name} · {name}
            </h4>
            <p>
              {next.length} new structures · {plan.filter((p) => p.skip).length}{' '}
              already set · {plan.filter((p) => !p.skip && !p.total).length}{' '}
              without charges. Only new structures will be saved.
            </p>
            {technology && (
              <p>
                Totals include the {money(technology.amount)} technology fee once per student per {technology.frequency}.
              </p>
            )}
            <div className="fp-review">
              {plan.map(({ c, t, items, skip, total, included }) => (
                <details key={c._id + t._id}>
                  <summary>
                    {c.name} · {t.name}{' '}
                    <b>
                      {skip
                        ? 'Already set (skipped)'
                        : total
                          ? money(total+included)
                          : 'No charge (skipped)'}
                    </b>
                  </summary>
                  {!skip && (
                    <>
                      {!!included && <p>Technology fee · {money(included)}</p>}
                      <p>Due {feeDate(dates[t._id])}</p>
                      {items.map((i) => (
                        <p key={i.name}>
                          {i.name} · {money(i.amount)}
                        </p>
                      ))}
                    </>
                  )}
                </details>
              ))}
            </div>
            <p>
              Amounts are per student. This creates fee structures only.
              Existing invoices stay unchanged.
            </p>
            {signature !== review && (
              <p role="alert">Schedules changed. Go back and review again.</p>
            )}
            <button onClick={() => show('')}>Back to edit</button>{' '}
            <button
              className="fp-primary"
              disabled={!!issue || signature !== review}
              onClick={save}
            >
              {busy ? 'Saving…' : 'Create ' + next.length + ' structures'}
            </button>
          </>
        )}
      </fieldset>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
