import { useEffect, useState } from 'react';
import { manageSchool, ownerRequest, type SetupProgress } from './api';
import { steps } from './setup-steps';
import './onboarding.css';

export type Handoff = { code: string; name: string; email?: string };
type Review = Handoff & { firstName: string; lastName: string };
type Props = { token: string; back: () => void };
const loginLink = (code: string) =>
  window.location.origin + '/login?school=' + encodeURIComponent(code);

export function Registration({
  token,
  back,
  taken,
  created,
}: Props & { taken: string[]; created: (s: Handoff) => void }) {
  const [review, check] = useState<Review>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [review]);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) || '').trim();
    const details = {
      name: field('name'),
      code: field('code').toUpperCase(),
      firstName: field('firstName'),
      lastName: field('lastName'),
      email: field('email').toLowerCase(),
    };
    const password = String(data.get('password'));
    fail('');
    if (!review) {
      if (taken.includes(details.code))
        return fail(
          'That code is already assigned. Choose another school code.',
        );
      if (details.name.length < 2 || !details.firstName || !details.lastName)
        return fail('Enter the school name and both administrator names.');
      if (
        password.trim().length < 12 ||
        new TextEncoder().encode(password).length > 72
      )
        return fail(
          'Use at least 12 characters and no more than 72 bytes for the temporary password.',
        );
      if (password !== data.get('repeat'))
        return fail('The temporary passwords do not match.');
      check(details);
      return;
    }
    if (password !== data.get('repeat')) {
      check(undefined);
      fail('Recheck the temporary password.');
      return;
    }
    wait(true);
    try {
      await manageSchool(token, 'schools', { ...review, password });
      if (!form.isConnected) return;
      form.reset();
      created({ code: review.code, name: review.name, email: review.email });
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : 'Check the school directory before trying again.',
      );
    } finally {
      wait(false);
    }
  }
  return (
    <section className="owner-summary onboard">
      <button disabled={busy} onClick={back}>
        ← School overview
      </button>
      <h2>Register a school</h2>
      <p>
        Step {review ? 2 : 1} of 2 ·{' '}
        {review ? 'Review registration' : 'School and administrator details'}
      </p>
      <form onSubmit={save}>
        <div className="school-editor" hidden={!!review}>
          <h3>School details</h3>
          <label>
            School name
            <input required name="name" minLength={2} maxLength={120} />
          </label>
          <label>
            School code
            <input
              required
              name="code"
              placeholder="e.g. GREEN01"
              pattern="[A-Za-z0-9]{3,16}"
              maxLength={16}
              title="3 to 16 letters or numbers"
            />
          </label>
          <p>
            Choose a permanent sign-in code of 3 to 16 letters or numbers.
            Everyone at this school will use it.
          </p>
          <h3>First school administrator</h3>
          <label>
            First name
            <input required name="firstName" maxLength={60} />
          </label>
          <label>
            Last name
            <input required name="lastName" maxLength={60} />
          </label>
          <label>
            Email
            <input required type="email" name="email" maxLength={254} />
          </label>
          <p>
            Save the temporary password securely. It cannot be retrieved after
            registration.
          </p>
          <label>
            Temporary password
            <input
              required
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              name="password"
              placeholder="At least 12 characters"
            />
          </label>
          <label>
            Confirm temporary password
            <input
              required
              type="password"
              autoComplete="new-password"
              name="repeat"
            />
          </label>
        </div>
        {review && (
          <div className="on-card">
            <h3>{review.name}</h3>
            <p>
              Permanent school code <strong>{review.code}</strong>
            </p>
            <p>{loginLink(review.code)}</p>
            <h3>First administrator</h3>
            <p>
              {review.firstName} {review.lastName} · {review.email}
            </p>
            <p>
              This creates a separate school workspace and a school owner
              account. The administrator must change the temporary password on
              first sign-in.
            </p>
            <p>
              Every school will need its code to sign in. The original school
              uses STP001. Registration does not activate billing or send an
              email.
            </p>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="on-actions">
          {review && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                check(undefined);
                fail('');
              }}
            >
              Edit details
            </button>
          )}
          <button type="submit" className="sms-action" disabled={busy}>
            {busy
              ? 'Creating school…'
              : review
                ? 'Create school and administrator'
                : 'Review registration'}
          </button>
        </div>
      </form>
    </section>
  );
}

export function Onboarding({
  school,
  token,
  back,
}: Props & { school: Handoff }) {
  const [data, set] = useState<Pick<SetupProgress, 'done' | 'year'>>();
  const [attempt, refresh] = useState(0);
  const [error, fail] = useState('');
  const [feedback, tell] = useState('');
  const [manual, fallback] = useState('');
  const url = loginLink(school.code);
  const welcome = [
    'Welcome to Marthington SMS for ' + school.name + '.',
    'Sign in at ' + url,
    'School code: ' + school.code,
    school.email
      ? 'Administrator email: ' + school.email
      : 'Use your administrator email.',
    'Use the temporary password shared separately. Set a new password, then open School setup. You can return to the checklist from your dashboard.',
  ].join('\n');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    let live = true;
    fail('');
    set(undefined);
    ownerRequest<Pick<SetupProgress, 'done' | 'year'>>(
      'onboarding',
      { code: school.code },
      token,
    )
      .then((result) => {
        if (live) set(result);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [attempt, token, school.code]);
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      fallback('');
      tell(label + ' copied.');
    } catch {
      fallback(text);
      tell('Select and copy the text below.');
    }
  }
  const completed = steps.filter(([id]) => data?.done[id]).length;
  const next = steps.find(([id]) => !data?.done[id]);
  const title = (id: string, name: string) =>
    id === 'account' ? 'Administrator activation' : name;
  return (
    <section className="owner-summary onboard">
      <button onClick={back}>← School overview</button>
      <h2>{school.name}</h2>
      <p>
        {school.email ? 'School registered · ' : ''}School code{' '}
        <b>{school.code}</b> · {school.email || 'Onboarding'}
      </p>
      <div className="on-card">
        <h3>Administrator sign-in</h3>
        <p>{url}</p>
        <div className="on-actions">
          <button onClick={() => copy(url, 'Sign-in link')}>
            Copy sign-in link
          </button>
          {(school.email || (data && !data.done.account)) && (
            <button
              className="sms-action"
              onClick={() => copy(welcome, 'Welcome message')}
            >
              Copy welcome message
            </button>
          )}
        </div>
        {(school.email || (data && !data.done.account)) && (
          <p>
            Send the welcome message privately. Share the temporary password
            separately. It is excluded from the message.
          </p>
        )}
        {feedback && <p role="status">{feedback}</p>}
        {manual && (
          <textarea
            readOnly
            aria-label="Text to copy"
            rows={6}
            onFocus={(e) => e.target.select()}
            value={manual}
          />
        )}
      </div>
      <div className="on-card">
        <div className="on-actions">
          <h3>School setup</h3>
          <button
            disabled={!data && !error}
            onClick={() => refresh((n) => n + 1)}
          >
            Refresh progress
          </button>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Loading progress…</p>
        ) : (
          <>
            <p>
              {completed} of {steps.length} complete ·{' '}
              {data.year || 'No active session'}
            </p>
            <progress
              aria-label="School setup progress"
              max={steps.length}
              value={completed}
            />
            <div className="on-next">
              {next ? (
                <>
                  <strong>Next · {title(next[0], next[1])}</strong>
                  <p>
                    {next[0] === 'account'
                      ? 'The administrator needs to sign in and replace the temporary password.'
                      : next[2]}
                  </p>
                </>
              ) : (
                <strong>All eight setup steps are complete.</strong>
              )}
            </div>
            <ol>
              {steps.map(([id, name]) => (
                <li key={id}>
                  {title(id, name)}
                  <span className={data.done[id] ? 'on-complete' : ''}>
                    {data.done[id]
                      ? 'Complete'
                      : next?.[0] === id
                        ? 'Next'
                        : 'Pending'}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  );
}
