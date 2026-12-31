import { useEffect, useState, useRef } from 'react';
import { ownerRequest, schoolRemittances } from './api';
import './remittances.css';

type Entry = {
  receipt: number;
  amount: number;
  reference: string;
  date: string;
  status: 'pending' | 'confirmed' | 'rejected';
  note?: string;
  reviewed?: string;
};
type Report = {
  collected?:number;schoolShare?:number;studentPending:number;missingCount:number;unbilled:number;
  revision: number;
  bank?: { bank: string; number: string; name: string };
  bankRevision?: number;
  earned: number;
  pending: number;
  confirmed: number;
  credit: number;
  outstanding: number;
  available: number;
  exceptions: number;
  records: Entry[];
};
type Owner = { code: string; token: string };
const money = (n: number) =>
  (n / 100).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' });
const src = (data: string) => 'data:image/jpeg;base64,' + data;
async function compress(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10000000
  )
    throw Error('Choose a JPG, PNG or WebP image up to 10 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55, 0.4]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
      if (data && data.length <= 850000) return data;
    }
    throw Error('Crop the image to just the receipt and try again.');
  } finally {
    bitmap.close();
  }
}

export function Remittances({ owner, expanded = false }: { owner?: Owner; expanded?:boolean }) {
  const [report, set] = useState<Report>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  const [image, preview] = useState('');
  const [opened, show] = useState<{ id: number; image: string }>();
  const [loaded, ready] = useState(false);
  const [attempt, retry] = useState(0);
  const [visible, expand] = useState(expanded || !owner);
  const call = <T,>(body: object) =>
    owner
      ? ownerRequest<T>(
          'remittances',
          { code: owner.code, ...body },
          owner.token,
        )
      : schoolRemittances<T>(body);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    wait(true);
    fail('');
    show(undefined);
    preview('');
    set(undefined);
    call<Report>({ action: 'read' })
      .then((data) => {
        if (live) set(data);
      })
      .catch((e) => {
        if (live) fail(e.message);
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [attempt, owner?.code, owner?.token, visible]);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail('');
    tell('');
    try {
      await work();
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : 'Unable to complete this action. Refresh and check the history.',
      );
    } finally {
      wait(false);
    }
  }
  function save(body: object, text: string) {
    void run(async () => {
      await call({ ...body, revision: report!.revision });
      tell(text);
      retry((v) => v + 1);
    });
  }
  const feedback = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error || message)
      feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [error, message]);
  const notice = (
    <>
      {error && (
        <p ref={feedback} role="alert">
          {error}
        </p>
      )}
      {message && (
        <p ref={feedback} role="status">
          {message}
        </p>
      )}
    </>
  );
  return (
    <section className="remit">
      <header>
        <div>
          <small>MARTHINGTON SMS</small>
          <h2>Remittances</h2>
        </div>
        {visible ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              tell('');
              retry((v) => v + 1);
            }}
          >
            {busy ? 'Working…' : 'Refresh'}
          </button>
        ) : (
          <button type="button" onClick={() => expand(true)}>
            Review remittances
          </button>
        )}
      </header>
      {visible && (
        <>
          {notice}
          {report && (
            <>
              <h3>Student technology fees</h3>
              <div className="remit-totals">
                <div>Outstanding from students<strong>{money(report.studentPending??0)}</strong></div>
                <div>Collected<strong>{money(report.collected??report.earned+(report.schoolShare??0))}</strong></div>
                <div>School commission<strong>{money(report.schoolShare??0)}</strong></div>
              </div>
              <h3>School remittances</h3>
              <div className="remit-totals">
                <div>
                  Owed to Marthington<strong>{money(report.outstanding)}</strong>
                </div>
                <div>
                  Awaiting review<strong>{money(report.pending)}</strong>
                </div>
                <div>
                  Confirmed<strong>{money(report.confirmed)}</strong>
                </div>
              </div>
              <p>
                Marthington’s share across all periods is{' '}
                <b>{money(report.earned)}</b>. Only confirmed transfers reduce
                the outstanding balance.
              </p>
              {report.studentPending>0&&<div className="bursar-context-note">

                <p>Unpaid student fees are separate from the amount the school owes Marthington. Only confirmed collections count towards remittance.</p>
                {report.missingCount>0&&<p>{money(report.unbilled)} is pending on {report.missingCount} existing invoices. {!owner&&<a href="/admin/finance/invoices">Review pending fees</a>}</p>}
              </div>}
              {report.credit > 0 && (
                <p>
                  Credit after adjustments <b>{money(report.credit)}</b>
                </p>
              )}
              {report.exceptions > 0 && (
                <p role="alert">
                  {report.exceptions} invoices excluded pending reconciliation.
                  Totals may change.
                </p>
              )}
              {!owner && (
                <>
                  <h3>Transfer to Marthington</h3>
                  <p>
                    Remaining after pending transfers{' '}
                    <strong>{money(report.available)}</strong>
                  </p>
                  {report.bank ? (
                    <div className="remit-bank">
                      <b>{report.bank.name}</b>
                      <br />
                      {report.bank.bank} · <strong>{report.bank.number}</strong>
                    </div>
                  ) : (
                    <p>
                      Marthington has not provided bank details yet. Contact the
                      platform owner before transferring funds.
                    </p>
                  )}
                  {report.bank && report.available > 0 && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget);
                        if (
                          !/^[a-zA-Z0-9][a-zA-Z0-9 ._\/-]{2,99}$/.test(
                            String(data.get('reference')).trim(),
                          )
                        ) {
                          fail(
                            'Use a bank reference starting with a letter or number. Spaces, dots, underscores, slashes and hyphens are allowed.',
                          );
                          return;
                        }
                        const amount = Math.round(
                          Number(data.get('amount')) * 100,
                        );
                        if (
                          window.confirm(
                            'Submit proof for ' +
                              money(amount) +
                              '? This does not send money.',
                          )
                        )
                          save(
                            {
                              action: 'submit',
                              bankRevision: report.bankRevision,
                              amount,
                              reference: data.get('reference'),
                              date: data.get('date'),
                              image,
                            },
                            'Proof submitted for review.',
                          );
                      }}
                    >
                      <p>
                        After transferring funds through your bank, attach a
                        clear photo or screenshot of the receipt. Hide unrelated
                        account details.
                      </p>
                      <label>
                        Amount transferred (₦)
                        <input
                          name="amount"
                          type="number"
                          required
                          min="0.01"
                          max={report.available / 100}
                          step="0.01"
                        />
                      </label>
                      <label>
                        Transfer date
                        <input
                          type="date"
                          required
                          name="date"
                          max={new Date(Date.now() + 3600000)
                            .toISOString()
                            .slice(0, 10)}
                        />
                      </label>
                      <label>
                        Bank transaction reference
                        <input
                          name="reference"
                          minLength={3}
                          maxLength={100}
                          required
                        />
                      </label>
                      <label>
                        Receipt image (JPG, PNG or WebP, up to 10 MB)
                        <input
                          type="file"
                          required
                          disabled={busy}
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            preview('');
                            if (file)
                              void run(async () =>
                                preview(await compress(file)),
                              );
                          }}
                        />
                      </label>
                      {image && <img src={src(image)} alt="Receipt preview" />}
                      <button
                        className="remit-primary"
                        disabled={busy || !image}
                      >
                        Submit proof
                      </button>
                    </form>
                  )}
                </>
              )}
              <h3>Transfer history</h3>
              {!report.records.length && <p>No transfers submitted yet.</p>}
              {report.records.map((row) => (
                <article key={row.receipt}>
                  <b>{money(row.amount)}</b> ·{' '}
                  <strong data-state={row.status}>{row.status}</strong>
                  <p>
                    {row.date} · {row.reference}
                  </p>
                  {row.reviewed && (
                    <p>
                      Reviewed{' '}
                      {new Date(row.reviewed).toLocaleDateString('en-GB')}{' '}
                      {row.note && ' · ' + row.note}
                    </p>
                  )}
                  {opened?.id !== row.receipt ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const data = await call<{ image: string }>({
                            action: 'proof',
                            receipt: row.receipt,
                          });
                          ready(false);
                          show({ id: row.receipt, image: data.image });
                        })
                      }
                    >
                      View receipt
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => show(undefined)}>
                        Close receipt
                      </button>
                      <img
                        src={src(opened.image)}
                        onLoad={() => ready(true)}
                        onError={() => {
                          ready(false);
                          fail('Unreadable receipt. Request a replacement.');
                        }}
                        alt="Transfer receipt"
                      />
                      {owner && row.status === 'pending' && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const data = new FormData(e.currentTarget);
                            const note = String(data.get('note')).trim();
                            const confirm =
                              (
                                e.nativeEvent as SubmitEvent
                              ).submitter?.getAttribute('value') === 'confirm';
                            if (confirm && !data.has('verified')) {
                              fail('Verify the bank credit before confirming.');
                              return;
                            }
                            if (!confirm && !note) {
                              fail('Enter the reason for rejection.');
                              return;
                            }
                            if (
                              window.confirm(
                                (confirm
                                  ? 'Confirm receipt of '
                                  : 'Reject proof for ') +
                                  money(row.amount) +
                                  ' · ' +
                                  row.reference +
                                  '? This decision is final.',
                              )
                            ) {
                              save(
                                {
                                  action: confirm ? 'confirm' : 'reject',
                                  receipt: row.receipt,
                                  note,
                                  verified: confirm && data.has('verified'),
                                },
                                confirm
                                  ? 'Receipt confirmed.'
                                  : 'Proof rejected. The school can resubmit.',
                              );
                            }
                          }}
                        >
                          <label>
                            Note to school (required for rejection)
                            <input name="note" maxLength={300} />
                          </label>
                          <label>
                            <input type="checkbox" name="verified" /> I verified
                            the reference and amount against Marthington’s bank
                            statement.
                          </label>
                          <button
                            type="submit"
                            value="confirm"
                            disabled={busy || !loaded}
                            className="remit-primary"
                          >
                            Confirm receipt
                          </button>
                          <button type="submit" value="reject" disabled={busy}>
                            Reject proof
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </article>
              ))}
            </>
          )}
        </>
      )}
    </section>
  );
}
