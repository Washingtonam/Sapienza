import { useState } from 'react';
import { request } from './api';
import { generate, type Starter, type Draft } from './question-generator';

export function PresetBuilder({
  transfer,
  starter,
  classId,
  subjectId,
  terms,
  initialTerm,
  initialDifficulty,
  done,
}: {
  transfer?: (rows: Draft[]) => void;
  starter: Starter;
  classId: string;
  subjectId: string;
  terms: string[];
  initialTerm: string;
  initialDifficulty: string;
  done: (term: string, notice: string) => void;
}) {
  const topics = [...starter.numeric, ...starter.packs.map((p) => p.topic)];
  const [topic, choose] = useState(topics.length ? '' : 'custom');
  const [title, name] = useState('');
  const [notes, write] = useState('');
  const [count, setCount] = useState(5);
  const [term, select] = useState(initialTerm || terms[0] || '');
  const [difficulty, level] = useState(initialDifficulty);
  const [rows, set] = useState<Draft[]>([]);
  const [busy, lock] = useState(false);
  const [notice, say] = useState('');
  const custom = topic === 'custom';
  function build(index?: number) {
    try {
      let source = starter;
      if (custom) {
        const pairs = notes
          .trim()
          .split('\n')
          .map((line) => line.split('=').map((v) => v.trim()));
        if (
          !title.trim() ||
          pairs.length < 4 ||
          pairs.some(
            (p) => p.length !== 2 || p.some((v) => !v || v.length > 240),
          ) ||
          [0, 1].some(
            (i) =>
              new Set(pairs.map((p) => p[i].toLowerCase())).size !==
              pairs.length,
          )
        )
          throw Error(
            'Enter a topic and at least four distinct answer = clue lines. Keep each part under 241 characters.',
          );
        source = {
          ...starter,
          numeric: [],
          packs: [{ topic: title.trim(), pairs }],
        };
      }
      const next = generate(
        source,
        custom ? title.trim() : topic,
        difficulty,
        index === undefined ? count : 1,
        index === undefined ? [] : rows.map((r) => r.questionText),
      );
      if (index !== undefined) {
        if (!next.length)
          throw Error(
            'No unused question remains. Try a different difficulty or topic.',
          );
        update(index, next[0]);
        return;
      }
      set(next);
      say(
        next.length < count
          ? 'Only ' +
              next.length +
              ' distinct questions are available for this selection.'
          : 'Review the answers before saving.',
      );
    } catch (e) {
      say((e as Error).message);
    }
  }
  function update(i: number, patch: Partial<Draft>) {
    set(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)));
    say('');
  }
  async function save() {
    lock(true);
    say('');
    try {
      const result = await request<{ saved: number; skipped: number }>(
        '/cbt/bank',
        {
          method: 'POST',
          body: JSON.stringify({
            classId,
            subjectId,
            items: rows.map((r) => ({ ...r, term })),
          }),
        },
      );
      const message =
        result.saved +
        ' saved to ' +
        term +
        '. ' +
        result.skipped +
        ' duplicates skipped. Select an exam to add saved questions.';
      set([]);
      say(message);
      done(term, message);
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details className="preset-builder" open>
      <summary>Generate practice questions · {starter.level}</summary>
      <p>
        Review original practice material against your scheme of work. The term
        determines where the questions are saved.
      </p>
      <fieldset disabled={busy}>
        <div className="mark-fields">
          <label>
            Save under
            <select value={term} onChange={(e) => select(e.target.value)}>
              {terms.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Practice topic
            <select
              value={topic}
              onChange={(e) => {
                choose(e.target.value);
                set([]);
                say('');
              }}
            >
              {topics.length > 0 && <option value="">Mixed topics</option>}
              {topics.map((t) => (
                <option key={t}>{t}</option>
              ))}
              <option value="custom">My own notes</option>
            </select>
          </label>
          <label>
            Question level
            <select
              value={difficulty}
              onChange={(e) => {
                level(e.target.value);
                set([]);
                say('');
              }}
            >
              <option value="">Mixed difficulty</option>
              {['Easy', 'Medium', 'Hard'].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label>
            Number of questions
            <input
              type="number"
              min={1}
              max={30}
              value={count || ''}
              onChange={(e) => setCount(Number(e.target.value))}
            />
          </label>
        </div>
        {custom && (
          <>
            <label>
              Topic name
              <input
                value={title}
                maxLength={120}
                onChange={(e) => {
                  name(e.target.value);
                  set([]);
                }}
              />
            </label>
            <label>
              One answer = clue per line, at least four
              <textarea
                rows={5}
                value={notes}
                maxLength={12000}
                placeholder={
                  'Abuja = Capital of Nigeria\nAccra = Capital of Ghana\nDakar = Capital of Senegal\nNairobi = Capital of Kenya'
                }
                onChange={(e) => {
                  write(e.target.value);
                  set([]);
                }}
              />
            </label>
          </>
        )}
        <div className="mark-actions">
          <button
            className="primary"
            disabled={!Number.isInteger(count) || count < 1 || count > 30}
            onClick={() => build()}
          >
            {rows.length ? 'Regenerate set' : 'Generate questions'}
          </button>
        </div>
        {!terms.length && (
          <p>Add a school term in Academic Setup before saving.</p>
        )}
        <p role="status">{notice}</p>
        {rows.map((r, i) => (
          <article key={i}>
            <small>
              {i + 1} · {r.topic} · {r.difficulty}
            </small>
            <label>
              Question
              <textarea
                maxLength={3000}
                value={r.questionText}
                onChange={(e) => update(i, { questionText: e.target.value })}
              />
            </label>
            <div className="mark-fields">
              <label>
                Correct answer
                {r.options.length ? (
                  <select
                    value={r.correctAnswer}
                    onChange={(e) =>
                      update(i, { correctAnswer: e.target.value })
                    }
                  >
                    {r.options.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={r.correctAnswer}
                    onChange={(e) =>
                      update(i, { correctAnswer: e.target.value })
                    }
                  />
                )}
              </label>
              <label>
                Points
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={r.points || ''}
                  onChange={(e) =>
                    update(i, { points: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            {r.options.length > 0 && (
              <ol type="A">
                {r.options.map((v) => (
                  <li key={v}>
                    {v === r.correctAnswer ? <strong>{v} ✓</strong> : v}
                  </li>
                ))}
              </ol>
            )}
            <div className="mark-actions">
              <button onClick={() => build(i)}>Replace</button>
              <button onClick={() => set(rows.filter((_, j) => i !== j))}>
                Remove
              </button>
            </div>
          </article>
        ))}
        {rows.length > 0 && transfer && (
          <button
            type="button"
            className="primary"
            disabled={rows.some(
              (r) =>
                !r.questionText.trim() ||
                !r.correctAnswer.trim() ||
                !Number.isInteger(r.points) ||
                r.points < 1 ||
                r.points > 1000,
            )}
            onClick={() => transfer(rows)}
          >
            Use {rows.length} in assignment
          </button>
        )}
        {rows.length > 0 && (
          <button
            className="primary"
            disabled={
              !term ||
              rows.some(
                (r) =>
                  !r.questionText.trim() ||
                  !r.correctAnswer.trim() ||
                  !Number.isInteger(r.points) ||
                  r.points < 1 ||
                  r.points > 1000,
              )
            }
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Save ' + rows.length + ' to school bank'}
          </button>
        )}
      </fieldset>
    </details>
  );
}
