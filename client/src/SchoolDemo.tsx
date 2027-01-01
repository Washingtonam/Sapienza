import { useState } from 'react';
import {
  downloadSample,
  colours,
  type DemoBrand,
  grade,
  money,
  names,
  quiz,
  sampleRecords,
  type SampleRecord,
} from './demo-data';
import './demo.css';

function Paper({ record, brand }: { record: SampleRecord; brand: DemoBrand }) {
  return (
    <div className="try-paper" key={record.title}>
      <small>{brand.name} · Sample only</small>
      <h3>{record.title}</h3>
      <p>{record.caption}</p>
      <div className="try-scroll">
        <table>
          <tbody>
            {record.rows.map((row, i) => (
              <tr key={i}>
                {row.map((text, j) =>
                  i ? <td key={j}>{text}</td> : <th key={j}>{text}</th>,
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        className="try-link"
        onClick={() => downloadSample([record], brand)}
      >
        Download sample ↓
      </button>
    </div>
  );
}

const roles = [
  'Bursar',
  'Teacher',
  'Student',
  'Administrator',
  'Registrar',
  'Parent',
];
export function SchoolDemo({
  tour,
  school,
  rename,
  start,
}: {
  tour: React.ReactNode;
  school: string;
  rename: (name: string) => void;
  start: () => void;
}) {
  const [colour, tint] = useState<DemoBrand['colour']>('Forest');
  const brand = { name: school.trim() || 'Meadow School', colour };
  const style = { '--sample': colours[colour] } as React.CSSProperties;

  const [role, pick] = useState(0);
  const [doc, preview] = useState(3);
  const [paid, pay] = useState(0);
  const [amount, enter] = useState('50000');
  const [marks, mark] = useState(['Unmarked', 'Present', 'Present']);
  const [exam, score] = useState(68);
  const [answer, choose] = useState<string[]>([]);
  const [done, submit] = useState(false);
  const [week, generate] = useState(0);
  const [registered, enrol] = useState(false);
  const [task, setTask] = useState('Attendance');
  const [family, setFamily] = useState(3);
  const records = sampleRecords(paid, exam, marks, week);
  const balance = 120000 - paid;
  const count = marks.filter((x) => x === 'Present').length;
  const receipt = paid
    ? records[1]
    : sampleRecords(50000, exam, marks, week)[1];
  const documents = [records[0], receipt, ...records.slice(2)];
  function reset() {
    rename('');
    tint('Forest');
    pay(0);
    enter('50000');
    mark(['Unmarked', 'Present', 'Present']);
    score(68);
    choose([]);
    submit(false);
    generate(0);
    enrol(false);
    pick(0);
    setTask('Attendance');
    setFamily(3);
    preview(3);
  }
  return (
    <>
      <section id="demo" style={style} className="mt-wrap try-block">
        <small>Interactive school demo</small>
        <h2>Take a seat at the school desk.</h2>
        <p>
          Choose a role and try a task. Changes follow you between roles and
          reset when you reload. All records are fictional.
        </p>
        <div className="try-brand">
          <label>
            Preview your school name
            <input
              maxLength={90}
              placeholder="Meadow School"
              value={school}
              onChange={(e) => rename(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>School colour · {colour}</legend>
            {(Object.keys(colours) as DemoBrand['colour'][]).map((c) => (
              <button
                key={c}
                aria-label={c}
                aria-pressed={colour === c}
                style={{ background: colours[c] }}
                onClick={() => tint(c)}
              >
                {colour === c ? '✓' : ''}
              </button>
            ))}
          </fieldset>
          <a href="#samples">View branded samples ↓</a>
        </div>
        <div className="try-frame">
          <div className="try-head">
            <strong>{brand.name} &nbsp; / &nbsp; JSS 1A</strong>
            <button onClick={reset}>↺ Reset demo</button>
          </div>
          <div className="try-roles">
            {roles.map((r, i) => (
              <button key={r} aria-pressed={role === i} onClick={() => pick(i)}>
                {r}
              </button>
            ))}
          </div>
          <div className="try-body" key={role}>
            {role === 0 && (
              <>
                <div>
                  <small>Fees · Bank transfer</small>
                  <h3>Record Ada’s payment</h3>
                  <p>
                    Try a partial payment. This demo combines recording and
                    approval in one step.
                  </p>
                  {balance > 0 ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const n = Number(amount);
                        if (!Number.isInteger(n) || n < 1 || n > balance)
                          return;
                        pay(paid + n);
                        enter(String(Math.min(n, balance - n)));
                      }}
                    >
                      <label>
                        Payment amount (₦)
                        <input
                          required
                          type="number"
                          min="1"
                          max={balance}
                          step="1"
                          value={amount}
                          onChange={(e) => enter(e.target.value)}
                        />
                      </label>
                      <button className="mt-btn">Record sample payment</button>
                    </form>
                  ) : (
                    <button className="try-link" onClick={() => pick(5)}>
                      Check the parent portal →
                    </button>
                  )}
                  <div className="try-total" role="status">
                    Outstanding balance <b>{money(balance)}</b>
                  </div>
                </div>
                <Paper brand={brand} record={records[paid ? 1 : 0]} />
              </>
            )}
            {role === 1 && (
              <>
                <div>
                  <small>Classroom</small>
                  <h3>Manage your class</h3>
                  <div className="try-roles">
                    {['Attendance', 'Grading'].map((t) => (
                      <button
                        key={t}
                        aria-pressed={task === t}
                        onClick={() => setTask(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  {task === 'Attendance' ? (
                    names.map((name, i) => (
                      <label className="try-line" key={name}>
                        {name}
                        <select
                          value={marks[i]}
                          onChange={(e) =>
                            mark(
                              marks.map((m, j) =>
                                i === j ? e.target.value : m,
                              ),
                            )
                          }
                        >
                          {['Unmarked', 'Present', 'Absent', 'Late'].map(
                            (x) => (
                              <option key={x}>{x}</option>
                            ),
                          )}
                        </select>
                      </label>
                    ))
                  ) : (
                    <>
                      <p>
                        Ada scored 16/20 on her maths test. Move the slider to
                        grade her exam and update the report.
                      </p>
                      <label>
                        Exam score · {exam}/80
                        <input
                          type="range"
                          min={0}
                          max={80}
                          value={exam}
                          onChange={(e) => score(+e.target.value)}
                        />
                      </label>
                      <div className="try-total" role="status">
                        Mathematics{' '}
                        <b>
                          {16 + exam}% · {grade(16 + exam)}
                        </b>
                      </div>
                    </>
                  )}
                </div>
                <Paper
                  brand={brand}
                  record={records[task === 'Attendance' ? 2 : 3]}
                />
              </>
            )}
            {role === 2 && (
              <>
                <div>
                  <small>Practice CBT</small>
                  <h3>Test your fractions</h3>
                  {quiz.map((q, i) => (
                    <fieldset key={i}>
                      <legend>{q.prompt}</legend>
                      <div className="try-roles">
                        {q.options.map((x) => (
                          <button
                            key={x}
                            disabled={done}
                            aria-pressed={answer[i] === x}
                            onClick={() => {
                              const next = answer.slice();
                              next[i] = x;
                              choose(next);
                            }}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                  {done ? (
                    <button
                      className="try-link"
                      onClick={() => {
                        choose([]);
                        submit(false);
                      }}
                    >
                      Try again ↺
                    </button>
                  ) : (
                    <button
                      className="mt-btn"
                      disabled={!quiz.every((_, i) => answer[i])}
                      onClick={() => submit(true)}
                    >
                      Submit practice test
                    </button>
                  )}
                </div>
                <div className="try-paper" role="status">
                  <small>Mathematics</small>
                  <h3>
                    {done
                      ? quiz.filter((q, i) => answer[i] === q.answer).length +
                        ' / 2 correct'
                      : answer.filter(Boolean).length + ' / 2 answered'}
                  </h3>
                  {done &&
                    quiz.map((q) => (
                      <p key={q.prompt}>
                        {q.prompt} <b>{q.answer}</b>
                      </p>
                    ))}
                  <p>Practice scores stay separate from term grades.</p>
                </div>
              </>
            )}
            {role === 3 && (
              <>
                <div>
                  <small>School overview</small>
                  <h3>Plan the school week</h3>
                  <p>
                    Rotate four morning periods across five days. This example
                    covers one class.
                  </p>
                  <button
                    className="mt-btn"
                    onClick={() => generate((week + 1) % 5)}
                  >
                    Generate timetable
                  </button>
                  <div className="try-total">
                    Present today <b>{count} / 3</b>
                  </div>
                  <div className="try-total">
                    Fees collected for Ada <b>{money(paid)}</b>
                  </div>
                </div>
                <Paper brand={brand} record={records[4]} />
              </>
            )}
            {role === 4 && (
              <>
                <div>
                  <small>Student enrolment</small>
                  <h3>Place a new student</h3>
                  <p>
                    Check the admission details and assign Kemi to JSS 1B for
                    the first term.
                  </p>
                  <button
                    className="mt-btn"
                    disabled={registered}
                    onClick={() => enrol(true)}
                  >
                    {registered ? 'Enrolled ✓' : 'Enrol in JSS 1B'}
                  </button>
                </div>
                <div className="try-paper" role="status">
                  <small>Admission · MS004</small>
                  <h3>Kemi Adeyemi</h3>
                  <p>
                    {registered
                      ? 'JSS 1B · Active'
                      : 'Awaiting class placement'}
                  </p>
                  <div className="try-total">
                    JSS 1B class size <b>{registered ? 25 : 24}</b>
                  </div>
                </div>
              </>
            )}
            {role === 5 && (
              <>
                <div>
                  <small>Parent portal</small>
                  <h3>Ada’s first term</h3>
                  <p>Check the changes you made as the teacher or bursar.</p>
                  <div className="try-total">
                    Today <b>{marks[0]}</b>
                  </div>
                  <div className="try-total">
                    Balance <b>{money(balance)}</b>
                  </div>
                  <div className="try-roles">
                    <button
                      aria-pressed={family === 3}
                      onClick={() => setFamily(3)}
                    >
                      Report card
                    </button>
                    <button
                      aria-pressed={family === 0}
                      onClick={() => setFamily(0)}
                    >
                      Fees
                    </button>
                  </div>
                </div>
                <Paper
                  brand={brand}
                  record={records[family === 3 ? 3 : paid ? 1 : 0]}
                />
              </>
            )}
          </div>
        </div>
        <div className="try-next">
          <p>Want to set this up for {school.trim() || 'your school'}?</p>
          <button className="mt-btn" onClick={start} aria-haspopup="dialog">
            Request onboarding →
          </button>
        </div>
      </section>
      {tour}
      <section className="try-trust">
        <div className="mt-wrap">
          <small>How your school stays in control</small>
          <h2>Keep the routines that work.</h2>
          <div>
            {[
              [
                'Your records, your roles',
                'Each school has its own records. Teachers see their assigned classes and subjects. Finance staff manage payments.',
              ],
              [
                'Keep your payment channels',
                'Record bank transfers and cash payments, then check and approve them before updating balances.',
              ],
              [
                'Start with your spreadsheets',
                'Import staff and student lists, organise classes into arms and apply your own grading scale.',
              ],
              [
                'Your identity and support',
                'Use your crest and colours on the school portal. Reach Marthington on WhatsApp for help getting started.',
              ],
            ].map(([title, body]) => (
              <article key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section
        className="mt-wrap mt-section try-docs"
        id="samples"
        style={style}
      >
        <div>
          <small>Sample documents</small>
          <h2>Explore sample school documents.</h2>
          <p>
            Download a printable HTML example. Open it in a browser to print or
            save as PDF. The receipt uses a ₦50,000 example until you record a
            payment.
          </p>
          <div className="try-roles">
            {documents.map((record, i) => (
              <button
                key={i}
                aria-pressed={i === doc}
                onClick={() => preview(i)}
              >
                {record.title}
              </button>
            ))}
          </div>
          <button
            className="mt-btn"
            onClick={() => downloadSample(documents, brand)}
          >
            Download all five samples ↓
          </button>
          <a className="try-edit" href="#demo">
            Edit school name and colour ↑
          </a>
        </div>
        <Paper brand={brand} record={documents[doc]} />
      </section>
    </>
  );
}
