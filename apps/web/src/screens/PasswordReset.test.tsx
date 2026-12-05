import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import { AuthProvider } from '../auth/session';
import { reportError } from '../lib/report-error';

/** Mot de passe oublié : demande publique, ticket du propriétaire, page du lien à usage unique. */

type Handler = () => { status?: number; body?: unknown };
let handlers: Record<string, Handler>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  handlers = {};
  setCsrfToken(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${new URL(url, window.location.href).pathname}`;
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ key, body });
      const out = handlers[key]?.() ?? { status: 404, body: { message: `non géré : ${key}` } };
      return Promise.resolve(
        new Response(out.body === undefined ? null : JSON.stringify(out.body), {
          status: out.status ?? 200,
        }),
      );
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

function renderApp(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const anonymous = () => ({ status: 401 });
const owner = (elevated: boolean) => () => ({
  body: {
    user: {
      id: 'u1',
      username: 'owner',
      platoUsername: 'owner',
      role: 'PLATFORM_OWNER',
      mfaEnabled: true,
    },
    csrfToken: 'csrf-1',
    elevatedUntil: elevated ? new Date(Date.now() + 600_000).toISOString() : null,
  },
});
const TOKEN = 'jeton-factice-de-reinitialisation';

describe('demande', () => {
  it('se lance depuis la connexion et répond sans dire si le compte existe', async () => {
    handlers['GET /auth/me'] = anonymous;
    handlers['POST /auth/reset-requests'] = () => ({ status: 202, body: { status: 'received' } });
    const u = renderApp('/connexion');
    await u.click(await screen.findByRole('link', { name: 'Mot de passe oublié ?' }));
    await u.type(screen.getByLabelText('Identifiant'), ' marie ');
    await u.click(screen.getByRole('button', { name: 'Envoyer la demande' }));
    expect((await screen.findByRole('status')).textContent).toContain('Si ce compte existe');
    expect(calls.find((c) => c.key === 'POST /auth/reset-requests')?.body).toEqual({
      username: 'marie',
    });
  });
});

describe('page du lien', () => {
  it('refuse deux saisies différentes puis envoie le nouveau mot de passe', async () => {
    handlers['GET /auth/me'] = anonymous;
    handlers['POST /auth/reset'] = () => ({ status: 204 });
    const u = renderApp(`/reinitialisation/${TOKEN}`);
    const first = await screen.findByLabelText('Nouveau mot de passe');
    const second = screen.getByLabelText('Confirmer le mot de passe');
    await u.type(first, 'phrase-factice-1');
    await u.type(second, 'phrase-factice-2');
    await u.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect((await screen.findByRole('alert')).textContent).toContain('ne correspondent pas');
    expect(calls.some((c) => c.key === 'POST /auth/reset')).toBe(false);

    await u.clear(second);
    await u.type(second, 'phrase-factice-1');
    await u.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect((await screen.findByRole('status')).textContent).toContain('Mot de passe changé');
    expect(calls.find((c) => c.key === 'POST /auth/reset')?.body).toEqual({
      token: TOKEN,
      newPassword: 'phrase-factice-1',
    });
  });

  it('montre le refus du serveur pour un lien expiré', async () => {
    handlers['GET /auth/me'] = anonymous;
    handlers['POST /auth/reset'] = () => ({
      status: 400,
      body: { message: 'Lien de réinitialisation invalide ou expiré' },
    });
    const u = renderApp(`/reinitialisation/${TOKEN}`);
    await u.type(await screen.findByLabelText('Nouveau mot de passe'), 'phrase-factice-1');
    await u.type(screen.getByLabelText('Confirmer le mot de passe'), 'phrase-factice-1');
    await u.click(screen.getByRole('button', { name: 'Changer le mot de passe' }));
    expect((await screen.findByRole('alert')).textContent).toContain('invalide ou expiré');
  });

  it('ne met pas le jeton dans le rapport d’erreur', async () => {
    handlers['POST /public/client-errors'] = () => ({ status: 204 });
    window.history.pushState({}, '', `/reinitialisation/${TOKEN}`);
    reportError('error', new Error('essai'));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(JSON.stringify(calls[0]?.body)).not.toContain(TOKEN);
    window.history.pushState({}, '', '/');
  });
});

describe('tickets du propriétaire', () => {
  const ticket = {
    id: 't1',
    status: 'OPEN',
    createdAt: '2026-12-01T10:00:00.000Z',
    issuedAt: null,
    expiresAt: null,
    user: { username: 'marie', platoUsername: 'marie_plato' },
  };

  it('émet un lien à transmettre et le montre', async () => {
    handlers['GET /auth/me'] = owner(true);
    handlers['GET /reset-tickets'] = () => ({ body: [ticket] });
    handlers['POST /reset-tickets/t1/issue'] = () => ({
      status: 201,
      body: {
        token: TOKEN,
        url: `https://exemple.test/reinitialisation/${TOKEN}`,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
    });
    const u = renderApp('/tickets');
    expect(await screen.findByText(/marie_plato/)).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Émettre un lien' }));
    const link = await screen.findByLabelText('Lien à transmettre');
    expect((link as HTMLInputElement).value).toBe(`https://exemple.test/reinitialisation/${TOKEN}`);
  });

  it('exige la ressaisie du code avant d’agir', async () => {
    handlers['GET /auth/me'] = owner(false);
    handlers['GET /reset-tickets'] = () => ({ body: [ticket] });
    renderApp('/tickets');
    const issue = await screen.findByRole('button', { name: 'Émettre un lien' });
    expect((issue as HTMLButtonElement).disabled).toBe(true);
  });
});
