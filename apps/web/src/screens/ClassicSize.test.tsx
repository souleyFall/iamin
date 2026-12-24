import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import type { Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { I18nProvider } from '../lib/i18n';

/** Élimination classique : un nombre qui ne tombe pas juste est signalé, avec les issues possibles. */

type Handler = (body: unknown) => { status?: number; body?: unknown };
let handlers: Record<string, Handler>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  handlers = {};
  localStorage.clear();
  localStorage.setItem('iamin-lang', 'fr');
  setCsrfToken(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ key, body });
      const out = handlers[key]?.(body) ?? { status: 404, body: { message: `non géré : ${key}` } };
      return Promise.resolve(
        new Response(out.body === undefined ? null : JSON.stringify(out.body), {
          status: out.status ?? 200,
        }),
      );
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const tournament = (over: Partial<Tournament> = {}, present = 7): Tournament => ({
  id: 't1',
  name: 'Golf',
  format: 'ELIMINATION',
  capacity: 8,
  status: 'CHECK_IN',
  publicSlug: 's'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  language: 'fr',
  startsAt: null,
  winner: null,
  createdAt: '2026-12-02T10:00:00Z',
  drawnAt: null,
  drawSeed: null,
  holder: { id: 'u1', username: 'alice' },
  handoverTo: null,
  registrations: Array.from({ length: present }, (_, i) => ({
    id: `r${i}`,
    platoName: `joueur_${i}`,
    status: 'ACCEPTED' as const,
    presence: 'PRESENT' as const,
    createdAt: '',
  })),
  ...over,
});

function signedIn(t: () => Tournament = () => tournament()) {
  const group = { id: 'g1', name: 'Les Stratèges', myRole: 'ADMIN', memberCount: 2 };
  handlers['GET /auth/me'] = () => ({
    body: {
      user: { id: 'u1', username: 'alice', platoUsername: 'a', role: 'MEMBER', mfaEnabled: false },
      csrfToken: 'c',
    },
  });
  handlers['GET /groups'] = () => ({ body: [group] });
  handlers['GET /groups/g1'] = () => ({ body: { ...group, members: [] } });
  handlers['GET /groups/g1/tournaments'] = () => ({ body: [] });
  handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: t() });
  handlers['PATCH /groups/g1/tournaments/t1'] = () => ({ body: t() });
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[path]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const sent = (key: string) => calls.find((c) => c.key === key)?.body;
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

describe('à la création', () => {
  async function form(places: string) {
    signedIn();
    handlers['POST /groups/g1/tournaments'] = () => ({ status: 201, body: tournament() });
    const user = renderAt('/nouveau');
    await user.type(await screen.findByLabelText('Nom du tournoi'), 'Golf');
    fireEvent.change(screen.getByLabelText('Date et heure du tournoi'), {
      target: { value: '2026-12-05T20:30' },
    });
    fireEvent.change(screen.getByLabelText('Nombre de places'), { target: { value: places } });
    return user;
  }
  const POST = 'POST /groups/g1/tournaments';

  it('signale 9 places, bloque la création et propose 8, 16 ou personnalisée', async () => {
    await form('9');
    expect(screen.getByRole('alert').textContent).toContain(
      'En classique, le nombre de joueurs doit être 2, 4, 8, 16… : 9 ne se divise pas par deux jusqu’à la finale.',
    );
    expect(button('Créer le tournoi').disabled).toBe(true);
    expect(button('Mettre 8 places')).toBeTruthy();
    expect(button('Mettre 16 places')).toBeTruthy();
    expect(button('Passer en personnalisée')).toBeTruthy();
  });

  it('corrige le nombre en un geste', async () => {
    const user = await form('9');
    await user.click(button('Mettre 8 places'));
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ format: 'ELIMINATION', capacity: 8 }));
  });

  it('ou garde 9 places en passant en personnalisée', async () => {
    const user = await form('9');
    await user.click(button('Passer en personnalisée'));
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ format: 'CUSTOM', capacity: 9 }));
  });

  it('ne dit rien pour 16 places, ni en ligue', async () => {
    const user = await form('16');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Ligue'));
    fireEvent.change(screen.getByLabelText('Nombre de places'), { target: { value: '9' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button('Créer le tournoi').disabled).toBe(false);
  });
});

describe('au tirage', () => {
  const DRAW = 'POST /groups/g1/tournaments/t1/draw';

  it('bloque le tirage à 7 présents et propose d’ajouter un fictif', async () => {
    signedIn();
    handlers[DRAW] = () => ({ status: 201, body: {} });
    const user = renderAt('/tournois/t1/tirage');
    expect((await screen.findByRole('alert')).textContent).toContain('7 ne se divise pas');
    expect(button('Faire le tirage').disabled).toBe(true);
    await user.click(button('Ajouter 1 joueur fictif'));
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(button('Faire le tirage'));
    await waitFor(() => expect(sent(DRAW)).toEqual({ fictitious: 1 }));
  });

  it('propose la personnalisée', async () => {
    signedIn();
    const user = renderAt('/tournois/t1/tirage');
    await screen.findByRole('alert');
    await user.click(button('Passer en personnalisée'));
    await waitFor(() =>
      expect(sent('PATCH /groups/g1/tournaments/t1')).toEqual({ format: 'CUSTOM' }),
    );
  });

  it('sans place libre pour des fictifs, dit combien marquer absents', async () => {
    signedIn(() => tournament({ capacity: 9 }, 9));
    renderAt('/tournois/t1/tirage');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Pour jouer à 8, marque 1 joueur absent au pointage.');
    expect(screen.queryByRole('button', { name: /^Ajouter \d+ joueur/ })).toBeNull();
    expect(button('Faire le tirage').disabled).toBe(true);
  });

  it('ne propose aucun bouton à un admin sans la main', async () => {
    signedIn(() => tournament({ holder: { id: 'u2', username: 'adam' } }));
    renderAt('/tournois/t1/tirage');
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Passer en personnalisée' })).toBeNull();
  });

  it('laisse tirer à 8 présents', async () => {
    signedIn(() => tournament({}, 8));
    renderAt('/tournois/t1/tirage');
    await screen.findByRole('button', { name: 'Faire le tirage' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button('Faire le tirage').disabled).toBe(false);
  });
});
