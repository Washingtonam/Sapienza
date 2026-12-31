import { useState, useRef, useEffect } from 'react';
import { request, type FeeStructureRecord } from './api';
import { deadline } from './fee-dates';
import './fee-editor.css';

type Preview = { count: number; reopened: number; token: string };
const money = (n: number) => '₦' + n.toLocaleString('en-NG');
export function FeeEditor({
  rows,
  remove,
  technology,
  close,
  done,
}: {
  rows: FeeStructureRecord[];
  remove: boolean;
  technology: number;
  close: () => void;
  done: (message: string) => void;
}) {
  const f = rows[0];
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [name, rename] = useState(f.name),
    [category, categorize] = useState(f.category),
    [date, setDate] = useState(deadline(f.dueDate, 0));
  const [items, set] = useState(
    f.items.map((i) => ({ name: i.name, amount: String(i.amount) })),
  );
  const [preview, review] = useState<Preview>(),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const total =
    items.reduce((sum, i) => sum + Math.round(Number(i.amount) * 100), 0) / 100;
  const add = (name: string) => set([...items, { name, amount: '' }]);
  async function submit() {
    if (busy) return;
    wait(true);
    fail('');
    try {
      const result = await request<Preview>('/finance/fee-structures/change', {
        method: 'POST',
        body: JSON.stringify({
          targets: rows.map((r) => ({ id: r._id, updatedAt: r.updatedAt })),
          edit: remove
            ? null
            : {
                name,
                category,
                dueDate: date,
                items: items.map((i) => ({
                  name: i.name,
                  amount: Number(i.amount),
                })),
              },
          confirm: preview?.token,
        }),
      });
      if (preview)
        done(
          remove
            ? 'Removed ' +
                rows.length +
                ' fee structures and ' +
                result.count +
                ' unpaid invoices.'
            : 'Fee structure saved. Updated ' + result.count + ' invoices.',
        );
      else review(result);
    } catch (e) {
      review(undefined);
      fail(e instanceof Error ? e.message : 'Unable to change fees.');
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      className="fee-editor"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>{remove ? 'Delete fee structures' : 'Edit fee structure'}</h2>
        <div className="fe-list">
          {rows.map((r) => (
            <div key={r._id}>
              {r.classId.name} · {r.termId?.name} · {r.schoolYearId.name} ·{' '}
              {r.name} · {money(r.totalAmount)}
            </div>
          ))}
        </div>
        {remove ? (
          <p>
            Deleting removes the selected structures and their unpaid invoices
            permanently. Structures with payment records are protected.
          </p>
        ) : (
          <>
            <fieldset disabled={busy || !!preview}>
              <label>
                Fee structure name
                <input
                  required
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <div className="fe-pair">
                <label>
                  Category
                  <input
                    required
                    value={category}
                    onChange={(e) => categorize(e.target.value)}
                  />
                </label>
                <label>
                  Due date
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <strong>School charges per student (₦)</strong>
              {items.map((item, index) => (
                <div className="fe-line" key={index}>
                  <input
                    aria-label={'Charge ' + (index + 1)}
                    placeholder="Charge name"
                    required
                    value={item.name}
                    onChange={(e) =>
                      set(
                        items.map((i) =>
                          i === item ? { ...i, name: e.target.value } : i,
                        ),
                      )
                    }
                  />
                  <input
                    aria-label={'Amount ' + (index + 1)}
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={item.amount}
                    onChange={(e) =>
                      set(
                        items.map((i) =>
                          i === item ? { ...i, amount: e.target.value } : i,
                        ),
                      )
                    }
                  />
                  <button
                    type="button"
                    disabled={items.length === 1}
                    onClick={() => set(items.filter((i) => i !== item))}
                  >
                    Remove
                  </button>
                </div>
              ))}
              {!preview && (
                <div className="fe-buttons">
                  {['PTA levy', 'Examination fee', ''].map((x) => (
                    <button
                      type="button"
                      disabled={items.length >= 40}
                      key={x}
                      onClick={() => add(x)}
                    >
                      + {x || 'Other charge'}
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
            <div className="fe-total">
              School charges · {money(f.totalAmount)} → {money(total)}
              {technology > 0 && (
                <div>Fixed technology fee · {money(technology)}</div>
              )}
              <strong>Plan total · {money(total + technology)}</strong>
            </div>
          </>
        )}
        {preview && (
          <p role="status">
            {preview.count} invoices will be {remove ? 'deleted' : 'updated'}.{' '}
            {!remove && (
              <>
                Payments and existing technology charges stay recorded.{' '}
                {preview.reopened} paid invoices will have a new balance.
              </>
            )}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="fe-buttons">
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          {preview && !remove && (
            <button
              type="button"
              onClick={() => review(undefined)}
              disabled={busy}
            >
              Back
            </button>
          )}
          <button
            type="submit"
            className={remove ? 'fe-delete' : 'fe-save'}
            disabled={busy || (!remove && !total)}
          >
            {busy
              ? 'Checking…'
              : preview
                ? remove
                  ? 'Confirm deletion'
                  : 'Save and update invoices'
                : remove
                  ? 'Review deletion'
                  : 'Review changes'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
