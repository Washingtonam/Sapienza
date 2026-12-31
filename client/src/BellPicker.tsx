import { label, presets, periods, type Bells } from './bell-times';
import './bell-picker.css';
export function readBells(term: string): Bells {
  try {
    const b = JSON.parse(localStorage.getItem('bells:' + term) ?? 'null');
    if (b && Array.isArray(b.skip) && !periods(b).error) return b;
  } catch {}
  return { ...presets[1], skip: [] };
}
const times = Array.from({ length: 145 }, (_, i) => 360 + i * 5);
export function BellPicker({
  value: b,
  onChange,
  days,
}: {
  value: Bells;
  onChange: (b: Bells) => void;
  days: number;
}) {
  const { blocks, error } = periods(b);
  const lessons = blocks.filter(
    (p) => p.kind === 'lesson' && !b.skip.includes(p.start),
  );
  function edit(key: keyof (typeof presets)[number], value: number) {
    onChange({ ...b, [key]: value, skip: [] });
  }
  function picker(
    key: keyof (typeof presets)[number],
    title: string,
    choices = times,
  ) {
    return (
      <label>
        {title}
        <select
          value={b[key]}
          disabled={key === 'pause' && !b.rest}
          onChange={(e) => edit(key, Number(e.target.value))}
        >
          {choices.map((t) => (
            <option key={t} value={t}>
              {key === 'minutes' || key === 'rest'
                ? t
                  ? t + ' min'
                  : 'No break'
                : label(t)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="bell-picker">
      <strong>School day</strong>
      <div className="bell-presets">
        {presets.map((p) => (
          <button
            key={p.close}
            type="button"
            aria-pressed={
              !b.skip.length &&
              Object.entries(p).every(([k, v]) => b[k as keyof typeof p] === v)
            }
            onClick={() => onChange({ ...p, skip: [] })}
          >
            8 am – {label(p.close)}
          </button>
        ))}
      </div>
      <div className="bell-options">
        {picker('start', 'First lesson')}
        {picker('close', 'Closing bell')}
        {picker(
          'minutes',
          'Lesson length',
          [20, 25, 30, 35, 40, 45, 50, 55, 60, 70, 75, 80, 90],
        )}
        {picker(
          'rest',
          'Break length',
          [0, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 75, 90],
        )}
        {picker('pause', 'Break starts')}
      </div>
      {error && <p role="alert">{error}</p>}
      {!!blocks.length && (
        <>
          <p aria-live="polite">
            <strong>{lessons.length} periods per day</strong> ·{' '}
            {lessons.length * days} per week per class · Closing bell{' '}
            {label(b.close)}
          </p>
          <small>
            Tap a lesson to leave it free or tap again to restore it. Changing
            the times resets skipped periods.
          </small>
          <div className="bell-strip">
            {blocks.map((p) => {
              const active = !b.skip.includes(p.start);
              const range = label(p.start) + ' – ' + label(p.end);
              return p.kind === 'lesson' ? (
                <button
                  key={p.start}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChange({
                      ...b,
                      skip: active
                        ? [...b.skip, p.start]
                        : b.skip.filter((t) => t !== p.start),
                    })
                  }
                >
                  <b>
                    {active ? 'Period ' + (lessons.indexOf(p) + 1) : 'Skipped'}
                  </b>
                  {range}
                </button>
              ) : (
                <span key={p.start} data-kind={p.kind}>
                  <b>{p.kind === 'break' ? 'Break' : 'Free time'}</b>
                  {range}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
