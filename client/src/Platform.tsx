import { InstallApp } from './InstallApp';
import { SchoolDemo } from './SchoolDemo';
import { Link, Outlet, useMatch } from 'react-router-dom';
import './platform.css';
import './showcase.css';
import { SchoolInterview } from './SchoolEnquiry';
import { useEffect, useRef, useState } from 'react';

function Campus() {
  return (
    <svg viewBox="0 0 480 410" aria-hidden="true">
      <circle cx="240" cy="206" r="196" fill="#ddeadf" />
      <circle cx="335" cy="98" r="49" fill="#f5bf59" />
      <path
        d="M53 175Q67 150 87 159Q108 116 139 160Q158 158 169 175Z M300 187Q321 153 346 169Q372 137 396 187Z"
        fill="#fffdf6"
      />
      <ellipse cx="240" cy="348" rx="229" ry="26" fill="#9bc4a9" />
      <path d="M74 216H406V341H74Z" fill="#fff9e8" />
      <path d="M51 220L90 181H390L429 220Z" fill="#267568" />
      {[86, 130, 326, 370].map((x) => (
        <g key={x}>
          {[236, 289].map((y) => (
            <rect
              key={y}
              x={x}
              y={y}
              width="23"
              height="33"
              rx="3"
              fill="#679c91"
            />
          ))}
        </g>
      ))}
      <path d="M240 140V44" stroke="#123f39" strokeWidth="5" />
      <path d="M242 44Q266 31 296 48V84Q267 69 242 81Z" fill="#dc6d45" />
      <path d="M166 341V178L240 116L314 178V341Z" fill="#f1be74" />
      <path
        d="M146 190L240 110L334 190"
        stroke="#123f39"
        strokeWidth="16"
        fill="none"
      />
      <circle
        cx="240"
        cy="187"
        r="28"
        fill="#fffdf5"
        stroke="#123f39"
        strokeWidth="5"
      />
      <path
        d="M240 167V187L254 195"
        fill="none"
        stroke="#123f39"
        strokeWidth="4"
      />
      <path d="M204 341V278A36 36 0 0 1 276 278V341Z" fill="#144940" />
      <path d="M177 341H303M163 353H317" stroke="#fff9e8" strokeWidth="12" />
      {[54, 426].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="269" rx="30" ry="58" fill="#388465" />
          <path
            d={`M${x} 348v-84m0 34l-15 -16`}
            stroke="#123f39"
            strokeWidth="5"
          />
        </g>
      ))}
    </svg>
  );
}

const stories = [
  {
    time: '7:30 am',
    role: 'Registrar',
    title: 'Ada joins the class register.',
    body: 'The registrar checks Ada’s details and places her in JSS 1A. Her teacher can now see her on the attendance list.',
    example: 'Class register',
    rows: [
      ['Student', 'Ada Okoro'],
      ['Class', 'JSS 1A'],
      ['Enrolment', 'Active'],
    ],
    before: ['Checking details', 'Unassigned', 'Pending'],
  },
  {
    time: '8:00 am',
    role: 'Teacher',
    title: 'One tap records attendance.',
    body: 'Ada’s teacher marks her present and schedules a fractions test for the class. The test will count for 20 marks.',
    example: 'Morning register · JSS 1A',
    rows: [
      ['Ada Okoro', 'Present'],
      ['Class attendance', '31 of 32'],
      ['Maths test', '10:00 am'],
    ],
    before: ['Unmarked', '30 of 32', 'Draft'],
  },
  {
    time: '10:00 am',
    role: 'Student',
    title: 'Ada takes her maths test.',
    body: 'Her answers save as she works. She gets 16 questions right out of 20, and her mark goes straight into Grades.',
    example: 'Mathematics · Fractions',
    rows: [
      ['Answers saved', '20 of 20'],
      ['Test score', '80%'],
      ['Mark in Grades', '16 / 20'],
    ],
    before: ['19 of 20', 'Awaiting submission', 'Pending'],
  },
  {
    time: '11:30 am',
    role: 'Bursar',
    title: 'A bank transfer clears part of the bill.',
    body: 'The bursar records a payment from Ada’s family. Once approved, it reduces the balance on her term invoice.',
    example: 'First term · Fee statement',
    rows: [
      ['Bank transfer', '₦90,000'],
      ['Payment', 'Approved'],
      ['Balance', '₦30,000'],
    ],
    before: ['Checking reference', 'Pending', '₦120,000'],
  },
  {
    time: '2:00 pm',
    role: 'School leader',
    title: 'The term report is ready for review.',
    body: 'Ada’s test mark joins her exam score. The school leader reviews the total before the school publishes her report.',
    example: 'First term · Mathematics',
    rows: [
      ['Test + exam', '16 + 68'],
      ['Subject total', '84 / 100'],
      ['Report card', 'Published'],
    ],
    before: ['Checking marks', 'Calculating', 'In review'],
  },
  {
    time: '4:00 pm',
    role: 'Parent',
    title: 'Ada’s family catches up at home.',
    body: 'Her parent signs in with a guardian account to check attendance, view the new report and see what remains to pay.',
    example: 'Ada’s first term',
    rows: [
      ['Today', 'Present'],
      ['Mathematics', '84%'],
      ['Fee balance', '₦30,000'],
    ],
    before: ['Opening register', 'Opening report', 'Opening invoice'],
  },
];
const tools = [
  [
    'School setup',
    'Set your crest, colours, sessions and terms. Organise classes from daycare to SS 3, including separate arms.',
    'M3 9L12 3L21 9M5 10V20H19V10M10 20V13H14V20',
  ],
  [
    'Enrolment & staff',
    'Import students and staff from spreadsheets, manage class registers and give each person access for their role.',
    'M15 21V19Q15 14 8 14T1 19V21M12 7A4 4 0 1 1 4 7A4 4 0 1 1 12 7M17 4Q23 7 17 11M18 15Q23 16 23 21',
  ],
  [
    'Lessons & attendance',
    'Assign subject teachers, generate weekly timetables, adjust periods and see which classes have taken attendance.',
    'M3 5H21V21H3ZM7 3V8M17 3V8M3 11H21M9 16L11 18L15 14',
  ],
  [
    'Assignments & CBT',
    'Reuse questions, schedule timed tests and collect submissions. See which students need help with a particular question.',
    'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
  ],
  [
    'Grades & reports',
    'Choose which tests count, set grading scales, compare subject performance and publish approved report cards.',
    'M4 3V21H22M9 16V12M14 16V5M19 16V9',
  ],
  [
    'Fees & payments',
    'Plan charges across classes, issue invoices, record offline payments and track outstanding balances by student.',
    'M5 3H19V21L15 19L12 21L9 19L5 21ZM9 8H15M9 12H15M9 16H12',
  ],
];
function Sample() {
  return (
    <div
      className="mt-scene"
      aria-label="Illustrative school dashboard with sample figures"
    >
      <div className="mt-window">
        <div className="mt-bar">
          <b> M </b> School overview <span>Sample data</span>
        </div>
        <div className="mt-welcome">
          <div>
            <small>FIRST TERM</small>
            <strong>Good morning, Amaka</strong>
          </div>
          <Campus />
        </div>
        <div className="mt-numbers">
          {[
            ['Students', '864'],
            ['Staff', '48'],
            ['Classes', '26'],
          ].map(([key, value]) => (
            <div key={key}>
              {key}
              <b>{value}</b>
            </div>
          ))}
        </div>
        <div className="mt-chart">
          <b>Weekly attendance</b>
          <span>● Present</span>
          <div>
            {[88, 96, 78, 91, 94].map((v, i) => (
              <div key={i}>
                <i style={{ height: v + '%' }} />
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][i]}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-float">
        <b>✓</b>
        <div>
          Report cards published<span>JSS 1A · 32 students</span>
        </div>
      </div>
      <svg className="mt-spark" viewBox="0 0 68 70" aria-hidden="true">
        <path
          d="M34 0V70M0 35H68M10 10L58 60M58 10L10 60"
          stroke="#f6ad38"
          strokeWidth="9"
        />
      </svg>
    </div>
  );
}
const sceneMs = 10000;
const totalMs = sceneMs * stories.length;
function Tour({ school, start }: { school: string; start: () => void }) {
  const [elapsed, seek] = useState(0);
  const [playing, play] = useState(false);
  const player = useRef<HTMLDivElement>(null);
  const ended = elapsed >= totalMs;
  const index = Math.min(stories.length - 1, Math.floor(elapsed / sceneMs));
  const story = stories[index];
  const time = elapsed - index * sceneMs;
  const running = playing && !ended;
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const pause = () => play(false);
    const hidden = () => {
      if (document.hidden) pause();
    };
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) pause();
    });
    if (player.current) observer.observe(player.current);
    document.addEventListener('visibilitychange', hidden);
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = now - last;
      last = now;
      seek((old) => Math.min(totalMs, old + delta));
    }, 100);
    return () => {
      clearInterval(id);
      observer.disconnect();
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [running]);
  function jump(i: number, auto = false) {
    seek(i * sceneMs);
    play(auto);
  }
  function toggle() {
    if (running) {
      play(false);
      return;
    }
    if (ended) seek(0);
    play(true);
    player.current?.scrollIntoView({ block: 'nearest' });
  }
  const clock = (ms: number) =>
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return (
    <section id="tour" className="mt-tour">
      <div className="mt-wrap">
        <small>Guided tour · One minute</small>
        <h2>A school day with Ada.</h2>
        <p>
          Press play to follow six school roles, or choose one to explore at
          your own pace.
        </p>
        <div className="mt-tabs">
          {stories.map((s, i) => (
            <button
              key={s.role}
              aria-pressed={i === index}
              onClick={() => jump(i)}
            >
              {s.role}
            </button>
          ))}
        </div>
        <div className="day-player" ref={player}>
          <div className="day-controls">
            <button onClick={toggle}>
              {ended
                ? 'Replay tour'
                : running
                  ? 'Pause tour'
                  : elapsed
                    ? 'Resume tour'
                    : 'Play tour'}
            </button>
            <button disabled={!elapsed} onClick={() => jump(0, true)}>
              Restart
            </button>
            <button
              disabled={index === 0}
              onClick={() => jump(index - 1, running)}
            >
              Previous
            </button>
            <button
              disabled={index === stories.length - 1}
              onClick={() => jump(index + 1, running)}
            >
              Next
            </button>
            <a href="#features" onClick={() => play(false)}>
              Skip tour ↓
            </a>
            <span>
              {clock(elapsed)} / {clock(totalMs)}
            </span>
          </div>
          <progress max={totalMs} value={elapsed} aria-label="Tour progress" />
          <div
            className="mt-story"
            aria-live={running ? 'off' : 'polite'}
            key={index}
          >
            <div>
              <small>
                {story.time} · {story.role} · {index + 1} of {stories.length}
              </small>
              <h3>{story.title}</h3>
              <p>{story.body}</p>
              {ended ? (
                <button onClick={start}>Request a school demo →</button>
              ) : (
                <a href="#demo" onClick={() => play(false)}>
                  Try the interactive demo ↑
                </a>
              )}
            </div>
            <div className="mt-slip" data-running={running}>
              <small>{school.trim() || 'Meadow School'} · Sample</small>
              <h3>{story.example}</h3>
              {story.rows.map(([key, value], i) => {
                const pending = (running || time > 0) && time < 1800 * (i + 1);
                return (
                  <div key={key} className={pending ? 'day-wait' : 'day-ready'}>
                    <span>{key}</span>
                    <b key={String(pending)}>
                      {pending ? story.before[i] : value}
                    </b>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
export function Platform({ destination }: { destination: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [demoSchool, setDemoSchool] = useState('');
  const start = () => dialog.current?.showModal();
  const login = useMatch('/login');
  const action = destination === '/login' ? 'Sign in' : 'Open dashboard';
  const brand = (
    <Link to="/" className="sms-brand">
      <b>M</b> Marthington SMS
    </Link>
  );
  if (login)
    return (
      <main className="sms">
        <header>
          {brand}
          <Link to="/">Home</Link>
        </header>
        <div className="sms-install-login"><InstallApp /></div>
        <Outlet />
      </main>
    );
  return (
    <main className="mt-page">
      <dialog
        ref={dialog}
        className="mt-dialog"
        aria-labelledby="mt-enquiry-title"
      >
        <SchoolInterview
          suggestedSchool={demoSchool.trim()}
          close={() => dialog.current?.close()}
        />
      </dialog>
      <header className="mt-wrap">
        {brand}
        <nav aria-label="Page sections">
          <a href="#demo">Try the demo</a>
          <a href="#tour">Watch tour</a>
          <InstallApp />
        </nav>
        <Link className="mt-btn" to={destination}>
          {action} →
        </Link>
      </header>
      <section className="mt-wrap mt-hero">
        <div>
          <small>
            <i /> School management for Nigeria
          </small>
          <h1>
            One school.
            <br />
            Every role.
            <br />
            <em>Connected.</em>
          </h1>
          <p>
            Marthington SMS brings enrolment, teaching, fees and results
            together. Staff work from the same student records, and families
            follow progress from home.
          </p>
          <div className="mt-actions">
            <button className="mt-btn" onClick={start} aria-haspopup="dialog">
              Get your school started →
            </button>
            <a href="#demo">Try the demo ↓</a>
          </div>
          <p className="mt-hint">Request onboarding or a demo via WhatsApp.</p>
        </div>
        <Sample />
      </section>
      <SchoolDemo
        school={demoSchool}
        rename={setDemoSchool}
        start={start}
        tour={
          <>
            <Tour school={demoSchool} start={start} />
            <section id="features" className="mt-wrap mt-section">
              <small>Platform features</small>
              <h2>From the first register to the final report.</h2>
              <div className="mt-tools">
                {tools.map(([name, body, path]) => (
                  <article key={name}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={path} />
                    </svg>
                    <h3>{name}</h3>
                    <p>{body}</p>
                  </article>
                ))}
              </div>
            </section>
          </>
        }
      />
      <section id="setup" className="mt-wrap mt-section mt-setup">
        <div>
          <small>Getting started</small>
          <h2>Bring your school on board.</h2>
          <p>
            Each school has its own code, branding, records and staff
            permissions.
          </p>
          <button className="mt-btn" onClick={start} aria-haspopup="dialog">
            Start your WhatsApp enquiry →
          </button>
        </div>
        <ol>
          {[
            [
              'Tell us about your school',
              'Answer a few questions and send your request on WhatsApp. We’ll discuss pricing and setup. After registration, your administrator receives a school code and sign-in details.',
            ],
            [
              'Prepare the new term',
              'Open School setup to choose the session, terms, classes and subjects. Import staff and students, then assign teachers and prepare fees.',
            ],
            [
              'Share access with your community',
              'Give everyone the school sign-in link. Staff and parents use their registered email, while students use their school-issued login code. Each person uses their own password.',
            ],
          ].map(([title, body], i) => (
            <li key={title}>
              <b>0{i + 1}</b>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="mt-wrap mt-section mt-faq">
        <small>Common questions</small>
        <h2>Before your first term</h2>
        {[
          [
            'Can we bring our existing student lists?',
            'Yes. Set up your classes and download the school’s spreadsheet template. Enter the students and their classes together, then review the import before enrolment. Staff have a separate template.',
          ],
          [
            'Do parents have to pay fees online?',
            'No. Families can keep paying through the school’s usual channels. The bursar records payments and the school checks them before updating balances.',
          ],
          [
            'Can we keep our own grading system?',
            'Yes. The school can set grade boundaries and decide how much tests and exams count. Teachers can also run practice tests that stay out of term grades.',
          ],
          [
            'Who can see school records?',
            'Each person signs in to their school with an individual account. Teachers work with assigned classes and subjects, bursars handle finance, and parents follow the children linked to their accounts.',
          ],
          [
            'What if the internet drops during a test?',
            'Students can keep working in the open test while the browser tries to reconnect. The timer keeps running. Only answers received by the server before the deadline count.',
          ],
        ].map(([question, answer]) => (
          <details key={question}>
            <summary>{question}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
      <section className="try-cta">
        <div className="mt-wrap">
          <h2>Ready to bring your school on board?</h2>
          <button className="mt-btn" onClick={start} aria-haspopup="dialog">
            Talk to us on WhatsApp →
          </button>
        </div>
      </section>
      <footer className="mt-wrap">
        <a href="#setup">Getting started</a>
        {brand}
        <Link to="/school">School website and admissions →</Link>
        <Link to={destination}>{action} →</Link>
      </footer>
    </main>
  );
}
