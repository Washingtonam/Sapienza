import { Link } from 'react-router-dom';
import type { enrollStudent } from './api';
import './portal-access.css';

export type Registration = Pick<
  Awaited<ReturnType<typeof enrollStudent>>,
  'student' | 'guardian'
> & { password: string };

export function RegistrationAccess({
  details,
  dismiss,
}: {
  details: Registration;
  dismiss: () => void;
}) {
  const { student, guardian, password } = details;
  return (
    <section className="access-box" aria-label="New account details">
      <h3>
        Sign-in details for {student.firstName} {student.lastName}
      </h3>
      <p>
        Share each login privately with its owner. Save the temporary passwords
        securely before closing.
      </p>
      <div className="access-grid">
        <article>
          <strong>Student portal</strong>
          <p>Assignments, tests and results</p>
          <span>Student login code</span>
          <code>{student.loginCode}</code>
          <details>
            <summary>Show student password</summary>
            <code>{password}</code>
          </details>
        </article>
        {guardian && (
          <article>
            <strong>Parent portal</strong>
            <p>Family updates and school fees</p>
            <span>Guardian email</span>
            <code>{guardian.email}</code>
            {guardian.accountCreated ? (
              <details>
                <summary>Show guardian password</summary>
                <code>{guardian.temporaryPassword}</code>
              </details>
            ) : (
              <p>Already linked. Use the existing parent password.</p>
            )}
          </article>
        )}
      </div>
      <button type="button" onClick={dismiss}>
        Close sign-in details
      </button>
    </section>
  );
}

export function ParentHome() {
  return (
    <section className="access-box">
      <small>PARENT PORTAL</small>
      <h2>My family</h2>
      <p>
        Review updates for your children below. For assignments and tests, sign
        out and use the student's login code.
      </p>
      <div className="access-grid">
        {[
          ['/family/fees', 'School fees', 'Check invoices and balances'],
          ['/timetable', 'Weekly timetable', 'Plan the school week'],
          ['/notifications', 'Notifications', 'Read school updates'],
          ['/support', 'Support desk', 'Contact the school'],
        ].map(([url, name, hint]) => (
          <Link key={url} to={url}>
            <strong>{name} →</strong>
            <span>{hint}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
