import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './install.css';

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};
let offer: InstallEvent | null = null;
const standalone = window.matchMedia('(display-mode: standalone)');
let installed =
  standalone.matches ||
  Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
const notify = () => window.dispatchEvent(new Event('sms-install-change'));
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  offer = null;
  notify();
});
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .catch(() => console.warn('Offline screen unavailable'));
}

function device(): keyof typeof steps {
  if (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
    return 'iOS';
  if (/Android/.test(navigator.userAgent)) return 'Android';
  return 'Computer';
}
const steps = {
  iOS: [
    'Open Marthington SMS in Safari on your iPhone or iPad.',
    'Tap Share, then Add to Home Screen. If it is missing, scroll to Edit Actions to add it.',
    'Enable Open as Web App if shown, then tap Add.',
  ],
  Android: [
    'Open this page in Chrome on your Android phone or tablet.',
    'Tap the three-dot menu and choose Add to Home screen.',
    'Select Install if offered and confirm. A shortcut may be available instead.',
  ],
  Computer: [
    'Open this page in Chrome or Edge.',
    'Choose the install icon in the address bar or find Install in the browser menu.',
    'Confirm installation. On recent macOS versions, Safari also offers File → Add to Dock.',
  ],
};
export function InstallApp() {
  const modal = useRef<HTMLDialogElement>(null);
  const [platform, select] = useState(device);
  const [status, setStatus] = useState('');
  const [available, update] = useState(Boolean(offer));
  const [hidden, hide] = useState(installed);
  useEffect(() => {
    function sync() {
      hide(installed);
      update(Boolean(offer));
    }
    sync();
    window.addEventListener('sms-install-change', sync);
    return () => window.removeEventListener('sms-install-change', sync);
  }, []);
  async function install() {
    const event = offer;
    if (!event) return;
    offer = null;
    notify();
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setStatus(
        choice.outcome === 'accepted'
          ? 'Installation requested. Look for Marthington in your apps.'
          : 'Installation cancelled. You can still use the website.',
      );
    } catch {
      setStatus('Use the browser steps below to install.');
    }
  }
  if (hidden) return null;
  return (
    <>
      <button
        className="sms-install"
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setStatus('');
          select(device());
          modal.current?.showModal();
        }}
      >
        <svg
          aria-hidden="true"
          width="19"
          height="19"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
        >
          <path d="M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6" />
        </svg>
        Install app
      </button>
      {createPortal(
        <dialog
          ref={modal}
          className="sms-install-sheet"
          aria-label="Install Marthington SMS"
        >
          <form method="dialog">
            <button aria-label="Close installation guide">×</button>
          </form>
          <img alt="" src="/app-192.png" width="58" height="58" />
          <h2>Install Marthington SMS</h2>
          <p>
            Open your portal from your home screen or desktop. Use your usual
            school login. Internet access is required.
          </p>
          {available && (
            <button className="sms-install-now" onClick={install}>
              Install on this device
            </button>
          )}
          {status && <p role="status">{status}</p>}
          <div>
            {(Object.keys(steps) as Array<keyof typeof steps>).map((key) => (
              <button
                key={key}
                aria-pressed={key === platform}
                onClick={() => select(key)}
              >
                {key === 'iOS' ? 'iPhone / iPad' : key}
              </button>
            ))}
          </div>
          <ol>
            {steps[platform].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ol>
          <small>
            Use a regular browser window. If installation isn’t available,
            bookmark this site for quick access.
          </small>
        </dialog>,
        document.body,
      )}
    </>
  );
}
