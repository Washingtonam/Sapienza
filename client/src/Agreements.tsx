import { Remittances } from './Remittances';
import { Allocations } from './Allocations';
import { useEffect, useState } from 'react';
import { ownerRequest, type SchoolSummary } from './api';
import './agreements.css';

const defaults = {
  feeKobo: 500000,
  commissionBps: 2000,
  basis: 'payment',
  minimumBps: 0,
  frequency: 'term',
  upfrontKobo: 0,
  firstWeek: 5,
  reviewWeek: 8,
  finalWeek: 10,
  graceDays: 14,
  offline: true,
  online: false,
};
type Terms = typeof defaults;
type Bank = { bank: string; name: string; number: string };
const labels = {
  bank: 'Bank details updated',
  draft: 'Draft saved',
  sync: 'Invoices checked',
  activate: 'Agreement activated',
  pause: 'Agreement paused',
  discard: 'Draft discarded',
};
type Action = keyof typeof labels;
type RecordState = {
  revision: number;
  active: Terms | null;
  draft: Terms | null;
  previous?: Terms;
  bank?: Bank;
  history: {
    revision: number;
    action: Action;
    at: string;
    terms?: Terms;
    account?: string;
    actor: string;
  }[];
};
const models: Record<string, string> = {
  payment: 'Approved payments',
  enrolment: 'Active enrolment',
  minimum: 'Minimum commitment',
};
const money = (n: number) =>
  (n / 100).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' });
function units(raw: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return NaN;
  const [whole, fraction = ''] = raw.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
function Split({ fee, bps }: { fee: number; bps: number }) {
  if (
    !Number.isSafeInteger(fee) ||
    fee > 100000000000 ||
    !Number.isInteger(bps) ||
    bps > 10000
  )
    return <p>Enter a valid fee and commission.</p>;
  const share = Math.floor((fee * bps + 5000) / 10000);
  return (
    <div className="fa-split">
      <div>
        Technology fee<strong>{money(fee)}</strong>
      </div>
      <div>
        School · {bps / 100}%<strong>{money(share)}</strong>
      </div>
      <div>
        Marthington<strong>{money(fee - share)}</strong>
      </div>
    </div>
  );
}
function Summary({ t }: { t: Terms }) {
  return (
    <>
      <Split fee={t.feeKobo} bps={t.commissionBps} />
      <p>
        Per student per {t.frequency} · {models[t.basis]}
        {t.basis === 'minimum'
          ? ' · ' + t.minimumBps / 100 + '% floor'
          : ''} ·{' '}
        {[t.offline ? 'Offline' : '', t.online ? 'Online' : '']
          .filter(Boolean)
          .join(' + ')}
      </p>
      <p>
        First statement in week {t.firstWeek} · Payment review in week{' '}
        {t.reviewWeek} · Final statement in week {t.finalWeek} · {t.graceDays}{' '}
        days’ grace
      </p>
      <p>Upfront school fee · {money(t.upfrontKobo)}</p>
    </>
  );
}
export function Agreements({
  token,
  school,
  back,
  dashboard=false,
}: {
  token: string;
  school?: SchoolSummary;
  back: () => void;
  dashboard?: boolean;
}) {
  const [record, set] = useState<RecordState>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const [retry, reload] = useState(0);
  const [confirm, ask] = useState<Exclude<Action, 'draft'> | null>(null);
  const [bank, setBank] = useState<Bank>();
  const [fee, setFee] = useState('');
  const [rate, setRate] = useState('');
  const [basis, setBasis] = useState('');
  const code = school?.code;
  useEffect(() => {
    if (confirm || error) window.scrollTo(0, 0);
  }, [confirm, error]);
  useEffect(() => {
    let live = true;
    window.scrollTo(0, 0);
    ownerRequest<RecordState>('agreements', { action: 'read', code }, token)
      .then((r) => {
        if (!live) return;
        const t = r.draft ?? r.active ?? r.previous ?? defaults;
        setFee(String(t.feeKobo / 100));
        setRate(String(t.commissionBps / 100));
        setBasis(t.basis);
        set(r);
        fail('');
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [token, code, retry]);

  async function submit(action: Action, terms?: Terms) {
    if (!record || busy) return;
    wait(true);
    fail('');
    tell('');
    try {
      const changes=await ownerRequest<{updated?:number;review?:number}>(
        'agreements',
        {
          action,
          revision: record.revision,
          code,
          terms,
          bank: action === 'bank' ? bank : undefined,
          confirm: action === 'draft' ? undefined : true,
        },
        token,
      );
      tell(labels[action] + '.' + (changes?.updated===undefined?'': ' Updated '+changes.updated+' invoices. '+changes.review+' charges need review.'));
      ask(null);
      set(undefined);
      reload((n) => n + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save');
      ask(null);
    } finally {
      wait(false);
    }
  }
  function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const field = (key: string) => String(f.get(key) ?? '').trim();
    fail('');
    tell('');
    if (!school) {
      setBank({
        bank: field('bank'),
        name: field('name'),
        number: field('number'),
      });
      ask('bank');
      window.scrollTo(0, 0);
      return;
    }
    const terms = {
      feeKobo: units(fee),
      commissionBps: units(rate),
      basis,
      minimumBps: basis === 'minimum' ? units(field('minimum')) : 0,
      frequency: field('frequency'),
      upfrontKobo: units(field('upfront')),
      firstWeek: Number(field('firstWeek')),
      reviewWeek: Number(field('reviewWeek')),
      finalWeek: Number(field('finalWeek')),
      graceDays: Number(field('graceDays')),
      online: f.has('online'),
      offline: f.has('offline'),
    };
    if (!terms.online && !terms.offline) {
      fail('Select at least one payment method.');
      return;
    }
    if (
      terms.firstWeek > terms.reviewWeek ||
      terms.reviewWeek > terms.finalWeek
    ) {
      fail(
        'The payment review must fall between the first and final statements.',
      );
      return;
    }
    void submit('draft', terms);
  }
  const t = record?.draft ?? record?.active ?? record?.previous ?? defaults;
  const actionNames = {
    bank: 'Save bank details',
    sync: 'Apply to existing invoices',
    activate: 'Activate agreement',
    pause: 'Pause agreement',
    discard: 'Discard draft',
  };
  return (
    <section className="owner-summary fa">
      <button type="button" disabled={busy} onClick={back}>
        ← {dashboard ? 'Financial dashboard' : 'School overview'}
      </button>
      <h2>{school ? 'Financial agreement' : 'Receiving bank account'}</h2>
      <p>
        {school
          ? school.name + ' · ' + code
          : 'Marthington SMS · Nigerian bank transfers'}
      </p>
      {message && <p role="status">{message}</p>}
      {error && (
        <div role="alert">
          {error}{' '}
          <button onClick={() => reload((n) => n + 1)}>
            Reload saved version
          </button>
        </div>
      )}
      {!record ? (
        !error && <p>Loading…</p>
      ) : (
        <>
          {confirm && (
            <div
              className="fa-card fa-confirm"
              role="group"
              aria-label="Confirm change"
            >
              <h3>{actionNames[confirm]}?</h3>
              {confirm === 'bank' && bank ? (
                <>
                  <strong>{bank.name}</strong>
                  <p>
                    {bank.bank} · {bank.number}
                  </p>
                  <p>
                    Check the account number with your bank. This replaces
                    Marthington’s receiving details.
                  </p>
                </>
              ) : confirm === 'activate' && record.draft ? (
                <>
                  <Summary t={record.draft} />
                  <p>
                    This approves the saved terms for {school?.name}. A positive fee updates existing and new invoices once per student per {record.draft.frequency} in active and planned sessions. Paid invoices can show a balance again. Closed sessions, manual charges, frequency conflicts and reductions involving payments require separate review. No payments are collected automatically.
                  </p>
                </>
              ) : (
                <p>
                  {confirm === 'sync' ? 'Apply the current fee once per student per billing period in active and planned sessions? This includes paid invoices. Payments stay recorded and any extra amount becomes outstanding.' : confirm === 'pause'
                    ? 'Future billing will stop using this agreement. Past records remain available.'
                    : 'Remove this draft from use. The current agreement stays unchanged.'}
                </p>
              )}
              <button
                className="sms-action"
                disabled={busy}
                onClick={() => void submit(confirm)}
              >
                Confirm
              </button>
              <button disabled={busy} onClick={() => ask(null)}>
                Cancel
              </button>
            </div>
          )}
          <fieldset key={record.revision} disabled={busy || !!confirm}>
            {school && <Allocations key={school.code} code={school.code} token={token} />}
            {school && <Remittances expanded={dashboard} key={'remit-'+school.code} owner={{code:school.code,token}} />}
            {school && (
              <div className="fa-card">
                <h3>
                  {record.active
                    ? 'Active agreement'
                    : record.history.some((e) => e.action === 'pause')
                      ? 'Agreement paused'
                      : 'No active agreement'}
                </h3>
                {record.active ? (
                  <Summary t={record.active} />
                ) : (
                  <p>No platform charges are enabled for this school.</p>
                )}
                {record.active && !record.draft && (
                  <>{record.active.feeKobo>0 && <button className="sms-action" onClick={()=>ask('sync')}>Apply to existing invoices</button>} <button onClick={() => ask('pause')}>Pause agreement</button></>
                )}
                {record.draft && (
                  <>
                    <hr />
                    <h3>Saved draft</h3>
                    <Summary t={record.draft} />
                    <button
                      className="sms-action"
                      onClick={() => ask('activate')}
                    >
                      Activate saved draft
                    </button>
                    <button onClick={() => ask('discard')}>
                      Discard draft
                    </button>
                  </>
                )}
              </div>
            )}
            <form className="fa-card" onSubmit={save}>
              {school ? (
                <>
                  <h3>
                    {record.draft ? 'Edit draft' : 'Prepare a new agreement'}
                  </h3>
                  <p>
                    These figures are estimates per student. Commission is
                    private and stays off student invoices.
                  </p>
                  <Split fee={units(fee)} bps={units(rate)} />
                  <div className="fa-fields">
                    <label>
                      Technology fee (₦)
                      <input
                        type="number"
                        required
                        min="0"
                        max="1000000000"
                        step="0.01"
                        value={fee}
                        onChange={(e) => setFee(e.target.value)}
                      />
                    </label>
                    <label>
                      School commission (%)
                      <input
                        type="number"
                        required
                        min="0"
                        max="100"
                        step="0.01"
                        value={rate}
                        onChange={(e) => setRate(e.target.value)}
                      />
                    </label>
                    <label>
                      Billing basis
                      <select
                        value={basis}
                        onChange={(e) => setBasis(e.target.value)}
                      >
                        {Object.entries(models).map(([v, n]) => (
                          <option key={v} value={v}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    {basis === 'minimum' && (
                      <label>
                        Minimum commitment (%)
                        <input
                          required
                          type="number"
                          name="minimum"
                          min="0.01"
                          step="0.01"
                          max="100"
                          defaultValue={t.minimumBps / 100 || ''}
                        />
                      </label>
                    )}
                    <label>
                      Billing frequency
                      <select name="frequency" defaultValue={t.frequency}>
                        <option value="term">Every term</option>
                        <option value="session">Every academic session</option>
                      </select>
                    </label>
                    <label>
                      Upfront school fee (₦)
                      <input
                        required
                        name="upfront"
                        type="number"
                        step="0.01"
                        min="0"
                        max="1000000000"
                        defaultValue={t.upfrontKobo / 100}
                      />
                    </label>
                  </div>
                  <p>
                    {basis === 'minimum'
                      ? 'Use the higher of recorded collections or the agreed share of eligible enrolments.'
                      : basis === 'payment'
                        ? 'Recognise the fee as approved payments are recorded, including instalments.'
                        : 'Base the fee on all eligible active enrolments, even when payments are outstanding.'}
                  </p>
                  <h3>Payment methods</h3>
                  <div className="fa-check">
                    <label>
                      <input
                        name="offline"
                        type="checkbox"
                        defaultChecked={t.offline}
                      />{' '}
                      Offline records
                    </label>
                    <label>
                      <input
                        name="online"
                        type="checkbox"
                        defaultChecked={t.online}
                      />{' '}
                      Online payments
                    </label>
                  </div>
                  <p>
                    These settings document the agreement. They do not connect a
                    payment gateway.
                  </p>
                  <h3>Settlement schedule</h3>
                  <div className="fa-fields">
                    {(
                      [
                        ['firstWeek', 'First statement week'],
                        ['reviewWeek', 'Student payment window (weeks)'],
                        ['finalWeek', 'Final statement week'],
                        ['graceDays', 'Remittance grace period (days)'],
                      ] as const
                    ).map(([k, title]) => (
                      <label key={k}>
                        {title}
                        <input
                          type="number"
                          name={k}
                          required
                          min={k === 'graceDays' ? 0 : 1}
                          max={k === 'graceDays' ? 365 : 52}
                          defaultValue={t[k]}
                        />
                      </label>
                    ))}
                  </div>
                  <p>
                    Weeks count from the start of the billing period. No
                    automatic penalties apply.
                  </p>
                  <button className="sms-action">Save draft</button>
                </>
              ) : (
                <>
                  <h3>Marthington bank details</h3>
                  <p>
                    Use the account schools will pay for platform settlements.
                    This does not change any school’s own bank details.
                  </p>
                  <label>
                    Bank name
                    <input
                      name="bank"
                      required
                      minLength={2}
                      maxLength={100}
                      defaultValue={record.bank?.bank}
                    />
                  </label>
                  <label>
                    Account name
                    <input
                      name="name"
                      required
                      minLength={2}
                      maxLength={120}
                      defaultValue={record.bank?.name}
                    />
                  </label>
                  <label>
                    Account number
                    <input
                      name="number"
                      inputMode="numeric"
                      required
                      pattern="[0-9]{10}"
                      maxLength={10}
                      placeholder="10 digits"
                      defaultValue={record.bank?.number}
                    />
                  </label>
                  <button className="sms-action">Review bank details</button>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </form>
          </fieldset>
          {record.history.length > 0 && (
            <div className="fa-card">
              <h3>Recent changes</h3>
              {record.history.map((item) => (
                <details key={item.revision}>
                  <summary>
                    #{item.revision} · {labels[item.action]} ·{' '}
                    {new Date(item.at).toLocaleString('en-GB')}
                  </summary>
                  <p>
                    {item.actor} {item.account}
                  </p>
                  {item.terms && <Summary t={item.terms} />}
                </details>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
