import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import { buildBracket, resolveBracket, withThirdPlace } from '@iamin/engine';
import type { BracketView, PublicView, Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { I18nProvider } from '../lib/i18n';

/** Match pour la 3e place (D43) : question à la création et avant le tirage, tour dédié, podium. */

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

const POST = 'POST /groups/g1/tournaments';
const PATCH = 'PATCH /groups/g1/tournaments/t1';

describe('à la création', () => {
  async function form(places: string) {
    signedIn();
    handlers[POST] = () => ({ status: 201, body: tournament() });
    const user = renderAt('/nouveau');
    await user.type(await screen.findByLabelText('Nom du tournoi'), 'Golf');
    fireEvent.change(screen.getByLabelText('Date et heure du tournoi'), {
      target: { value: '2026-12-05T20:30' },
    });
    fireEvent.change(screen.getByLabelText('Nombre de places'), { target: { value: places } });
    return user;
  }
  const question = () => screen.queryByRole('group', { name: 'Match pour la 3e place' });

  it('propose « Match pour la 3e place » à partir de 4 places, non par défaut', async () => {
    const user = await form('8');
    expect(question()).toBeTruthy();
    expect(button('Non').getAttribute('aria-pressed')).toBe('true');
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ thirdPlace: false }));
  });

  it('envoie le choix « oui »', async () => {
    const user = await form('8');
    await user.click(button('Oui'));
    expect(button('Oui').getAttribute('aria-pressed')).toBe('true');
    await user.click(button('Créer le tournoi'));
    await waitFor(() =>
      expect(sent(POST)).toMatchObject({ format: 'ELIMINATION', capacity: 8, thirdPlace: true }),
    );
  });

  it('masque la question sous 4 places (pas de demi-finales) et n’envoie jamais « oui »', async () => {
    const user = await form('8');
    await user.click(button('Oui'));
    fireEvent.change(screen.getByLabelText('Nombre de places'), { target: { value: '2' } });
    expect(question()).toBeNull();
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ capacity: 2, thirdPlace: false }));
  });

  it('ne la pose pas en ligue ni en élimination personnalisée', async () => {
    const user = await form('8');
    await user.click(button('Personnalisée'));
    expect(question()).toBeNull();
    await user.click(button('Ligue'));
    expect(question()).toBeNull();
  });
});

describe('avant le tirage (écran des inscrits)', () => {
  it('se règle comme les places, et s’éteint si les places passent sous 4', async () => {
    let current = tournament({ capacity: 8, thirdPlace: false });
    signedIn(() => current);
    handlers[PATCH] = (body) => {
      current = { ...current, ...(body as Partial<Tournament>) };
      return { body: current };
    };
    const user = renderAt('/tournois/t1/inscrits');
    await screen.findByRole('group', { name: 'Match pour la 3e place' });
    await user.click(button('Oui'));
    await waitFor(() => expect(sent(PATCH)).toEqual({ thirdPlace: true }));
    await waitFor(() => expect(button('Oui').getAttribute('aria-pressed')).toBe('true'));

    calls = [];
    fireEvent.change(screen.getByLabelText('Nombre de places'), { target: { value: '2' } });
    await user.click(button('Modifier les places'));
    await waitFor(() => expect(sent(PATCH)).toEqual({ capacity: 2, thirdPlace: false }));
  });

  it('disparaît une fois le tirage fait', async () => {
    signedIn(() =>
      tournament({ status: 'STARTED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ status: 404, body: {} });
    renderAt('/tournois/t1/inscrits');
    await screen.findByRole('heading', { name: /Inscrits/ });
    expect(screen.queryByRole('group', { name: 'Match pour la 3e place' })).toBeNull();
  });
});

/** Un tableau de 4 avec match pour la 3e place, joué jusqu'où on le demande. */
function thirdView(play: 'semis' | 'final' | 'all'): BracketView {
  const bracket = withThirdPlace(buildBracket(['r1', 'r2', 'r3', 'r4'], 's'), true);
  const results: Record<string, { a: number; b: number }> = {
    R1M1: { a: 1, b: 0 },
    R1M2: { a: 1, b: 0 },
  };
  if (play !== 'semis') results.R2M1 = { a: 1, b: 0 };
  if (play === 'all') results.THIRD = { a: 0, b: 1 };
  const resolved = resolveBracket(bracket, results);
  return {
    awards: [],
    rewards: [],
    format: 'ELIMINATION',
    status: play === 'all' ? 'FINISHED' : 'STARTED',
    seed: 'seed',
    drawnAt: '2026-12-05T20:00:00Z',
    initialPlayers: ['r1', 'r2', 'r3', 'r4'],
    forfeitScore: 1,
    allowDraws: false,
    thirdPlace: true,
    players: ['r1', 'r2', 'r3', 'r4'].map((id, i) => ({
      id,
      platoName: ['Naruto', 'Sasuke', 'Sakura', 'Kakashi'][i] ?? id,
      status: 'ACCEPTED' as const,
    })),
    versions: {},
    forfeits: {},
    fictitious: [],
    replaceable: [],
    walkovers: [],
    bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
    champion: resolved.champion,
    podium: resolved.podium,
  };
}

describe('tour et podium', () => {
  it('ajoute le tour « Match pour la 3e place » à la liste des tours de l’admin', async () => {
    signedIn(() =>
      tournament({ status: 'STARTED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: thirdView('semis') });
    renderAt('/tournois/t1/jeu');
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Demi-finales · 2/2',
      'Finale · 0/1',
      'Match pour la 3e place · 0/1',
    ]);
  });

  it('annonce le podium à la fin : 🥇 1er, 🥈 2e, 🥉 3e', async () => {
    signedIn(() =>
      tournament({ status: 'FINISHED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: thirdView('all') });
    renderAt('/tournois/t1/jeu');
    await screen.findByText('Tournoi terminé');
    const podium = screen.getByRole('list', { name: 'Podium' });
    const lines = Array.from(podium.querySelectorAll('li')).map((li) => li.textContent);
    // Les noms viennent du tirage (graine fixe) : on les lit dans la vue, pas en dur.
    const view = thirdView('all');
    const name = (id: string | null) => view.players.find((p) => p.id === id)?.platoName;
    expect(lines).toEqual([
      `🥇 1er : ${name(view.podium.first)}`,
      `🥈 2e : ${name(view.podium.second)}`,
      `🥉 3e : ${name(view.podium.third)}`,
    ]);
    expect(new Set(lines).size).toBe(3);
  });

  it('n’affiche pas de 3e tant que le match pour la 3e place n’est pas joué', async () => {
    signedIn(() =>
      tournament({ status: 'STARTED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: thirdView('final') });
    renderAt('/tournois/t1/jeu');
    await screen.findAllByRole('tab');
    // Le tournoi n'est pas terminé : la carte de fin n'est pas là.
    expect(screen.queryByText('Tournoi terminé')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Podium' })).toBeNull();
  });

  it('la page publique montre le podium', async () => {
    const view = {
      ...thirdView('all'),
      name: 'Golf',
      language: 'fr',
      registrationOpen: false,
      revision: 3,
      drawn: true,
      startsAt: null,
    } as unknown as PublicView;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200 }))),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/t/abcd1234']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const podium = await screen.findByRole('list', { name: 'Podium' });
    expect(podium.textContent).toMatch(/🥉 3e : (Naruto|Sasuke|Sakura|Kakashi)/);
    expect(screen.getByRole('tab', { name: /Match pour la 3e place/ })).toBeTruthy();
  });
});
