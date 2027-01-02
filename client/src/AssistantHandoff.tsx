import { useState } from 'react';
import { buildWhatsAppUrl, platformWhatsApp } from './contact-links';

const questions = [
  'What were you trying to do?',
  'Which school and page is this about? You can include your role.',
  'What happened instead? Include any error and what you already tried.',
];
export function AssistantHandoff({
  initial,
  close,
}: {
  initial: string;
  close: () => void;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState([initial, '', '']);
  const [draft, edit] = useState('');
  const review = step === questions.length;
  function next() {
    if (step === questions.length - 1)
      edit(
        [
          'Hello Marthington SMS Super Admin, I need your help.',
          answers[1].trim() && 'School or workspace — ' + answers[1].trim(),
          answers[0].trim(),
          answers[2].trim() && 'What happened — ' + answers[2].trim(),
          'Could you please advise me on the next step?',
        ]
          .filter(Boolean)
          .join('\n\n'),
      );
    setStep(step + 1);
  }
  return (
    <form
      className="assistant-handoff"
      onSubmit={(e) => {
        e.preventDefault();
        if (!review) next();
      }}
    >
      <div>
        <strong>WhatsApp · Super Admin</strong>
        <button type="button" onClick={close}>
          Back to chat
        </button>
      </div>
      <small>
        Remove passwords, student names, IDs and private details. Only the draft
        goes to WhatsApp when you open it. You choose whether to send.
      </small>
      {review ? (
        <>
          <label>
            Review your message to {platformWhatsApp}
            <textarea
              rows={7}
              value={draft}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {draft.trim() && (
            <a
              target="_blank"
              rel="noreferrer"
              href={buildWhatsAppUrl(platformWhatsApp, draft.trim())!}
            >
              Open WhatsApp draft ↗
            </a>
          )}
        </>
      ) : (
        <>
          <label key={step}>
            <small>
              Question {step + 1} of {questions.length}
            </small>
            {questions[step]}
            <textarea
              required={!step}
              rows={4}
              maxLength={step ? 350 : 1000}
              value={answers[step]}
              onChange={(e) =>
                setAnswers(
                  answers.map((a, i) => (i === step ? e.target.value : a)),
                )
              }
            />
          </label>
          <div>
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)}>
                Back
              </button>
            )}
            <button type="submit" disabled={!step && !answers[0].trim()}>
              {step === 2
                ? 'Review draft'
                : step && !answers[step].trim()
                  ? 'Skip'
                  : 'Continue'}
            </button>
          </div>
        </>
      )}
    </form>
  );
}
