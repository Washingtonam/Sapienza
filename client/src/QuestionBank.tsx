import { PresetBuilder } from './PresetBuilder';
import type { Starter } from './question-generator';
import { useEffect, useState } from 'react';
import {
  request,
  addCbtQuestion,
  type AssignmentItem,
  type SchoolClass,
  type SchoolSubject,
  type CbtExamRecord,
  type CbtQuestionRecord,
} from './api';
import './assessment-tools.css';
type Question = Omit<CbtQuestionRecord, 'id' | 'order'> & {
  term: string;
  topic: string;
  difficulty: string;
  correctAnswer: string;
  _id: string;
};
type Page = {
  starter?: Starter;
  items: Question[];
  count: number;
  terms: string[];
  topics: string[];
};
const ref = (value?: string | { _id: string }) =>
  typeof value === 'string' ? value : value?._id;
const path = '/cbt/bank';
const levels = ['Easy', 'Medium', 'Hard'];

export function QuestionBank({
  assignment,
  classes,
  subjects,
  exam,
  questions,
  added,
}: {
  assignment?: {
    classId: string;
    subjectId: string;
    transfer: (rows: AssignmentItem[]) => void;
  };
  classes: SchoolClass[];
  subjects: SchoolSubject[];
  exam: CbtExamRecord | null;
  questions: CbtQuestionRecord[];
  added: (item: CbtQuestionRecord) => void;
}) {
  const [classId, setClass] = useState(
    assignment?.classId ?? ref(exam?.classId) ?? '',
  );
  const [subjectId, setSubject] = useState(
    assignment?.subjectId ?? ref(exam?.subjectId) ?? '',
  );
  const [term, setTerm] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [data, load] = useState<Page>();
  const [error, fail] = useState('');
  const [note, say] = useState('');
  const [busy, lock] = useState(false);
  const [type, kind] = useState<Question['type']>('multiple_choice');
  const [choices, options] = useState('');
  const choicesList =
    type === 'true_false'
      ? ['True', 'False']
      : type === 'short_answer'
        ? []
        : choices
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean);
  const match =
    exam && classId === ref(exam.classId) && subjectId === ref(exam.subjectId);
  function reset() {
    setTerm('');
    setTopic('');
    setDifficulty('');
    setPage(1);
    load(undefined);
    say('');
    fail('');
  }
  useEffect(() => {
    let live = true;
    if (!classId || !subjectId) return;
    const params = new URLSearchParams({
      classId,
      subjectId,
      page: String(page),
    });
    if (term) params.set('term', term);
    if (topic) params.set('topic', topic);
    if (difficulty) params.set('difficulty', difficulty);
    fail('');
    request<Page>(path + '?' + params)
      .then((r) => {
        if (live) load(r);
      })
      .catch((e) => {
        if (live) {
          fail(e.message);
          load(undefined);
        }
      });
    return () => {
      live = false;
    };
  }, [classId, subjectId, term, topic, difficulty, page, version]);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    lock(true);
    fail('');
    say('');
    try {
      await request(path, {
        method: 'POST',
        body: JSON.stringify({
          ...fields,
          type,
          options: choicesList,
          points: Number(fields.points),
          classId,
          subjectId,
        }),
      });
      form.reset();
      options('');
      kind('multiple_choice');
      setTopic('');
      setDifficulty('');
      setPage(1);
      setTerm(String(fields.term));
      refresh((v) => v + 1);
      say('Saved to the school bank. Add it to an exam when ready.');
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  async function add(q: Question) {
    if (!match) return;
    lock(true);
    fail('');
    say('');
    try {
      const r = await addCbtQuestion(exam._id, {
        questionText: q.questionText,
        correctAnswer: q.correctAnswer,
        options: q.options,
        type: q.type,
        points: q.points,
        order: 1 + Math.max(0, ...questions.map((x) => x.order)),
      });
      added(r.question);
      say('Added to ' + exam.title);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="mark-panel">
      <h3>School question bank</h3>
      <p>
        {assignment
          ? 'Use saved questions or generate a set for this assignment.'
          : match
            ? 'Adding questions to ' + exam.title
            : 'Choose a class and subject to build your library. Select an exam below to reuse questions.'}
      </p>
      <div className="mark-fields">
        {!assignment && (
          <>
            <label>
              Class
              <select
                disabled={busy}
                value={classId}
                onChange={(e) => {
                  setClass(e.target.value);
                  reset();
                }}
              >
                <option value="">Choose class</option>
                {classes.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} · {c.level}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject
              <select
                disabled={busy}
                value={subjectId}
                onChange={(e) => {
                  setSubject(e.target.value);
                  reset();
                }}
              >
                <option value="">Choose subject</option>
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {data && (
          <>
            <label>
              Term
              <select
                value={term}
                onChange={(e) => {
                  setTerm(e.target.value);
                  setTopic('');
                  setPage(1);
                }}
              >
                <option value="">All terms</option>
                {data.terms.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Topic
              <select
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All topics</option>
                {data.topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Difficulty
              <select
                value={difficulty}
                onChange={(e) => {
                  setDifficulty(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All levels</option>
                {levels.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {data && (
        <>
          {data.starter && (
            <PresetBuilder
              key={classId + subjectId}
              transfer={assignment?.transfer}
              starter={data.starter}
              terms={data.terms}
              initialTerm={term}
              initialDifficulty={difficulty}
              classId={classId}
              subjectId={subjectId}
              done={(selected, message) => {
                setPage(1);
                setTopic('');
                setDifficulty('');
                setTerm(selected);
                say(message);
                refresh((v) => v + 1);
              }}
            />
          )}
          <details>
            <summary>+ New bank question</summary>
            <form onSubmit={save}>
              <div className="mark-fields">
                <label>
                  Term
                  <select name="term" required defaultValue={term}>
                    <option value="">Choose term</option>
                    {data.terms.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Curriculum topic
                  <input
                    required
                    name="topic"
                    maxLength={120}
                    defaultValue={topic}
                    list="topics"
                  />
                </label>
                <datalist id="topics">
                  {data.topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </datalist>
                <label>
                  Difficulty
                  <select
                    name="difficulty"
                    defaultValue={difficulty || 'Medium'}
                  >
                    {levels.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Points
                  <input
                    name="points"
                    type="number"
                    min={1}
                    max={1000}
                    defaultValue={1}
                    required
                  />
                </label>
                <label>
                  Format
                  <select
                    value={type}
                    onChange={(e) => kind(e.target.value as Question['type'])}
                  >
                    <option value="multiple_choice">Multiple choice</option>
                    <option value="true_false">True or false</option>
                    <option value="short_answer">Short answer</option>
                  </select>
                </label>
              </div>
              <label>
                Question
                <textarea name="questionText" maxLength={3000} required />
              </label>
              {type === 'multiple_choice' && (
                <label>
                  Choices, one per line
                  <textarea
                    value={choices}
                    onChange={(e) => options(e.target.value)}
                    required
                  />
                </label>
              )}
              <label>
                Correct answer
                {type === 'short_answer' ? (
                  <input name="correctAnswer" required />
                ) : (
                  <select name="correctAnswer" required>
                    <option value="">Choose answer</option>
                    {choicesList.map((v, i) => (
                      <option key={i}>{v}</option>
                    ))}
                  </select>
                )}
              </label>
              <div className="mark-actions">
                <button className="primary" disabled={busy}>
                  Save to bank
                </button>
              </div>
            </form>
          </details>
          <p>
            {data.count} questions · Shared across arms at this level in your
            school
          </p>
          {data.items.map((q) => (
            <article key={q._id}>
              <small>
                {q.term} · {q.topic} · {q.difficulty} · {q.points} pts
              </small>
              <p>{q.questionText}</p>
              <details>
                <summary>Review answer</summary>
                {q.options.join(' / ')}
                <p>Answer · {q.correctAnswer}</p>
              </details>
              {assignment && (
                <button type="button" onClick={() => assignment.transfer([q])}>
                  Use in assignment
                </button>
              )}
              {match && (
                <button
                  type="button"
                  disabled={
                    busy ||
                    questions.some((x) => x.questionText === q.questionText)
                  }
                  onClick={() => void add(q)}
                >
                  {questions.some((x) => x.questionText === q.questionText)
                    ? 'Already added'
                    : 'Add to ' + exam.title}
                </button>
              )}
            </article>
          ))}
          {data.count > 20 && (
            <div className="mark-actions">
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              Page {page}
              <button
                disabled={page * 20 >= data.count}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
