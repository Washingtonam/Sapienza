import { Link, Outlet, useMatch } from 'react-router-dom';
import './platform.css';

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

export function Platform({ destination }: { destination: string }) {
  const login = useMatch('/login');
  const action = destination === '/login' ? 'Sign in' : 'Open dashboard';
  return (
    <main className="sms">
      <header>
        <Link to="/" className="sms-brand">
          <b>M</b> Marthington SMS
        </Link>
        <Link to={login ? '/' : destination}>{login ? 'Home' : action}</Link>
      </header>
      {login ? (
        <Outlet />
      ) : (
        <>
          <section className="sms-intro">
            <div>
              <small>School management system</small>
              <h1>
                Your school day,
                <br />
                <em>all in one place.</em>
              </h1>
              <p>
                Take attendance, track fees and share results. Marthington SMS
                connects school leaders, teachers and families in one portal.
              </p>
              <Link className="sms-action" to={destination}>
                {destination === '/login' ? 'Sign in to your school' : action}
                　→
              </Link>
            </div>
            <Campus />
          </section>
          <div className="sms-features">
            <div>
              <strong>Administration</strong>
              <p>Manage enrolment, staff records and school fees.</p>
            </div>
            <div>
              <strong>Teaching</strong>
              <p>Mark attendance, set assignments and prepare reports.</p>
            </div>
            <div>
              <strong>Families</strong>
              <p>Follow student progress and keep up with notices.</p>
            </div>
          </div>
          <footer>
            <Link to="/school">School website and admissions</Link>
          </footer>
        </>
      )}
    </main>
  );
}
