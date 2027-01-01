import { useState } from 'react';
import {
  request,
  submitRecordAssignment,
  type AssignmentResponse,
  type AssignmentRecord,
  type AssignmentItem,
} from './api';
import { QuestionBank } from './QuestionBank';
import { shuffle } from './question-generator';
import './assignment-tools.css';

export function AssignmentTools({
  classId,
  subjectId,
  rows,
  update,
}: {
  classId: string;
  subjectId: string;
  rows: AssignmentItem[];
  update: (items: AssignmentItem[]) => void;
}) {
  const [open, toggle] = useState(false);
  const [notice, say] = useState('');
  function transfer(items: AssignmentItem[]) {
    const used = new Set(rows.map((q) => q.questionText.trim().toLowerCase()));
    const fresh = items.filter((q) => {
      const k = q.questionText.trim().toLowerCase();
      if (used.has(k)) return false;
      used.add(k);
      return true;
    });
    if (fresh.length + rows.length > 30) {
      say('Choose fewer questions. An assignment holds up to 30.');
      return;
    }
    update([...rows, ...fresh]);
    say(
      fresh.length +
        ' added. ' +
        (items.length - fresh.length) +
        ' duplicates skipped.',
    );
    toggle(false);
  }
  return (
    <section className="mark-panel">
      <h3>Assignment questions · {rows.length} / 30</h3>
      <p>
        Use written instructions alone, or add questions for students to answer
        individually.
      </p>
      <div className="mark-actions">
        <button
          type="button"
          onClick={() => toggle(!open)}
          aria-expanded={open}
        >
          {open ? 'Close library' : 'Browse or generate questions'}
        </button>
        {rows.length > 1 && (
          <button type="button" onClick={() => update(shuffle(rows))}>
            Shuffle order
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <QuestionBank
          assignment={{ classId, subjectId, transfer }}
          classes={[]}
          subjects={[]}
          exam={null}
          questions={[]}
          added={() => {}}
        />
      )}
      {rows.length > 0 && (
        <>
          <strong>
            {rows.reduce((sum, q) => sum + q.points, 0)} points · Review before
            publishing
          </strong>
          {rows.map((q, i) => (
            <article key={i}>
              <strong>
                {i + 1}. {q.questionText}
              </strong>
              <p>{q.options.join(' · ')}</p>
              <details>
                <summary>Teacher answer key</summary>
                {q.correctAnswer}
              </details>
              <div className="mark-actions">
                <label>
                  Points
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={q.points || ''}
                    onChange={(e) =>
                      update(
                        rows.map((r, j) =>
                          i === j
                            ? { ...r, points: Number(e.target.value) }
                            : r,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  onClick={() => update(rows.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
type Review = {
  answerKey: string[];
  submissions: Array<
    AssignmentResponse & {
      _id: string;
      studentId?: {
        admissionNumber: string;
        userId?: { firstName: string; lastName: string };
      };
    }
  >;
};
export function AssignmentCard({
  item,
  isStudent,
  published,
}: {
  item: AssignmentRecord;
  isStudent: boolean;
  published: () => void;
}) {
  const [review, show] = useState<Review>();
  const [submission, set] = useState(item.submission);
  const [text, write] = useState(item.submission?.answerText ?? '');
  const [answers, answer] = useState(item.submission?.answers ?? []);
  const [busy, lock] = useState(false);
  const [error, fail] = useState('');
  const [editing, edit] = useState(!submission);
  const rows = item.questions ?? [];
  const url = '/records/assignments/' + item._id;
  async function run(task: () => Promise<void>) {
    lock(true);
    fail('');
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      lock(false);
    }
  }
  function send() {
    return run(async () => {
      const payload = rows.length
        ? { answers: rows.map((_, i) => answers[i] ?? '') }
        : { answerText: text };
      const result = await submitRecordAssignment({
        assignmentId: item._id,
        ...payload,
      });
      set({ ...result.submission, ...payload });
      edit(false);
    });
  }
  return (
    <article className="mark-panel assignment-card">
      <small>
        {typeof item.subjectId === 'object' && item.subjectId?.name} ·{' '}
        {item.status.toUpperCase()}
      </small>
      <h3>{item.title}</h3>
      <time>Due {new Date(item.dueAt).toLocaleString()}</time>
      <p className="assignment-copy">{item.description}</p>
      {!!rows.length && (
        <strong>
          {rows.length} questions · {rows.reduce((n, q) => n + q.points, 0)}{' '}
          points
        </strong>
      )}
      {error && <p role="alert">{error}</p>}
      {isStudent ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {submission && (
            <p role="status">
              Submission · {submission.status}{' '}
              {submission.submittedAt &&
                new Date(submission.submittedAt).toLocaleString()}
            </p>
          )}
          <fieldset disabled={busy || !editing}>
            {rows.length ? (
              rows.map((q, i) => {
                const change = (v: string) => {
                  const next = answers.slice();
                  next[i] = v;
                  answer(next);
                };
                return (
                  <fieldset key={i}>
                    <legend>
                      {i + 1}. {q.questionText} ({q.points} pts)
                    </legend>
                    {q.options.length ? (
                      q.options.map((v) => (
                        <label key={v} className="assignment-choice">
                          <input
                            type="radio"
                            name={'q' + i}
                            checked={answers[i] === v}
                            required
                            onChange={() => change(v)}
                          />
                          {v}
                        </label>
                      ))
                    ) : (
                      <textarea
                        aria-label={'Answer ' + (i + 1)}
                        value={answers[i] ?? ''}
                        required
                        maxLength={5000}
                        onChange={(e) => change(e.target.value)}
                      />
                    )}
                  </fieldset>
                );
              })
            ) : (
              <label>
                Your answer
                <textarea
                  required
                  rows={4}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
            )}
          </fieldset>
          {editing ? (
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Submitting…' : 'Submit assignment'}
            </button>
          ) : (
            submission?.status !== 'graded' && (
              <button type="button" onClick={() => edit(true)}>
                Revise answers
              </button>
            )
          )}
        </form>
      ) : (
        <>
          <div className="mark-actions">
            {item.status === 'draft' && (
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await request(url + '/publish', { method: 'POST' });
                    published();
                  })
                }
              >
                Publish draft
              </button>
            )}
            <button
              disabled={busy}
              onClick={() =>
                review
                  ? show(undefined)
                  : void run(async () =>
                      show(await request<Review>(url + '/review')),
                    )
              }
            >
              {review ? 'Close review' : 'Questions & submissions'}
            </button>
          </div>
          {review && (
            <>
              {rows.map((q, i) => (
                <p key={i}>
                  {i + 1}. {q.questionText} · {q.points} pts
                  <br />
                  Answer · {review.answerKey[i]}
                </p>
              ))}
              <strong>{review.submissions.length} submissions</strong>
              {review.submissions.map((s) => (
                <details key={s._id}>
                  <summary>
                    {s.studentId?.userId?.firstName}{' '}
                    {s.studentId?.userId?.lastName} ·{' '}
                    {s.studentId?.admissionNumber} · {s.status}
                  </summary>
                  {s.answers?.length ? (
                    s.answers.map((v, i) => (
                      <p key={i}>
                        {i + 1}. {v}
                        <br />
                        <small>Key · {review.answerKey[i]}</small>
                      </p>
                    ))
                  ) : (
                    <p className="assignment-copy">{s.answerText}</p>
                  )}
                </details>
              ))}
            </>
          )}
        </>
      )}
    </article>
  );
}
