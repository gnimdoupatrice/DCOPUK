import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

function notificationOptions() {
  const handlers = new Map<string, (event: unknown) => void>();
  let options: Record<string, unknown> | undefined;
  runInNewContext(readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8'), {
    self: {
      addEventListener: (name: string, handler: (event: unknown) => void) => handlers.set(name, handler),
      registration: {
        showNotification: (_title: string, value: Record<string, unknown>) => {
          options = value;
          return Promise.resolve();
        },
      },
    },
  });
  const push = handlers.get('push');
  if (!push) throw new Error('Gestionnaire Push absent');
  push({ data: { json: () => ({ title: 'Alerte DCOP', body: 'Convention à consulter' }) }, waitUntil: () => {} });
  if (!options) throw new Error('Notification non affichée');
  return options;
}

describe('notification système DCOP', () => {
  it('ne demande pas une notification silencieuse', () => {
    expect(notificationOptions()['silent']).toBe(false);
  });
  it('demande deux vibrations courtes séparées par une pause', () => {
    expect(notificationOptions()['vibrate']).toEqual([200, 100, 200]);
  });
});