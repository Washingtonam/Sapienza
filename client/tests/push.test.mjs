import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('push hides private data and opens only the authenticated inbox', async () => {
  const listeners = {};
  let shown, opened;
  const self = {
    location: { origin: 'https://school.example' },
    addEventListener: (name, fn) => (listeners[name] = fn),
    registration: {
      showNotification: (title, options) => {
        shown = { title, ...options };
      },
    },
    clients: {
      matchAll: async () => [],
      openWindow: async (url) => {
        opened = url;
      },
    },
  };
  runInNewContext(
    readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'),
    { self, URL },
  );
  let work;
  const waitUntil = (promise) => {
    work = promise;
  };
  listeners.push({
    data: { text: () => 'private student details' },
    waitUntil,
  });
  await work;
  assert.doesNotMatch(shown.body, /private student details/);
  assert.match(shown.body, /Alerts/);
  listeners.notificationclick({
    notification: { close() {}, data: { url: 'https://other.example' } },
    waitUntil,
  });
  await work;
  assert.equal(opened, 'https://school.example/notifications');
  listeners.push({ data: { text: () => '{"test":true}' }, waitUntil });
  assert.match(shown.body, /Test successful/);
});
