import { useState } from 'react';
import {
  planSubjects,
  type SchoolClass,
  type SchoolSubject,
  type SchoolYear,
  type SubjectBand,
} from './api';
import './subject-library.css';

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[\s.-]/g, '');
const toggle = (ids: string[], id: string) =>
  ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
export function SubjectLibrary({
  library,
  subjects,
  year,
  classes,
  refresh,
}: {
  library: SubjectBand[];
  subjects: SchoolSubject[];
  year?: SchoolYear;
  classes: SchoolClass[];
  refresh: () => void;
}) {
  const [band, setBand] = useState('');
  const [codes, select] = useState<string[]>([]);
  const [custom, choose] = useState<string[]>([]);
  const [arms, pick] = useState<string[]>([]);
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const [busy, lock] = useState(false);
  const [query, search] = useState('');
  const group = library.find((g) => g.name === band);
  const targets = classes.filter(
    (c) => c.section && group?.levels.includes(c.level),
  );
  const rows = Object.values(group?.groups ?? {}).flatMap((g) =>
    Object.entries(g),
  );
  const matches = (name: string) =>
    subjects.filter((s) => key(s.name) === key(name));
  const saved = (name: string) =>
    matches(name).length === 1 ? matches(name)[0] : undefined;
  const additions = rows.filter(
    ([code, name]) => codes.includes(code) && !saved(name),
  );
  const extras = subjects.filter(
    (s) => !rows.some(([, name]) => saved(name)?._id === s._id),
  );
  const count = codes.length + custom.length;
  const selected = targets.filter((c) => arms.includes(c._id));
  function clear() {
    select([]);
    choose([]);
    fail('');
    search('');
  }
  async function apply(remove?: {
    subject: SchoolSubject;
    group: SchoolClass;
  }) {
    if (busy) return;
    const confirmation = remove
      ? 'Remove ' +
        remove.subject.name +
        ' from the plan for ' +
        remove.group.name +
        '? Existing teaching access and results stay unchanged.'
      : 'Add ' +
        additions.length +
        (additions.length === 1 ? ' new subject' : ' new subjects') +
        ' to the school library.' +
        (selected.length
          ? ' Plan ' +
            count +
            (count === 1 ? ' subject for ' : ' subjects for ') +
            selected.map((c) => c.name).join(', ') +
            ' in ' +
            year?.name +
            '?'
          : ' Continue without class assignments?');
    if (!window.confirm(confirmation)) return;
    lock(true);
    tell('');
    fail('');
    try {
      const result = await planSubjects({
        band,
        schoolYearId: year?._id,
        codes: remove ? [] : codes,
        subjectIds: remove ? [remove.subject._id] : custom,
        classIds: remove ? [remove.group._id] : arms,
        remove: !!remove,
      });
      tell(
        remove
          ? 'Class plan updated.'
          : result.created +
              (result.created === 1
                ? ' new subject added · '
                : ' new subjects added · ') +
              result.changed +
              (result.changed === 1
                ? ' class plan updated.'
                : ' class plans updated.'),
      );
      clear();
      refresh();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to update subjects.');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="subject-library">
      <p>
        Choose subjects for your school. Select class arms to plan where they
        are taught. Assign teachers separately below.
      </p>
      <fieldset disabled={busy}>
        <div className="sl-bar">
          <label>
            Education level
            <select
              value={band}
              onChange={(e) => {
                setBand(e.target.value);
                clear();
                tell('');
                pick([]);
              }}
            >
              <option value="">Choose a level</option>
              {library.map((g) => (
                <option key={g.name}>{g.name}</option>
              ))}
            </select>
          </label>
          {group && (
            <label>
              Find subjects
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Name or code"
              />
            </label>
          )}
        </div>
        {group && (
          <>
            <p>
              {band === 'Early years' ? (
                'Optional activity ideas for younger children. Adapt these to the age group.'
              ) : (
                <>
                  Based on{' '}
                  <a
                    href="https://nerdc.gov.ng/content_manager/Basic%20and%20Senior%20Secondary%20Education%20Curriculum%20Offerings.pdf"
                    target="_blank"
                    rel="noreferrer"
                  >
                    NERDC subject offerings
                  </a>
                  . Choose the options your school offers. Use custom subjects
                  for other languages. Individual pupils may take different
                  religious studies, languages or trades.
                </>
              )}
            </p>
            <div className="sl-target">
              <strong>
                {year?.name || 'School library'} ·{' '}
                {arms.length
                  ? arms.length + ' classes selected'
                  : 'Library only'}
              </strong>
              {year?.status === 'closed' || !targets.length ? (
                <p>
                  Select an active or planned session with mapped classes to
                  build class plans.
                </p>
              ) : (
                <>
                  <div className="sl-options">
                    {targets.map((c) => (
                      <label key={c._id}>
                        <input
                          type="checkbox"
                          checked={arms.includes(c._id)}
                          onChange={() => {
                            pick(toggle(arms, c._id));
                            if (arms.length === 1 && arms.includes(c._id))
                              choose([]);
                            tell('');
                          }}
                        />
                        {c.name}
                      </label>
                    ))}
                  </div>
                  {selected.map((c) => (
                    <details key={c._id}>
                      <summary>
                        {c.name} · {c.plannedSubjects?.length ?? 0} planned
                      </summary>
                      {subjects
                        .filter((s) => c.plannedSubjects?.includes(s._id))
                        .map((s) => (
                          <div className="sl-remove" key={s._id}>
                            {s.name}
                            <button
                              type="button"
                              onClick={() => apply({ subject: s, group: c })}
                            >
                              Remove from plan
                            </button>
                          </div>
                        ))}
                    </details>
                  ))}
                </>
              )}
            </div>
            {Object.entries(group.groups).map(([title, items]) => {
              const visible = Object.entries(items).filter(([code, name]) =>
                key(name + code).includes(key(query)),
              );
              if (!visible.length) return null;
              const available = visible
                .filter(
                  ([code, name]) =>
                    matches(name).length < 2 &&
                    (saved(name) || !subjects.some((s) => s.code === code)),
                )
                .map(([code]) => code);
              const all = available.every((code) => codes.includes(code));
              return (
                <section key={title}>
                  <div className="sl-group">
                    <strong>{title}</strong>
                    {!!available.length && (
                      <button
                        type="button"
                        onClick={() =>
                          select(
                            all
                              ? codes.filter((c) => !available.includes(c))
                              : [...new Set([...codes, ...available])],
                          )
                        }
                      >
                        {all ? 'Clear group' : 'Select visible'}
                      </button>
                    )}
                  </div>
                  <div className="sl-options">
                    {visible.map(([code, name]) => {
                      const existing = saved(name);
                      const blocked = !available.includes(code);
                      return (
                        <label key={code}>
                          <input
                            type="checkbox"
                            disabled={blocked}
                            checked={codes.includes(code)}
                            onChange={() => select(toggle(codes, code))}
                          />
                          <span>
                            {name}
                            <small>
                              {existing
                                ? existing.code + ' · Saved'
                                : matches(name).length > 1
                                  ? 'Choose a saved code below'
                                  : blocked
                                    ? code + ' in use · Add with a custom code'
                                    : code}
                            </small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              );
            })}
            {!rows.some(([code, name]) =>
              key(name + code).includes(key(query)),
            ) && <p>No library suggestions match your search.</p>}
            {!!extras.length && (
              <details>
                <summary>Other saved subjects ({extras.length})</summary>
                <p>
                  Select classes first to include these subjects in their plans.
                </p>
                <div className="sl-options">
                  {extras.map((s) => (
                    <label key={s._id}>
                      <input
                        type="checkbox"
                        disabled={!arms.length}
                        checked={custom.includes(s._id)}
                        onChange={() => choose(toggle(custom, s._id))}
                      />
                      {s.name} · {s.code}
                    </label>
                  ))}
                </div>
              </details>
            )}
            {count > 0 && (
              <details>
                <summary>Review selected subjects ({count})</summary>
                <p>
                  {[
                    ...rows
                      .filter(([code]) => codes.includes(code))
                      .map(([, name]) => name),
                    ...subjects
                      .filter((s) => custom.includes(s._id))
                      .map((s) => s.name + ' (' + s.code + ')'),
                  ].join(', ')}
                </p>
                <button type="button" onClick={clear}>
                  Clear selection
                </button>
              </details>
            )}
            <div className="sl-group">
              <strong>
                {count} selected · {additions.length} new
              </strong>
              <button
                className="primary"
                type="button"
                disabled={!count || (!arms.length && !additions.length)}
                onClick={() => apply()}
              >
                {arms.length ? 'Save class plans' : 'Add to school library'}
              </button>
            </div>
          </>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
