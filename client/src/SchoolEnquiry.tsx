import { useRef, useState } from 'react';
import { buildWhatsAppUrl, platformWhatsApp } from './contact-links';
import { enquiryMessage, type SchoolEnquiry } from './school-enquiry';

function initial(): SchoolEnquiry {
  return {
    school: '',
    location: '',
    levels: [],
    size: '',
    goal: 'School onboarding',
    needs: [],
    name: '',
    role: '',
    timing: 'Still deciding',
    note: '',
  };
}
export function SchoolInterview({
  close,
  suggestedSchool,
}: {
  close: () => void;
  suggestedSchool: string;
}) {
  const [data, set] = useState(initial);
  const [customSchool, customise] = useState(false);
  const school = customSchool ? data.school : suggestedSchool;
  const [step, move] = useState(0);
  const [message, edit] = useState('');
  const [notice, say] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  function change(key: keyof SchoolEnquiry, value: string | string[]) {
    set((old) => ({ ...old, [key]: value }));
    say('');
  }
  function choices(key: 'needs' | 'levels', items: string[]) {
    return (
      <div className="mt-options">
        {items.map((item) => {
          const selected = data[key].includes(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                change(
                  key,
                  selected
                    ? data[key].filter((i) => i !== item)
                    : [...data[key], item],
                )
              }
            >
              {selected ? '✓ ' : ''}
              {item}
            </button>
          );
        })}
      </div>
    );
  }
  function go(n: number) {
    say('');
    move(n);
    requestAnimationFrame(() => heading.current?.focus());
  }
  const url = message.trim()
    ? buildWhatsAppUrl(platformWhatsApp, message)
    : null;
  return (
    <form
      className="mt-interview"
      onSubmit={(event) => {
        event.preventDefault();
        if (step === 0 && !customSchool && school)
          set((old) => ({ ...old, school }));
        if (step === 0 && school.trim()) customise(true);
        if (step === 0 && !data.levels.length) {
          say('Choose at least one school section.');
          return;
        }
        if (step === 2) edit(enquiryMessage({ ...data, school }));
        if (step < 3) go(step + 1);
      }}
    >
      <div className="mt-dialog-top">
        <small>Marthington SMS · {step + 1} of 4</small>
        <button type="button" aria-label="Close enquiry" onClick={close}>
          ×
        </button>
      </div>
      <progress max="4" value={step + 1} aria-label="Enquiry progress" />
      <h2 id="mt-enquiry-title" tabIndex={-1} ref={heading}>
        {
          [
            'Tell us about your school',
            'What would you like to do?',
            'Who should we speak to?',
            'Review your WhatsApp message',
          ][step]
        }
      </h2>
      <div key={step} className="mt-step">
        {step === 0 && (
          <>
            <label>
              School name
              <input
                required
                pattern=".*\S.*"
                maxLength={90}
                autoComplete="organization"
                value={school}
                onChange={(e) => {
                  customise(true);
                  change('school', e.target.value);
                }}
              />
            </label>
            <label>
              Town and state
              <input
                required
                pattern=".*\S.*"
                maxLength={80}
                placeholder="e.g. Ikeja, Lagos"
                value={data.location}
                onChange={(e) => change('location', e.target.value)}
              />
            </label>
            <fieldset>
              <legend>School sections · select all that apply</legend>
              {choices('levels', [
                'Daycare',
                'Pre-nursery',
                'Nursery',
                'Primary',
                'Junior secondary',
                'Senior secondary',
                'Other',
              ])}
            </fieldset>
            <label>
              Approximate number of students
              <select
                value={data.size}
                required
                onChange={(e) => change('size', e.target.value)}
              >
                <option value="">Choose a range</option>
                {[
                  'Under 100',
                  '100–299',
                  '300–599',
                  '600–999',
                  '1,000–4,999',
                  '5,000+',
                  'Unsure',
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {step === 1 && (
          <>
            <fieldset>
              <legend>Choose your request</legend>
              <div className="mt-options">
                {['School onboarding', 'Book a demo'].map((s) => (
                  <button
                    type="button"
                    key={s}
                    aria-pressed={data.goal === s}
                    onClick={() => change('goal', s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>Which areas matter most? (optional)</legend>
              {choices('needs', [
                'Enrolment',
                'Attendance',
                'Timetables',
                'Fees',
                'Assignments & CBT',
                'Report cards',
                'Parent access',
                'Staff management',
              ])}
            </fieldset>
            <label>
              When would you like to start?
              <select
                value={data.timing}
                onChange={(e) => change('timing', e.target.value)}
              >
                {[
                  'Still deciding',
                  'As soon as possible',
                  'This term',
                  'Next term',
                  'Next session',
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </>
        )}
        {step === 2 && (
          <>
            <label>
              Your name
              <input
                required
                pattern=".*\S.*"
                maxLength={65}
                autoComplete="name"
                value={data.name}
                onChange={(e) => change('name', e.target.value)}
              />
            </label>
            <label>
              Your role
              <input
                required
                pattern=".*\S.*"
                maxLength={60}
                autoComplete="organization-title"
                placeholder="e.g. School owner"
                value={data.role}
                onChange={(e) => change('role', e.target.value)}
              />
            </label>
            <label>
              Any questions? (optional)
              <textarea
                rows={3}
                maxLength={240}
                value={data.note}
                onChange={(e) => change('note', e.target.value)}
              />
            </label>
            <p>
              We’ll reply on WhatsApp. Leave out passwords and individual
              student information.
            </p>
          </>
        )}
        {step === 3 && (
          <>
            <label>
              To Marthington · {platformWhatsApp}
              <textarea
                rows={10}
                maxLength={1400}
                value={message}
                onChange={(e) => {
                  edit(e.target.value);
                  say('');
                }}
              />
            </label>
            <p>
              Opening WhatsApp shares this draft with WhatsApp. Press Send there
              to deliver it. Your account is created separately after
              registration.
            </p>
            <button
              type="button"
              disabled={!url}
              className="mt-copy"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message);
                  say('Message copied.');
                } catch {
                  say('Select and copy the message above.');
                }
              }}
            >
              Copy message
            </button>
          </>
        )}
      </div>
      {notice && <div role="status">{notice}</div>}
      <div className="mt-controls">
        {step > 0 ? (
          <button type="button" onClick={() => go(step - 1)}>
            ← Back
          </button>
        ) : (
          <span>Review before sending</span>
        )}
        {step === 3 ? (
          url && (
            <a
              className="mt-btn"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open WhatsApp →
            </a>
          )
        ) : (
          <button className="mt-btn" type="submit">
            {step === 2 ? 'Review message' : 'Continue'} →
          </button>
        )}
      </div>
    </form>
  );
}
