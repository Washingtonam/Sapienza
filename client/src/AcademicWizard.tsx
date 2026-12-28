import { useState } from 'react';
import { CalendarPlanner } from './CalendarPlanner';
import {
  generateSession,
  type SessionDraft,
  type ClassSection,
  type SchoolSubject,
  type SubjectBand,
  type SchoolYear,
} from './api';
import './wizard.css';

const toggle = (list: string[], item: string) =>
  list.includes(item) ? list.filter((v) => v !== item) : [...list, item];
const parse = (raw: string) =>
  raw
    .split(',')
    .map((a) => a.trim().replace(/\s+/g, ' '))
    .map((a) => (a.length === 1 ? a.toUpperCase() : a));
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[\s.-]/g, '');
const steps = ['Calendar', 'Classes & arms', 'Subjects', 'Review'];
export function AcademicWizard({
  sections,
  library,
  years,
  subjects,
  saved,
}: {
  sections: ClassSection[];
  library: SubjectBand[];
  years: SchoolYear[];
  subjects: SchoolSubject[];
  saved: (id: string) => void;
}) {
  const [step, move] = useState(-1);
  const [calendar, setCalendar] = useState<SessionDraft>();
  const [arms, setArms] = useState<Record<string, string>>({});
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const [busy, lock] = useState(false);
  const now = new Date();
  const current = now.getFullYear() - (now.getMonth() < 8 ? 1 : 0);
  const initial = Math.min(
    2098,
    Math.max(
      current,
      ...years.map((y) => Number(y.startsAt?.slice(0, 4) || 0) + 1),
    ),
  );
  const levels = sections
    .flatMap((s) => s.levels)
    .filter((l) => arms[l] !== undefined);
  const bands = library.filter((b) => b.levels.some((l) => levels.includes(l)));
  const plans = levels.map((level) => {
    const band = bands.find((b) => b.levels.includes(level))!;
    const picks = choices[band.name] ?? [];
    return {
      level,
      arms: parse(arms[level]),
      codes: picks.filter((c) => !c.startsWith('@')),
      subjectIds: picks.filter((c) => c.startsWith('@')).map((c) => c.slice(1)),
    };
  });
  const total = plans.reduce((n, p) => n + p.arms.length, 0);
  function go(n: number) {
    fail('');
    move(n);
    document.getElementById('wizard')?.scrollIntoView({ block: 'start' });
  }
  function reset() {
    setArms({});
    setChoices({});
    setCalendar(undefined);
    go(-1);
  }
  function changeSection(list: string[], include: boolean) {
    const copy = { ...arms };
    for (const l of list)
      if (include) copy[l] ??= '';
      else delete copy[l];
    setArms(copy);
    fail('');
  }
  function check() {
    for (const p of plans) {
      if (
        p.arms.length > 50 ||
        new Set(p.arms.map((a) => a.replace(/\s/g, '').toLowerCase())).size !==
          p.arms.length ||
        p.arms.some(
          (a) =>
            a.length > 32 ||
            (!a && p.arms.length > 1) ||
            (a && !/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(a)),
        )
      ) {
        fail(
          'Check ' + p.level + ' for duplicate, empty or invalid arm names.',
        );
        return;
      }
    }
    if (total > 200) {
      fail('Choose up to 200 classes.');
      return;
    }
    go(2);
  }
  function select(b: string, values: string[]) {
    setChoices({ ...choices, [b]: values });
  }
  async function submit() {
    if (busy || !calendar) return;
    lock(true);
    fail('');
    try {
      const result = await generateSession(calendar, plans);
      tell(
        calendar.year +
          '/' +
          (calendar.year + 1) +
          ' created as planned with three terms and ' +
          total +
          ' classes. Review teacher assignments and fees before activating the session.',
      );
      saved(result.schoolYearId);
      reset();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not generate the session.');
    } finally {
      lock(false);
    }
  }
  return (
    <section id="wizard" className="aw">
      <header>
        <div>
          <small>GUIDED SETUP</small>
          <h2>Academic setup wizard</h2>
        </div>
        {step < 0 ? (
          <button
            className="primary"
            disabled={!sections.length || !library.length}
            onClick={() => {
              tell('');
              go(0);
            }}
          >
            Start wizard
          </button>
        ) : (
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm('Discard this unsaved plan?')) reset();
            }}
          >
            Discard draft
          </button>
        )}
      </header>
      {notice && <p role="status">{notice}</p>}
      {step < 0 ? (
        <p>
          Build a new session with terms, classes and subjects. Existing
          sessions stay unchanged.
        </p>
      ) : (
        <>
          <ol>
            {steps.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined}>
                {i + 1}. {s}
              </li>
            ))}
          </ol>
          <div hidden={step !== 0}>
            <CalendarPlanner
              terms={[]}
              wizard={{
                initial,
                next: (d) => {
                  if (
                    years.some(
                      (y) =>
                        y.startsAt?.slice(0, 10) <= d.terms[2].end &&
                        y.endsAt?.slice(0, 10) >= d.terms[0].start,
                    )
                  ) {
                    fail(
                      'These dates overlap an existing session. Choose another year.',
                    );
                    return;
                  }
                  setCalendar(d);
                  go(1);
                },
              }}
            />
          </div>
          {step === 1 && (
            <>
              <p>
                Choose sections or individual levels. Separate arms with commas,
                or leave blank for one class.
              </p>
              {sections.map((s) => (
                <section className="aw-card" key={s.name}>
                  <header>
                    <strong>{s.name}</strong>
                    <button
                      onClick={() =>
                        changeSection(
                          s.levels,
                          !s.levels.every((l) => levels.includes(l)),
                        )
                      }
                    >
                      {s.levels.every((l) => levels.includes(l))
                        ? 'Clear section'
                        : 'Select section'}
                    </button>
                  </header>
                  <div className="aw-grid">
                    {s.levels.map((l) => (
                      <div key={l}>
                        <label>
                          <input
                            type="checkbox"
                            checked={levels.includes(l)}
                            onChange={(e) =>
                              changeSection([l], e.target.checked)
                            }
                          />
                          {l}
                        </label>
                        {levels.includes(l) && (
                          <input
                            aria-label={l + ' arms'}
                            placeholder="A, B, Gold"
                            value={arms[l]}
                            onChange={(e) =>
                              setArms({ ...arms, [l]: e.target.value })
                            }
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <strong>
                {levels.length} levels · {total} classes
              </strong>
            </>
          )}
          {step === 2 && (
            <>
              <p>
                Selections apply to every chosen arm in each group. You can
                adjust individual class plans later. Teacher access is assigned
                separately.
              </p>
              {bands.map((b) => {
                const picked = choices[b.name] ?? [];
                const entries = Object.entries(b.groups);
                return (
                  <section className="aw-card" key={b.name}>
                    <header>
                      <strong>
                        {b.name} · {picked.length} selected
                      </strong>
                      <button onClick={() => select(b.name, [])}>
                        Clear choices
                      </button>
                    </header>
                    {entries.map(([title, items]) => {
                      const options = Object.entries(items).map(
                        ([code, name]) => {
                          const matches = subjects.filter(
                            (s) => key(s.name) === key(name),
                          );
                          return {
                            code,
                            name,
                            blocked:
                              matches.length > 1 ||
                              (!matches.length &&
                                subjects.some((s) => s.code === code)),
                            reuse: matches.length === 1,
                          };
                        },
                      );
                      const available = options
                        .filter((o) => !o.blocked)
                        .map((o) => o.code);
                      return (
                        <details
                          key={title}
                          open={title === 'Core' || entries.length === 1}
                        >
                          <summary>{title}</summary>
                          <button
                            onClick={() =>
                              select(b.name, [
                                ...new Set([...picked, ...available]),
                              ])
                            }
                          >
                            Select all in {title}
                          </button>
                          <div className="aw-grid">
                            {options.map((o) => (
                              <label key={o.code}>
                                <input
                                  type="checkbox"
                                  checked={picked.includes(o.code)}
                                  disabled={o.blocked}
                                  onChange={() =>
                                    select(b.name, toggle(picked, o.code))
                                  }
                                />
                                {o.name}
                                {o.blocked
                                  ? ' · Code conflict'
                                  : o.reuse
                                    ? ' · Saved'
                                    : ''}
                              </label>
                            ))}
                          </div>
                        </details>
                      );
                    })}
                    {!!subjects.length && (
                      <details>
                        <summary>Saved and custom subjects</summary>
                        <div className="aw-grid">
                          {subjects
                            .filter(
                              (s) =>
                                !entries.some(([, items]) =>
                                  Object.values(items).some(
                                    (n) =>
                                      key(n) === key(s.name) &&
                                      subjects.filter(
                                        (x) => key(x.name) === key(n),
                                      ).length === 1,
                                  ),
                                ),
                            )
                            .map((s) => (
                              <label key={s._id}>
                                <input
                                  type="checkbox"
                                  checked={picked.includes('@' + s._id)}
                                  onChange={() =>
                                    select(b.name, toggle(picked, '@' + s._id))
                                  }
                                />
                                {s.name} · {s.code}
                              </label>
                            ))}
                        </div>
                      </details>
                    )}
                  </section>
                );
              })}
            </>
          )}
          {step === 3 && calendar && (
            <>
              <h3>
                {calendar.year}/{calendar.year + 1} · {total} classes · Planned
              </h3>
              <p>
                {calendar.weekdays
                  .map(
                    (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d],
                  )
                  .join(', ')}
              </p>
              {calendar.terms.map((t, i) => (
                <div key={i}>
                  <strong>Term {i + 1}</strong> · {t.start} – {t.end}
                  {t.events.map((e, j) => (
                    <small key={j}>
                      {e.label || e.kind} · {e.start} – {e.end}
                    </small>
                  ))}
                </div>
              ))}
              {bands.map((b) => {
                const codes = Object.assign({}, ...Object.values(b.groups));
                return (
                  <div className="aw-card" key={b.name}>
                    <strong>{b.name}</strong>
                    <p>
                      {plans
                        .filter((p) => b.levels.includes(p.level))
                        .flatMap((p) =>
                          p.arms.map(
                            (a) => p.level + (a.length > 1 ? ' ' : '') + a,
                          ),
                        )
                        .join(', ')}
                    </p>
                    <p>
                      {choices[b.name]
                        ?.map(
                          (c) =>
                            codes[c] ??
                            subjects.find((s) => '@' + s._id === c)?.name,
                        )
                        .join(', ') || 'No subjects selected. Add later.'}
                    </p>
                  </div>
                );
              })}
              <p>
                Creating this plan saves all three terms, creates classes and
                adds missing subjects to the school library. Activation,
                teachers and student enrolment remain separate.
              </p>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          {step > 0 && (
            <footer>
              <button disabled={busy} onClick={() => go(step - 1)}>
                Back
              </button>
              {step === 1 ? (
                <button
                  className="primary"
                  disabled={!levels.length}
                  onClick={check}
                >
                  Continue to subjects
                </button>
              ) : step === 2 ? (
                <button className="primary" onClick={() => go(3)}>
                  Review plan
                </button>
              ) : (
                <button className="primary" disabled={busy} onClick={submit}>
                  {busy ? 'Creating…' : 'Create planned session'}
                </button>
              )}
            </footer>
          )}
        </>
      )}
    </section>
  );
}
