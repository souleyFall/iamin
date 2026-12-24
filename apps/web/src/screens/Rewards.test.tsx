import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import { buildBracket, resolveBracket, withThirdPlace } from '@iamin/engine';
import type { BracketView, Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { I18nProvider } from '../lib/i18n';

/** Récompenses (D44) : barème réglé à la création et avant le tirage, annoncé sur le podium. */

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

const GAIN = [
  { place: 1, currency: 'PIPS', amount: 100 },
  { place: 2, currency: 'PIPS', amount: 60 },
  { place: 3, currency: 'COINS', amount: 20 },
] as const;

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
  const count = () => screen.getByLabelText<HTMLInputElement>('Joueurs récompensés');

  it('n’envoie aucune récompense par défaut', async () => {
    const user = await form('8');
    expect(count().value).toBe('0');
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ rewards: [] }));
  });

  it('règle combien de joueurs gagnent, en pips ou en coins, et combien', async () => {
    const user = await form('8');
    await user.click(button('Oui')); // match pour la 3e place : 4 places récompensables
    fireEvent.change(count(), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Montant pour la place 1'), {
      target: { value: '100' },
    });
    fireEvent.change(screen.getByLabelText('Montant pour la place 2'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Montant pour la place 3'), { target: { value: '20' } });
    const third = screen.getByRole('group', { name: 'Place 3' });
    await user.click(within(third).getByRole('button', { name: '🪎 Coins' }));
    await user.click(button('Créer le tournoi'));
    await waitFor(() =>
      expect(sent(POST)).toMatchObject({ thirdPlace: true, rewards: GAIN.map((g) => ({ ...g })) }),
    );
  });

  it('sans match pour la 3e place, on ne peut récompenser que 2 joueurs (et on dit pourquoi)', async () => {
    await form('8');
    expect(count().max).toBe('2');
    expect(screen.getByText(/Sans match pour la 3e place/)).toBeTruthy();
  });

  it('retire le barème en trop quand on éteint la 3e place', async () => {
    const user = await form('8');
    await user.click(button('Oui'));
    fireEvent.change(count(), { target: { value: '4' } });
    await user.click(button('Non'));
    expect(count().value).toBe('2');
    await user.click(button('Créer le tournoi'));
    await waitFor(() => expect(sent(POST)).toMatchObject({ thirdPlace: false }));
    expect((sent(POST) as { rewards: unknown[] }).rewards).toHaveLength(2);
  });

  it('en ligue, tout le classement peut être récompensé', async () => {
    const user = await form('8');
    await user.click(button('Ligue'));
    expect(count().max).toBe('8');
  });

  it('en personnalisée, personne ne l’est', async () => {
    const user = await form('8');
    await user.click(button('Personnalisée'));
    expect(screen.queryByLabelText('Joueurs récompensés')).toBeNull();
  });
});

describe('avant le tirage (écran des inscrits)', () => {
  it('se règle puis s’enregistre, et se fige après le tirage', async () => {
    let current = tournament({ capacity: 8, thirdPlace: true });
    signedIn(() => current);
    handlers[PATCH] = (body) => {
      current = { ...current, ...(body as Partial<Tournament>) };
      return { body: current };
    };
    const user = renderAt('/tournois/t1/inscrits');
    const field = await screen.findByLabelText<HTMLInputElement>('Joueurs récompensés');
    expect(button('Enregistrer les récompenses').disabled).toBe(true);
    fireEvent.change(field, { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Montant pour la place 1'), { target: { value: '50' } });
    await user.click(button('Enregistrer les récompenses'));
    await waitFor(() =>
      expect(sent(PATCH)).toEqual({ rewards: [{ place: 1, currency: 'PIPS', amount: 50 }] }),
    );
  });

  it('retirer la 3e place coupe en même temps les récompenses des places 3 et 4', async () => {
    let current = tournament({ capacity: 8, thirdPlace: true, rewards: [...GAIN] });
    signedIn(() => current);
    handlers[PATCH] = (body) => {
      current = { ...current, ...(body as Partial<Tournament>) };
      return { body: current };
    };
    const user = renderAt('/tournois/t1/inscrits');
    await screen.findByRole('group', { name: 'Match pour la 3e place' });
    await user.click(button('Non'));
    await waitFor(() =>
      expect(sent(PATCH)).toEqual({ thirdPlace: false, rewards: [GAIN[0], GAIN[1]] }),
    );
  });
});

function view(over: Partial<BracketView> = {}): BracketView {
  const bracket = withThirdPlace(buildBracket(['r1', 'r2', 'r3', 'r4'], 'seed'), true);
  const results = {
    R1M1: { a: 1, b: 0 },
    R1M2: { a: 1, b: 0 },
    R2M1: { a: 1, b: 0 },
    THIRD: { a: 1, b: 0 },
  };
  const resolved = resolveBracket(bracket, results);
  return {
    format: 'ELIMINATION',
    status: 'FINISHED',
    seed: 'seed',
    drawnAt: '2026-12-05T20:00:00Z',
    initialPlayers: ['r1', 'r2', 'r3', 'r4'],
    forfeitScore: 1,
    allowDraws: false,
    thirdPlace: true,
    rewards: [...GAIN, { place: 4, currency: 'COINS', amount: 5 }],
    awards: [],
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
    ...over,
  };
}

describe('récompenses sur le podium', () => {
  it('affichent 💎 et 🪎 à côté de chaque place, 4e comprise', async () => {
    const v = view();
    const name = (id: string | null) => v.players.find((p) => p.id === id)?.platoName;
    const fourth = v.players.find(
      (p) => ![v.podium.first, v.podium.second, v.podium.third].includes(p.id),
    )!;
    v.awards = [
      { place: 1, playerId: v.podium.first!, currency: 'PIPS', amount: 100 },
      { place: 2, playerId: v.podium.second!, currency: 'PIPS', amount: 60 },
      { place: 3, playerId: v.podium.third!, currency: 'COINS', amount: 20 },
      { place: 4, playerId: fourth.id, currency: 'COINS', amount: 5 },
    ];
    signedIn(() =>
      tournament({ status: 'FINISHED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: v });
    renderAt('/tournois/t1/jeu');
    await screen.findByText('Tournoi terminé');
    const lines = Array.from(
      screen.getByRole('list', { name: 'Podium' }).querySelectorAll('li'),
    ).map((li) => li.textContent);
    expect(lines).toEqual([
      `🥇 1er : ${name(v.podium.first)} · 💎 100`,
      `🥈 2e : ${name(v.podium.second)} · 💎 60`,
      `🥉 3e : ${name(v.podium.third)} · 🪎 20`,
      `4e : ${fourth.platoName} · 🪎 5`,
    ]);
  });

  it('n’affichent rien tant que le tournoi n’est pas terminé', async () => {
    signedIn(() =>
      tournament({ status: 'STARTED', thirdPlace: true, drawnAt: '2026-12-05T20:00:00Z' }),
    );
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({
      body: view({ status: 'STARTED', awards: [] }),
    });
    renderAt('/tournois/t1/jeu');
    await screen.findByText(/Tour/);
    expect(screen.queryByText(/💎|🪎/)).toBeNull();
  });
});
