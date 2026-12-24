import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import type { BracketView, LeagueView, Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { I18nProvider } from '../lib/i18n';

/**
 * Le déroulé d'un tournoi : on désigne le vainqueur (élimination) ou on saisit le score (ligue), le
 * tour suivant s'ouvre tout seul quand un tour est fini, le tirage mène aux matchs, les matchs nuls
 * dépendent du choix fait à la création.
 */

type Handler = (body: unknown) => { status?: number; body?: unknown };
let handlers: Record<string, Handler>;
let calls: { key: string; body: unknown }[];

beforeEach(() => {
  calls = [];
  handlers = {};
  localStorage.clear();
  // Langue de l'écran fixée : sans elle, la langue du navigateur de test (anglais) s'appliquerait.
  localStorage.setItem('iamin-lang', 'fr');
  setCsrfToken(undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      calls.push({ key, body });
      const handler = handlers[key];
      if (!handler) {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'non géré' }), { status: 404 }),
        );
      }
      const out = handler(body);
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

const me = {
  user: { id: 'u1', username: 'alice', platoUsername: 'a', role: 'MEMBER', mfaEnabled: false },
  csrfToken: 'c',
};
const group = { id: 'g1', name: 'Les Stratèges', myRole: 'ADMIN', memberCount: 2 };
function signedIn() {
  handlers['GET /auth/me'] = () => ({ body: me });
  handlers['GET /groups'] = () => ({ body: [group] });
  handlers['GET /groups/g1'] = () => ({ body: { ...group, members: [] } });
}

const NAMES = { r1: 'naruto', r2: 'sasuke', r3: 'kakashi', r4: 'itachi' };
const reg = (id: keyof typeof NAMES, presence: 'PRESENT' | 'UNKNOWN' = 'PRESENT') => ({
  id,
  platoName: NAMES[id],
  status: 'ACCEPTED' as const,
  presence,
  createdAt: '',
});

const tournament = (over: Partial<Tournament> = {}): Tournament => ({
  id: 't1',
  name: 'Coupe',
  format: 'ELIMINATION',
  capacity: 4,
  status: 'STARTED',
  publicSlug: 's'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  language: 'fr',
  startsAt: null,
  winner: null,
  createdAt: '2026-11-24T10:00:00Z',
  drawnAt: '2026-11-24T10:05:00Z',
  drawSeed: 'seed',
  holder: { id: 'u1', username: 'alice' },
  handoverTo: null,
  registrations: [reg('r1'), reg('r2'), reg('r3'), reg('r4')],
  ...over,
});

/** Tableau à 4 joueurs : deux demi-finales puis la finale ; `won` = qui a gagné chaque match. */
function bracket(won: Partial<Record<'R1M1' | 'R1M2' | 'R2M1', 'a' | 'b'>>): BracketView {
  const first = (code: 'R1M1' | 'R1M2', a: string, b: string) => {
    const w = won[code];
    return {
      id: code,
      round: 1,
      index: code === 'R1M1' ? 1 : 2,
      a,
      b,
      aBye: false,
      bBye: false,
      winner: w ? (w === 'a' ? a : b) : null,
      status: w ? ('done' as const) : ('ready' as const),
      score: w ? (w === 'a' ? { a: 1, b: 0 } : { a: 0, b: 1 }) : null,
    };
  };
  const m1 = first('R1M1', 'r1', 'r2');
  const m2 = first('R1M2', 'r3', 'r4');
  const ready = m1.winner !== null && m2.winner !== null;
  const wf = won.R2M1;
  const final = {
    id: 'R2M1',
    round: 2,
    index: 1,
    a: m1.winner,
    b: m2.winner,
    aBye: false,
    bBye: false,
    winner: ready && wf ? (wf === 'a' ? m1.winner : m2.winner) : null,
    status: !ready ? ('waiting' as const) : wf ? ('done' as const) : ('ready' as const),
    score: ready && wf ? (wf === 'a' ? { a: 1, b: 0 } : { a: 0, b: 1 }) : null,
  };
  return {
    awards: [],
    format: 'ELIMINATION',
    status: final.winner ? 'FINISHED' : 'STARTED',
    seed: 'seed',
    drawnAt: '2026-11-24T10:05:00Z',
    initialPlayers: ['r1', 'r2', 'r3', 'r4'],
    forfeitScore: 1,
    allowDraws: false,
    thirdPlace: false,
    rewards: [],
    players: Object.entries(NAMES).map(([id, platoName]) => ({
      id,
      platoName,
      status: 'ACCEPTED' as const,
    })),
    versions: {},
    forfeits: {},
    fictitious: [],
    replaceable: [],
    walkovers: [],
    bracket: { size: 4, byes: 0, rounds: [[m1, m2], [final]] },
    champion: final.winner,
    podium: {
      first: final.winner,
      second: final.winner ? (final.winner === final.a ? final.b : final.a) : null,
      third: null,
    },
  };
}

describe('élimination directe : le vainqueur, sans score', () => {
  it('un clic désigne le vainqueur, puis la finale s’ouvre toute seule avec une annonce', async () => {
    signedIn();
    const won: Parameters<typeof bracket>[0] = { R1M1: 'a' };
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: bracket(won) });
    handlers['PUT /groups/g1/tournaments/t1/matches/R1M2/result'] = (body) => {
      won.R1M2 = (body as { winner: 'a' | 'b' }).winner;
      return { body: bracket(won) };
    };
    const user = renderAt('/tournois/t1/jeu');

    // Un match ne se saisit pas avec un score : on désigne le vainqueur.
    await user.click(
      await screen.findByRole('button', { name: 'Désigner le vainqueur du match 2' }),
    );
    expect(screen.queryByRole('button', { name: 'Enregistrer le score' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'kakashi gagne' }));

    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/matches/R1M2/result'))?.body).toEqual({
        winner: 'a',
        version: 0,
      }),
    );
    // Tour terminé : la finale s'affiche seule, et une phrase l'annonce.
    expect(
      await screen.findByText('Demi-finales : tous les matchs sont joués. Suite : Finale.'),
    ).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(
      tabs.find((t) => t.textContent?.startsWith('Finale'))?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      await screen.findByRole('button', { name: 'Désigner le vainqueur du match 1' }),
    ).toBeTruthy();
  });

  it('affiche le gagnant par une coche, jamais un score', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: bracket({ R1M1: 'b' }) });
    renderAt('/tournois/t1/jeu');
    await screen.findByRole('button', { name: 'Désigner le vainqueur du match 1' });
    expect(screen.getAllByLabelText('Vainqueur')).toHaveLength(1);
    expect(screen.queryByText('1')).toBeNull();
    expect(screen.queryByText('–')).toBeNull();
  });

  it('le tournoi terminé propose de copier les résultats', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({ status: 'FINISHED' }),
    });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({
      body: bracket({ R1M1: 'a', R1M2: 'a', R2M1: 'a' }),
    });
    renderAt('/tournois/t1/jeu');
    expect(await screen.findByText('Tournoi terminé')).toBeTruthy();
    // Le podium : 1er et 2e (pas de 3e place demandée, donc pas de 3e).
    expect(screen.getByRole('list', { name: 'Podium' }).textContent).toContain('1er : naruto');
    expect(screen.queryByText(/3e :/)).toBeNull();
    const copy = screen.getByRole('link', { name: 'Copier les résultats' });
    expect(copy.getAttribute('href')).toContain('copier');
  });
});

function league(allowDraws: boolean): LeagueView {
  return {
    awards: [],
    format: 'LEAGUE',
    status: 'STARTED',
    seed: 'seed',
    drawnAt: '2026-11-24T10:05:00Z',
    initialPlayers: ['r1', 'r2'],
    forfeitScore: 1,
    allowDraws,
    thirdPlace: false,
    rewards: [],
    players: [
      { id: 'r1', platoName: 'naruto', status: 'ACCEPTED' },
      { id: 'r2', platoName: 'sasuke', status: 'ACCEPTED' },
    ],
    versions: {},
    forfeits: {},
    fictitious: [],
    replaceable: [],
    walkovers: [],
    schedule: {
      legs: 1,
      rests: [null],
      rounds: [[{ id: 'R1M1', round: 1, index: 1, a: 'r1', b: 'r2' }]],
    },
    scores: {},
    standings: { rows: [], played: 0, total: 1, complete: false },
  };
}

describe('tournoi terminé : le nom du gagnant se voit', () => {
  it('dans la liste des tournois', async () => {
    signedIn();
    const { registrations, ...done } = tournament({ status: 'FINISHED', winner: 'itachi' });
    handlers['GET /groups/g1/tournaments'] = () => ({
      body: [{ ...done, counts: { accepted: registrations.length, waitlist: 0, pending: 0 } }],
    });
    renderAt('/');
    expect(await screen.findByText('Vainqueur : itachi')).toBeTruthy();
  });

  it('en haut du tournoi, quel que soit l’onglet', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({ status: 'FINISHED', winner: 'itachi' }),
    });
    renderAt('/tournois/t1/inscrits');
    expect(await screen.findByText('Vainqueur : itachi')).toBeTruthy();
  });

  it('rien tant qu’il n’y a pas de gagnant', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
    renderAt('/tournois/t1/inscrits');
    await screen.findByRole('heading', { name: 'Coupe' });
    expect(screen.queryByText(/Vainqueur :/)).toBeNull();
  });

  it('sur la page des joueurs d’une ligue finie', async () => {
    const view = league(false);
    const row = (playerId: string, rank: number) => ({
      playerId,
      rank,
      played: 1,
      wins: rank === 1 ? 1 : 0,
      draws: 0,
      losses: rank === 1 ? 0 : 1,
      scoreFor: 0,
      scoreAgainst: 0,
      scoreDiff: 0,
      points: rank === 1 ? 3 : 0,
    });
    const publicDraw = { ...view, versions: undefined };
    handlers[`GET /public/tournaments/${'b'.repeat(22)}/view`] = () => ({
      body: {
        ...publicDraw,
        status: 'FINISHED',
        scores: { R1M1: { a: 2, b: 0 } },
        standings: { rows: [row('r1', 1), row('r2', 2)], played: 1, total: 1, complete: true },
        name: 'Ligue',
        language: 'fr',
        startsAt: null,
        registrationOpen: false,
        revision: 1,
        drawn: true,
      },
    });
    renderAt(`/t/${'b'.repeat(22)}`);
    expect(await screen.findByText('Vainqueur du tournoi : naruto')).toBeTruthy();
  });
});

describe('joueurs fictifs : compléter les places, gagner d’office, accueillir un retardataire', () => {
  const before = (registrations = [reg('r1'), reg('r2')], capacity = 4) =>
    tournament({ status: 'CHECK_IN', drawnAt: null, drawSeed: null, capacity, registrations });

  it('au tirage, on en ajoute jusqu’à remplir les places libres, pas davantage', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: before() });
    handlers['POST /groups/g1/tournaments/t1/draw'] = () => ({ status: 201, body: bracket({}) });
    const user = renderAt('/tournois/t1/tirage');
    const more = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Ajouter un joueur fictif',
    });
    const less = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Retirer un joueur fictif',
    });
    expect(less.disabled).toBe(true);
    await user.click(more);
    await user.click(more);
    expect(more.disabled).toBe(true);
    expect(screen.getByRole('status', { name: 'Joueurs fictifs' }).textContent).toBe('2');
    expect(screen.getByText('Tableau de 4, aucun bye.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Faire le tirage' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'POST /groups/g1/tournaments/t1/draw')?.body).toEqual({
        fictitious: 2,
      }),
    );
  });

  it('sans place libre, la question ne se pose pas', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: before(undefined, 2) });
    renderAt('/tournois/t1/tirage');
    await screen.findByRole('button', { name: 'Faire le tirage' });
    expect(screen.queryByRole('button', { name: 'Ajouter un joueur fictif' })).toBeNull();
  });

  /** r1 gagne d’office contre r2, qui est ici un joueur fictif. */
  function withGhost(replaceable: string[]) {
    const view = bracket({ R1M1: 'a' });
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({ registrations: [reg('r1'), reg('r3'), reg('r4')] }),
    });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({
      body: {
        ...view,
        players: view.players.map((p) => (p.id === 'r2' ? { ...p, platoName: 'Fictif 1' } : p)),
        fictitious: ['r2'],
        replaceable,
        walkovers: ['R1M1'],
      },
    });
  }

  it('marque le match gagné d’office, qui ne se saisit pas', async () => {
    withGhost(['r2']);
    renderAt('/tournois/t1/jeu');
    expect(await screen.findByText('Gagné d’office')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Désigner le vainqueur du match 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Désigner le vainqueur du match 2' })).toBeTruthy();
  });

  it('un admin ajoute un retardataire à la place d’un fictif', async () => {
    withGhost(['r2']);
    handlers['POST /groups/g1/tournaments/t1/replacements'] = () => ({ body: bracket({}) });
    const user = renderAt('/tournois/t1/jeu');
    await user.click(await screen.findByText('Un joueur arrive en retard'));
    await user.type(screen.getByLabelText('Pseudo Plato du retardataire'), '  Retard_42 ');
    await user.click(screen.getByRole('button', { name: 'Ajouter à la place de Fictif 1' }));
    await waitFor(() =>
      expect(
        calls.find((c) => c.key === 'POST /groups/g1/tournaments/t1/replacements')?.body,
      ).toEqual({ outId: 'r2', name: 'Retard_42' }),
    );
  });

  it('ne propose rien quand plus aucun fictif ne peut être remplacé', async () => {
    withGhost([]);
    renderAt('/tournois/t1/jeu');
    await screen.findByText('Gagné d’office');
    expect(screen.queryByText('Un joueur arrive en retard')).toBeNull();
  });
});

describe('ligue : le score, et le nul selon le choix du tournoi', () => {
  async function openMatch(allowDraws: boolean) {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({
        format: 'LEAGUE',
        allowDraws,
        thirdPlace: false,
        rewards: [],
        registrations: [reg('r1'), reg('r2')],
      }),
    });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: league(allowDraws) });
    handlers['PUT /groups/g1/tournaments/t1/matches/R1M1/result'] = () => ({
      body: league(allowDraws),
    });
    const user = renderAt('/tournois/t1/jeu');
    await user.click(await screen.findByRole('button', { name: 'Saisir le score du match 1' }));
    return user;
  }

  it('refuse l’égalité quand le tournoi n’autorise pas les nuls', async () => {
    await openMatch(false);
    expect(screen.getByText('Un match ne peut pas finir à égalité.')).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer le score' }).disabled,
    ).toBe(true);
  });

  it('accepte l’égalité quand le tournoi autorise les nuls', async () => {
    const user = await openMatch(true);
    expect(screen.getByText('Match nul : 1 point chacun.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Enregistrer le score' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/matches/R1M1/result'))?.body).toEqual({
        a: 0,
        b: 0,
        version: 0,
      }),
    );
  });
});

describe('tirage : les matchs s’ouvrent sans clic de plus', () => {
  it('après le tirage, on arrive directement sur les matchs du premier tour', async () => {
    signedIn();
    let drawn = false;
    const checkIn = () =>
      tournament({
        status: drawn ? 'STARTED' : 'CHECK_IN',
        drawnAt: drawn ? '2026-11-24T10:05:00Z' : null,
        drawSeed: drawn ? 'seed' : null,
        registrations: [reg('r1'), reg('r2')],
      });
    const view = bracket({});
    const duel = {
      ...view,
      initialPlayers: ['r1', 'r2'],
      bracket: { size: 2, byes: 0, rounds: [[view.bracket.rounds[0]![0]!]] },
    };
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: checkIn() });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: duel });
    handlers['POST /groups/g1/tournaments/t1/draw'] = () => {
      drawn = true;
      return { status: 201, body: duel };
    };
    const user = renderAt('/tournois/t1/tirage');
    await user.click(await screen.findByRole('button', { name: 'Faire le tirage' }));
    expect(
      await screen.findByRole('button', { name: 'Désigner le vainqueur du match 1' }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Finale/ })).toBeTruthy();
  });

  it('prévient que les inscriptions à valider resteront hors du tirage, qui les ferme', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({
        status: 'CHECK_IN',
        drawnAt: null,
        drawSeed: null,
        registrations: [reg('r1'), reg('r2'), { ...reg('r3', 'UNKNOWN'), status: 'PENDING' }],
      }),
    });
    renderAt('/tournois/t1/tirage');
    expect(
      await screen.findByText(
        'Inscription encore à valider : 1. Le tirage ferme les inscriptions et la laisse de côté.',
      ),
    ).toBeTruthy();
  });

  it('un tirage déjà fait renvoie vers les matchs, la graine reste repliée', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: bracket({}) });
    renderAt('/tournois/t1/tirage');
    const link = await screen.findByRole('link', { name: 'Voir les matchs' });
    expect(link.getAttribute('href')).toContain('jeu');
    const details = screen.getByText('Détails du tirage').closest('details');
    expect(details?.open).toBe(false);
  });
});

describe('pointage : la liste d’attente se pointe aussi (D41)', () => {
  it('montre les joueurs de la liste d’attente déjà présents et permet de retirer la marque', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({
      body: tournament({
        status: 'CHECK_IN',
        drawnAt: null,
        drawSeed: null,
        registrations: [reg('r1'), reg('r2'), { ...reg('r4'), status: 'WAITLIST' }],
      }),
    });
    handlers['PATCH /groups/g1/tournaments/t1/registrations/r4'] = () => ({ body: {} });
    const user = renderAt('/tournois/t1/pointage');

    expect(await screen.findByText('Liste d’attente déjà présente')).toBeTruthy();
    // Une seule ligne : elle ne se mêle pas aux acceptés, qui seuls entrent au tirage.
    expect(screen.getAllByText('itachi')).toHaveLength(1);
    // « Présent » est déjà coché : un clic retire la marque posée par le joueur.
    await user.click(screen.getByRole('button', { name: 'Présence de itachi' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key.endsWith('/registrations/r4'))?.body).toEqual({
        presence: 'UNKNOWN',
      }),
    );
  });
});

describe('création : le créateur choisit si les matchs nuls existent', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('Nom du tournoi'), 'Ma ligue');
    fireEvent.change(screen.getByLabelText('Date et heure du tournoi'), {
      target: { value: '2026-12-05T20:30' },
    });
  }
  const created = () => calls.find((c) => c.key === 'POST /groups/g1/tournaments')?.body;

  beforeEach(() => {
    signedIn();
    handlers['POST /groups/g1/tournaments'] = () => ({ status: 201, body: tournament() });
    handlers['GET /groups/g1/tournaments'] = () => ({ body: [] });
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
  });

  it('en ligue : non par défaut, et oui si le jeu le permet', async () => {
    const user = renderAt('/nouveau');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Ligue' }));
    expect(
      screen.getByText('Chaque match a un gagnant : un score à égalité sera refusé.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Autorisés' }));
    expect(
      screen.getByText('Le jeu permet l’égalité : un nul rapporte 1 point à chacun.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Créer le tournoi' }));
    await waitFor(() => expect(created()).toMatchObject({ format: 'LEAGUE', allowDraws: true }));
  });

  it('demande la date et l’heure : sans elles on ne crée pas, et elles partent en UTC', async () => {
    const user = renderAt('/nouveau');
    await user.type(await screen.findByLabelText('Nom du tournoi'), 'Ma coupe');
    const submit = screen.getByRole<HTMLButtonElement>('button', { name: 'Créer le tournoi' });
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Date et heure du tournoi'), {
      target: { value: '2026-12-05T20:30' },
    });
    expect(submit.disabled).toBe(false);
    await user.click(submit);
    // La saisie est à l'heure de l'appareil ; le serveur reçoit le même instant en UTC.
    await waitFor(() =>
      expect(created()).toMatchObject({ startsAt: new Date('2026-12-05T20:30').toISOString() }),
    );
  });

  it('en ligue, sans toucher au choix : les nuls sont refusés', async () => {
    const user = renderAt('/nouveau');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Ligue' }));
    await user.click(screen.getByRole('button', { name: 'Créer le tournoi' }));
    await waitFor(() => expect(created()).toMatchObject({ format: 'LEAGUE', allowDraws: false }));
  });

  it('en élimination : pas de choix, on désigne le vainqueur, jamais de nul', async () => {
    const user = renderAt('/nouveau');
    await fill(user);
    expect(screen.queryByRole('button', { name: 'Autorisés' })).toBeNull();
    expect(
      screen.getByText(/tu désignes simplement le vainqueur de chaque match, sans score/),
    ).toBeTruthy();
    // Un choix fait en ligue ne suit pas en élimination.
    await user.click(screen.getByRole('button', { name: 'Ligue' }));
    await user.click(screen.getByRole('button', { name: 'Autorisés' }));
    await user.click(screen.getByRole('button', { name: 'Élimination directe' }));
    await user.click(screen.getByRole('button', { name: 'Créer le tournoi' }));
    await waitFor(() =>
      expect(created()).toMatchObject({ format: 'ELIMINATION', allowDraws: false }),
    );
  });
});

describe('places : changer le nombre après la création, avant le tirage', () => {
  /** 8 acceptés puis 9 en attente : le cas rapporté par un groupe. */
  const players = () =>
    Array.from({ length: 17 }, (_, i) => ({
      id: `p${i + 1}`,
      platoName: `Joueur ${i + 1}`,
      status: i < 8 ? ('ACCEPTED' as const) : ('WAITLIST' as const),
      presence: 'UNKNOWN' as const,
      createdAt: '',
    }));
  const before = () =>
    tournament({
      status: 'REGISTRATION',
      capacity: 8,
      drawnAt: null,
      drawSeed: null,
      registrations: players(),
    });

  it('annonce combien de joueurs remontent, puis envoie le nouveau nombre', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: before() });
    handlers['PATCH /groups/g1/tournaments/t1'] = () => ({ body: before() });
    const user = renderAt('/tournois/t1/inscrits');
    const input = await screen.findByLabelText('Nombre de places');
    expect(screen.getByText('Inscrits · 8 / 8')).toBeTruthy();
    await user.clear(input);
    await user.type(input, '16');
    expect(
      screen.getByText('En validant, 8 joueurs de la liste d’attente remontent directement.'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Modifier les places' }));
    await waitFor(() =>
      expect(calls.find((c) => c.key === 'PATCH /groups/g1/tournaments/t1')?.body).toEqual({
        capacity: 16,
      }),
    );
  });

  it('reste discret tant que le nombre ne change pas, et après le tirage', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: before() });
    const user = renderAt('/tournois/t1/inscrits');
    const save = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Modifier les places',
    });
    expect(save.disabled).toBe(true);
    await user.clear(screen.getByLabelText('Nombre de places'));
    await user.type(screen.getByLabelText('Nombre de places'), '16');
    expect(save.disabled).toBe(false);
  });

  it('en classique, un nombre qui ne tombe pas juste est annoncé, avec les issues', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: before() });
    const user = renderAt('/tournois/t1/inscrits');
    const input = await screen.findByLabelText('Nombre de places');
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Modifier les places' });
    await user.clear(input);
    await user.type(input, '10');
    expect(
      screen.getByText(
        'En classique, le nombre de joueurs doit être 2, 4, 8, 16… : 10 ne se divise pas par deux jusqu’à la finale.',
      ),
    ).toBeTruthy();
    expect(save.disabled).toBe(true);
    // La proposition remplit le champ : 8 est valable, le bouton s'active.
    await user.click(screen.getByRole('button', { name: 'Mettre 8 places' }));
    expect((input as HTMLInputElement).value).toBe('8');
  });

  it('après le tirage, il n’y a plus de réglage des places', async () => {
    signedIn();
    handlers['GET /groups/g1/tournaments/t1'] = () => ({ body: tournament() });
    renderAt('/tournois/t1/inscrits');
    await screen.findByText('Le tirage est fait : la liste des joueurs est figée.');
    expect(screen.queryByLabelText('Nombre de places')).toBeNull();
  });
});
