import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/** Joue une navigation dans le vrai service worker, avec un faux navigateur. */
async function navigate(path: string, headers: Record<string, string> = {}) {
  const listeners: Record<string, (event: unknown) => void> = {};
  const self = {
    location: { origin: 'https://iamin.fr' },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener;
    },
  };
  const put = vi.fn();
  const caches = { open: () => Promise.resolve({ put }) };
  const fetch = () => Promise.resolve(new Response('ok', { headers }));
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const run = new Function('self', 'caches', 'fetch', readFileSync('public/sw.js', 'utf8')) as (
    ...globals: unknown[]
  ) => void;
  run(self, caches, fetch);
  const respondWith = vi.fn();
  listeners.fetch!({
    request: { method: 'GET', mode: 'navigate', url: `https://iamin.fr${path}` },
    respondWith,
  });
  await respondWith.mock.calls[0]?.[0];
  await new Promise((done) => setTimeout(done));
  return { handled: respondWith.mock.calls.length > 0, put };
}

describe('service worker', () => {
  it('garde la page de l’application pour l’ouvrir hors ligne', async () => {
    const { put } = await navigate('/t/abc');
    expect(put).toHaveBeenCalledWith('/index.html', expect.anything());
  });

  // Un visiteur reçoit la présentation à « / » : elle ne doit pas remplacer l'application.
  it('ne garde pas la page de présentation', async () => {
    const { put } = await navigate('/', { 'x-iamin-vitrine': '1' });
    expect(put).not.toHaveBeenCalled();
  });

  it('laisse la démo au réseau', async () => {
    expect((await navigate('/demo')).handled).toBe(false);
    expect((await navigate('/demo/t/abc')).handled).toBe(false);
  });
});
