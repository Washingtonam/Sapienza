import { useEffect, useState } from 'react';
import { request } from './api';
const path = '/operations/inbox/push';
const saved = 'sms.push.endpoint';
function post(action: string, body: unknown) {
  return request<{ enabled?: boolean }>(path + '/' + action, {
    method: 'POST',
    body: JSON.stringify(body),
    keepalive: true,
  });
}
export function disconnectPush() {
  const endpoint = localStorage.getItem(saved);
  localStorage.removeItem(saved);
  if (endpoint) void post('disable', { endpoint }).catch(() => {});
  if ('serviceWorker' in navigator)
    void navigator.serviceWorker
      .getRegistration()
      .then(async (reg) => {
        if (!reg?.pushManager) return;
        const sub = await reg.pushManager.getSubscription();
        if (sub && (!endpoint || sub.endpoint === endpoint))
          await sub.unsubscribe();
        for (const n of await reg.getNotifications()) n.close();
      })
      .catch(() => {});
}
const supported =
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;
export function DeviceAlerts() {
  const [enabled, set] = useState(false);
  const [busy, wait] = useState(true);
  const [message, say] = useState('');
  useEffect(() => {
    if (!supported) return;
    let current = true;
    navigator.serviceWorker
      .getRegistration()
      .then(async (reg) => {
        const sub = await reg?.pushManager?.getSubscription();
        if (sub && current) {
          const result = await post('status', sub);
          if (current && result.enabled) {
            set(true);
            localStorage.setItem(saved, sub.endpoint);
          }
        }
      })
      .catch(() => {
        if (current) say('Could not check device settings. Try again.');
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, []);
  async function change(action: 'enable' | 'disable' | 'test') {
    wait(true);
    say('');
    const token = localStorage.getItem('sapienza.token');
    try {
      if (
        action === 'enable' &&
        (await Notification.requestPermission()) !== 'granted'
      ) {
        say(
          'Allow notifications in your browser or device settings, then try again.',
        );
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg?.active || !reg.pushManager)
        throw Error('Reopen the app to finish installing notifications.');
      let sub = await reg.pushManager.getSubscription();
      if (action === 'disable') {
        if (sub) {
          await post('disable', sub);
          await sub.unsubscribe();
        }
        localStorage.removeItem(saved);
        set(false);
        say('Notifications turned off on this device.');
        return;
      }
      if (action === 'test') {
        if (!sub) {
          set(false);
          throw Error('Turn notifications on again.');
        }
        await post('test', sub);
        say('Test sent. Check your device notifications.');
        return;
      }
      const { key } = await request<{ key: string }>(path);
      if (!key) throw Error('Notifications are temporarily unavailable.');
      if (sub) await sub.unsubscribe();
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      try {
        if (token !== localStorage.getItem('sapienza.token'))
          throw Error('Account changed.');
        await post('enable', sub);
        if (token !== localStorage.getItem('sapienza.token'))
          throw Error('Account changed.');
      } catch (e) {
        await sub.unsubscribe();
        throw e;
      }
      localStorage.setItem(saved, sub.endpoint);
      set(true);
      say('Notifications enabled. Send a test to check delivery.');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Unable to update notifications.');
    } finally {
      wait(false);
    }
  }
  return (
    <section
      aria-label="Device notifications"
      style={{
        background: '#edf6f2',
        padding: 16,
        borderRadius: 14,
        marginBlock: 14,
        color: '#183c33',
      }}
    >
      <strong>Device notifications {enabled ? '· On' : ''}</strong>
      <p>
        {supported
          ? 'Get new inbox alerts even when the app is closed. Only enable this on your own device. Signing out turns alerts off.'
          : 'Use a browser with push support. On iPhone or iPad, add this site to your Home Screen in Safari and open it there (iOS 16.4 or later).'}
      </p>
      {supported && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={busy}
            style={{
              background: '#105846',
              color: 'white',
              padding: '10px 16px',
              borderRadius: 10,
              minHeight: 44,
            }}
            onClick={() => change(enabled ? 'disable' : 'enable')}
          >
            {enabled ? 'Turn off notifications' : 'Enable notifications'}
          </button>
          {enabled && (
            <button
              type="button"
              disabled={busy}
              onClick={() => change('test')}
            >
              Send test
            </button>
          )}
        </div>
      )}
      <div role="status">{message}</div>
    </section>
  );
}
