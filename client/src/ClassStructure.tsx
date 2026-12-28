import { useState } from 'react';
import {
  saveClassStructure,
  type ClassSection,
  type SchoolClass,
  type SchoolYear,
  type TeacherStaff,
} from './api';
import './class-structure.css';

function suggest(name: string, sections: ClassSection[]) {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  for (const section of sections)
    for (const level of section.levels) {
      const match = cleaned.match(
        new RegExp(
          '^' + level.replace(' ', ' *') + '(?:([a-z])| +([a-z]+))?$',
          'i',
        ),
      );
      if (match)
        return {
          section: section.name,
          level,
          arm: match[1] || match[2] || '',
        };
    }
}
export function ClassStructure({
  year,
  sections,
  groups,
  teachers,
  busy,
  assign,
  remove,
  reload,
}: {
  year?: SchoolYear;
  sections: ClassSection[];
  groups: SchoolClass[];
  teachers: TeacherStaff[];
  busy: boolean;
  assign: (c: SchoolClass, id: string) => void;
  remove: (id: string) => void;
  reload: () => void;
}) {
  const [section, pick] = useState('');
  const [level, choose] = useState('');
  const [arms, enter] = useState('');
  const [name, rename] = useState('');
  const [editing, edit] = useState<SchoolClass>();
  const [message, tell] = useState('');
  const [error, fail] = useState('');
  const [saving, lock] = useState(false);
  const [view, filter] = useState('');
  const selected = sections.find((s) => s.name === section);
  const unmapped = groups.filter((g) => !g.section);
  const disabled = busy || saving;
  const closed = year?.status === 'closed';
  const list = arms.trim()
    ? arms.split(',').map((a) => a.trim().replace(/\s+/g, ' '))
    : [''];
  const invalid =
    (list.length > 1 && (editing || list.includes(''))) ||
    new Set(list.map((a) => a.toLowerCase().replace(/\s/g, ''))).size !==
      list.length;
  const preview = list
    .map((a) => level + (a ? (a.length === 1 ? a.toUpperCase() : ' ' + a) : ''))
    .join(', ');
  function start(c?: SchoolClass) {
    const match = c && !c.section ? suggest(c.name, sections) : undefined;
    edit(c);
    rename(c?.name ?? '');
    pick(c?.section ?? match?.section ?? '');
    choose(c?.section ? c.level : (match?.level ?? ''));
    enter(c?.arm ?? match?.arm ?? '');
    fail('');
    tell('');
    if (c)
      document.getElementById('classes')?.scrollIntoView({ block: 'start' });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!year || !selected || !level || invalid || disabled) return;
    if (
      editing &&
      !window.confirm(
        'Map ' +
          editing.name +
          ' to ' +
          section +
          ' / ' +
          preview +
          ' in ' +
          year.name +
          '? The display name will be ' +
          name.trim() +
          '. All linked records stay with this class.',
      )
    )
      return;
    lock(true);
    fail('');
    tell('');
    try {
      await saveClassStructure({
        schoolYearId: year._id,
        level,
        arms: list,
        ...(editing ? { existingId: editing._id, name: name.trim() } : {}),
      });
      filter(section);
      tell(editing ? 'Saved mapping for ' + name.trim() : 'Created ' + preview);
      edit(undefined);
      enter('');
      choose('');
      reload();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save classes.');
    } finally {
      lock(false);
    }
  }
  function row(c: SchoolClass) {
    const teacher =
      typeof c.classTeacherId === 'string'
        ? c.classTeacherId
        : (c.classTeacherId?._id ?? '');
    return (
      <div key={c._id} className="cs-row">
        <div>
          <strong>{c.name}</strong>
          <small>
            {c.section
              ? c.arm
                ? 'Arm ' + c.arm
                : 'No arm'
              : c.level || 'Unmapped'}
          </small>
        </div>
        <select
          aria-label={'Class teacher for ' + c.name}
          value={teacher}
          disabled={disabled || closed}
          onChange={(e) => assign(c, e.target.value)}
        >
          <option value="">Assign teacher</option>
          {teachers.map((t) => (
            <option value={t._id} key={t._id}>
              {t.userId.firstName} {t.userId.lastName}
            </option>
          ))}
        </select>
        {!closed && (
          <div>
            <button
              type="button"
              disabled={disabled || !sections.length}
              onClick={() => start(c)}
            >
              {c.section ? 'Edit' : 'Map class'}
            </button>{' '}
            <button
              type="button"
              className="danger"
              disabled={disabled}
              onClick={() => remove(c._id)}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="cs">
      <header>
        <small>03 / SCHOOL STRUCTURE</small>
        <h2>Sections, levels & arms</h2>
      </header>
      {!year ? (
        <p>Create a school year to add classes.</p>
      ) : closed ? (
        <p>Closed session · View only</p>
      ) : !sections.length ? (
        <p>Class options are loading. Refresh if they don’t appear.</p>
      ) : (
        <form onSubmit={save}>
          <strong>
            {editing ? 'Review ' + editing.name : 'Add classes'} · {year.name}
          </strong>
          {editing && (
            <p>
              Check the mapping before saving. The original display name is kept
              unless you edit it.
            </p>
          )}
          <div className="cs-fields">
            <label>
              Section
              <select
                required
                value={section}
                onChange={(e) => {
                  pick(e.target.value);
                  choose('');
                  enter('');
                  tell('');
                  fail('');
                }}
              >
                <option value="">Choose section</option>
                {sections.map((s) => (
                  <option key={s.name}>{s.name}</option>
                ))}
              </select>
            </label>
            <label>
              Class level
              <select
                required
                disabled={!selected}
                value={level}
                onChange={(e) => {
                  choose(e.target.value);
                  tell('');
                  fail('');
                }}
              >
                <option value="">Choose level</option>
                {selected?.levels.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              {editing ? 'Arm (optional)' : 'Arms (optional)'}
              <input
                value={arms}
                placeholder={editing ? 'Blue' : 'A, B, Gold'}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            {editing && (
              <label>
                Display name
                <input
                  maxLength={150}
                  required
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
            )}
          </div>
          {!editing && (
            <small>
              Separate arms with commas. Leave blank for a single class without
              arms.
            </small>
          )}
          {invalid ? (
            <p role="alert">
              Enter distinct arms without empty entries. Map one arm at a time.
            </p>
          ) : (
            level && <p aria-live="polite">Preview · {preview}</p>
          )}
          <div>
            <button
              className="primary"
              disabled={disabled || !level || !!invalid}
            >
              {saving
                ? 'Saving…'
                : editing
                  ? 'Save mapping'
                  : list.length > 1
                    ? 'Create ' + list.length + ' classes'
                    : 'Create class'}
            </button>
            {editing && (
              <button type="button" disabled={saving} onClick={() => start()}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!!groups.length && (
        <label>
          Browse classes
          <select value={view} onChange={(e) => filter(e.target.value)}>
            <option value="">All sections ({groups.length})</option>
            {sections.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name} ({groups.filter((g) => g.section === s.name).length})
              </option>
            ))}
            <option value="review">Needs mapping ({unmapped.length})</option>
          </select>
        </label>
      )}
      {(!view || view === 'review') && !!unmapped.length && (
        <details open>
          <summary>Needs mapping · {unmapped.length}</summary>
          {unmapped.map(row)}
        </details>
      )}
      {sections
        .filter((s) => !view || s.name === view)
        .map((s) => {
          const records = groups.filter((c) => c.section === s.name);
          if (!records.length)
            return view === s.name ? (
              <p key={s.name}>No classes in this section yet.</p>
            ) : null;
          return (
            <details key={s.name + view} open={!!view}>
              <summary>
                {s.name} · {records.length}
              </summary>
              {s.levels.map((l) => {
                const items = records
                  .filter((c) => c.level === l)
                  .sort((a, b) =>
                    (a.arm ?? '').localeCompare(b.arm ?? '', undefined, {
                      numeric: true,
                    }),
                  );
                return items.length ? (
                  <div key={l}>
                    <h4>{l}</h4>
                    {items.map(row)}
                  </div>
                ) : null;
              })}
            </details>
          );
        })}
      {view === 'review' && !unmapped.length && (
        <p>All classes have been mapped.</p>
      )}
    </div>
  );
}
