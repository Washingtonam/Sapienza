import { useState } from 'react';

export const styles = {
  Friendly:
    'Tell me what you’d like to do, or choose a question below. We’ll work through it together.',
  Direct:
    'Choose a task or ask a question. I’ll give you the short version first.',
  Coach:
    'Choose a task. I’ll walk you through it one step at a time, at your pace.',
};
export type Style = keyof typeof styles;

export function AssistantReply({
  answer,
  style,
}: {
  answer: string;
  style: Style;
}) {
  const [step, move] = useState(0);
  const [intro, ...steps] = answer.split(/\n(?=\d+\. )/);
  if (!steps.length) return <p>{answer}</p>;
  if (style === 'Direct')
    return (
      <>
        <p>{intro}</p>
        <details className="assistant-instructions">
          <summary>
            View {steps.length} {steps.length === 1 ? 'step' : 'steps'}
          </summary>
          <p>{steps.join('\n')}</p>
        </details>
      </>
    );
  if (style === 'Coach')
    return (
      <>
        <p>{intro}</p>
        <div className="assistant-step" aria-live="polite">
          <strong>
            Step {step + 1} of {steps.length}
          </strong>
          <p>{steps[step].replace(/^\d+\. /, '')}</p>
          {step > 0 && (
            <button type="button" data-coach="back" onClick={() => move(step - 1)}>
              Back
            </button>
          )}
          {step < steps.length - 1 && (
            <button type="button" data-coach="next" onClick={() => move(step + 1)}>
              Next step →
            </button>
          )}
          {step > 0 && step === steps.length - 1 && (
            <button type="button" onClick={() => move(0)}>
              Review from start
            </button>
          )}
        </div>
      </>
    );
  return (
    <>
      <p>{intro}</p>
      <p className="assistant-friendly">Here’s how you can get started.</p>
      <ol>
        {steps.map((line, index) => (
          <li key={index}>{line.replace(/^\d+\. /, '')}</li>
        ))}
      </ol>
    </>
  );
}
