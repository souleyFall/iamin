import {
  type Composition,
  drawPhases,
  type PhaseDraw,
  type PhaseResults,
  resolvePhases,
} from '@iamin/engine';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { QualifierSheet } from '../components/QualifierSheet';
import { setCsrfToken } from '../api/client';
import type { PhasesView, Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { chatChoices } from '../lib/chat';
import { I18nProvider, translate, type Params } from '../lib/i18n';
import type { MessageKey } from '../lib/i18n/messages';
import { describeEvent, type JournalEnv } from '../lib/journal';

/** Élimination directe personnalisée : jouer et suivre les phases (D36). */

const tr = (key: MessageKey, params?: Params) => translate('fr', key, params);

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

const NAMES = ['naruto', 'sasuke', 'kakashi', 'itachi', 'sakura', 'hinata', 'gaara'];
const IDS = NAMES.map((_, i) => `r${i + 1}`);

const SEVEN: Composition = [
  [
    { size: 3, qualifiers: 2 },
    { size: 2, qualifiers: 1 },
    { size: 2, qualifiers: 1 },
  ],
  [
    { size: 2, qualifiers: 1 },
    { size: 2, qualifiers: 1 },
  ],
  [{ size: 2, qualifiers: 1 }],
];

/** Affrontements choisis : naruto, sasuke, kakashi | itachi, sakura | hinata, gaara. */
function structure(): PhaseDraw {
  const d = drawPhases(IDS, 'seed', SEVEN);
  let i = 0;
  for (const m of d.phases[0]!) {
    m.slots = m.slots.map(() => ({ kind: 'player' as const, playerId: IDS[i++]! }));
  }
  return { ...d, draw: IDS };
}

function view(results: PhaseResults = {}, ghosts: string[] = []): PhasesView {
  const resolved = resolvePhases(structure(), results, (id) => ghosts.includes(id));
  return {
    awards: [],
    format: 'CUSTOM',
    status: resolved.champion ? 'FINISHED' : 'STARTED',
    seed: 'seed',
    drawnAt: '2026-12-02T10:05:00Z',
    initialPlayers: IDS,
    forfeitScore: 1,
    allowDraws: false,
    thirdPlace: false,
    rewards: [],
    players: IDS.map((id, i) => ({ id, platoName: NAMES[i]!, status: 'ACCEPTED' as const })),
    versions: {},
    forfeits: {},
    fictitious: ghosts,
    replaceable: [],
    walkovers: resolved.walkovers,
    phases: resolved.phases,
    champion: resolved.champion,
    recomposableFrom: Object.keys(results).length === 0 ? 2 : null,
  };
}

const tournament = (over: Partial<Tournament> = {}): Tournament => ({
  id: 't1',
  name: 'Coupe',
  format: 'CUSTOM',
  capacity: 7,
  status: 'STARTED',
  publicSlug: 's'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  thirdPlace: false,
  rewards: [],
  language: 'fr',
  startsAt: null,
  winner: null,
  createdAt: '2026-12-02T10:00:00Z',
  drawnAt: '2026-12-02T10:05:00Z',
  drawSeed: 'seed',
  holder: { id: 'u1', username: 'alice' },
  handoverTo: null,
  registrations: IDS.map((id, i) => ({
    id,
    platoName: NAMES[i]!,
    status: 'ACCEPTED' as const,
    presence: 'PRESENT' as const,
    createdAt: '',
  })),
  ...over,
});

function signedIn(results: PhaseResults = {}, ghosts: string[] = []) {
  const group = { id: 'g1', name: 'Les Stratèges', myRole: 'ADMIN', memberCount: 2 };
  handlers['GET /auth/me'] = () => ({
    body: {
      user: { id: 'u1', username: 'alice', platoUsername: 'a', role: 'MEMBER', mfaEnabled: false },
      csrfToken: 'c',
    },
  });
  handlers['GET /groups'] = () => ({ body: [group] });
  handlers['GET /groups/g1'] = () => ({ body: { ...group, members: [] } });
  const state = { results: { ...results } };
  const current = () => view(state.results, ghosts);
  handlers['GET /groups/g1/tournaments/t1'] = () => ({
    body: tournament({ status: current().status }),
  });
  handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: current() });
  for (const code of ['P1M1', 'P1M2', 'P1M3', 'P2M1', 'P2M2', 'P3M1']) {
    handlers[`PUT /groups/g1/tournaments/t1/matches/${code}/result`] = (body) => {
      const { qualified, forfeits } = body as { qualified: string[]; forfeits: string[] };
      state.results[code] = { qualified, forfeits };
      return { body: current() };
    };
  }
}

const sent = (code: string) => calls.find((c) => c.key.endsWith(`/matches/${code}/result`))?.body;
const open = async (user: ReturnType<typeof userEvent.setup>, n: number) => {
  await user.click(await screen.findByRole('button', { name: `Saisir le résultat du match ${n}` }));
  return within(screen.getByRole('dialog'));
};

describe('les phases à jouer', () => {
  it('montre les matchs à trois, le nombre de qualifiés et les places à venir', async () => {
    signedIn();
    const user = renderAt('/tournois/t1/jeu');
    const first = await screen.findByRole('button', { name: 'Saisir le résultat du match 1' });
    for (const name of ['naruto', 'sasuke', 'kakashi']) {
      expect(within(first).getByText(name)).toBeTruthy();
    }
    expect(within(first).getByText('2 qualifiés')).toBeTruthy();
    expect(screen.getAllByRole('tab').map((x) => x.textContent)).toEqual([
      'Phase 1 · 0/3',
      'Phase 2 · 0/2',
      'Finale · 0/1',
    ]);
    await user.click(screen.getByRole('tab', { name: /Phase 2/ }));
    expect(screen.getByText('Qualifié 1 du match 2')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Saisir le résultat/ })).toBeNull();
  });

  it('désigne exactement le nombre de qualifiés prévu', async () => {
    signedIn();
    const user = renderAt('/tournois/t1/jeu');
    const sheet = await open(user, 1);
    const save = sheet.getByRole('button', { name: 'Valider' });
    const toggle = (name: string) => sheet.getByRole('button', { name });
    expect(save.hasAttribute('disabled')).toBe(true);
    await user.click(toggle('naruto'));
    expect(sheet.getByText('1 sur 2')).toBeTruthy();
    await user.click(toggle('kakashi'));
    expect(toggle('sasuke').hasAttribute('disabled')).toBe(true);
    await user.click(save);
    await waitFor(() =>
      expect(sent('P1M1')).toEqual({ qualified: ['r1', 'r3'], forfeits: [], version: 0 }),
    );
  });

  it('enregistre aussitôt un forfait qui décide le match', async () => {
    signedIn();
    const user = renderAt('/tournois/t1/jeu');
    const sheet = await open(user, 1);
    await user.click(sheet.getByRole('button', { name: 'Forfait' }));
    await user.click(sheet.getByRole('button', { name: 'Forfait de sasuke' }));
    await waitFor(() =>
      expect(sent('P1M1')).toEqual({ qualified: ['r1', 'r3'], forfeits: ['r2'], version: 0 }),
    );
  });

  it('ne propose ni de qualifier ni de déclarer forfait un joueur fictif', async () => {
    // Un match à trois pour une place : deux réels et un fictif, il se joue entre les réels.
    const d = drawPhases(['r1', 'r2', 'r3'], 'g', [[{ size: 3, qualifiers: 1 }]]);
    const match = resolvePhases(d, {}, (id) => id === 'r3').phases[0]![0]!;
    expect(match.status).toBe('ready');
    const saved = vi.fn();
    render(
      <I18nProvider>
        <QualifierSheet
          title="Match 1"
          match={match}
          nameOf={(id) => id ?? '?'}
          ghosts={['r3']}
          pending={false}
          error={null}
          onSave={saved}
          onDelete={null}
          onClose={() => {}}
        />
      </I18nProvider>,
    );
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'r3' }).hasAttribute('disabled')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Forfait' }));
    expect(screen.queryByRole('button', { name: 'Forfait de r3' })).toBeNull();
    // Un forfait laisse un seul réel : le match est décidé.
    await user.click(screen.getByRole('button', { name: 'Forfait de r1' }));
    expect(saved).toHaveBeenCalledWith({ qualified: ['r2'], forfeits: ['r1'] });
  });

  it('passe à la phase suivante quand la phase se termine', async () => {
    signedIn({
      P1M1: { qualified: ['r1', 'r2'], forfeits: [] },
      P1M2: { qualified: ['r4'], forfeits: [] },
    });
    const user = renderAt('/tournois/t1/jeu');
    const sheet = await open(user, 3);
    await user.click(sheet.getByRole('button', { name: 'hinata' }));
    await user.click(sheet.getByRole('button', { name: 'Valider' }));
    expect(
      await screen.findByText('Phase 1 : tous les matchs sont joués. Suite : Phase 2.'),
    ).toBeTruthy();
  });

  it('annonce le vainqueur, sans classement de ligue', async () => {
    signedIn({
      P1M1: { qualified: ['r1', 'r2'], forfeits: [] },
      P1M2: { qualified: ['r4'], forfeits: [] },
      P1M3: { qualified: ['r6'], forfeits: [] },
      P2M1: { qualified: ['r1'], forfeits: [] },
      P2M2: { qualified: ['r6'], forfeits: [] },
      P3M1: { qualified: ['r6'], forfeits: [] },
    });
    renderAt('/tournois/t1/jeu');
    expect(await screen.findByText('Vainqueur du tournoi : hinata')).toBeTruthy();
    expect(screen.queryByText('Classement')).toBeNull();
  });
});

describe('page publique', () => {
  it('suit les phases sans rien pouvoir saisir', async () => {
    const adminOnly = new Set(['versions', 'recomposableFrom']);
    const rest = Object.fromEntries(Object.entries(view()).filter(([k]) => !adminOnly.has(k)));
    handlers[`GET /public/tournaments/${'s'.repeat(22)}/view`] = () => ({
      body: {
        ...rest,
        name: 'Coupe',
        language: 'fr',
        registrationOpen: false,
        startsAt: null,
        revision: 1,
        drawn: true,
      },
    });
    renderAt(`/t/${'s'.repeat(22)}`);
    expect(await screen.findByText('2 qualifiés')).toBeTruthy();
    expect(screen.getByText(/Élimination personnalisée/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Saisir le résultat/ })).toBeNull();
    expect(screen.queryByText('Classement')).toBeNull();
  });
});

describe('textes à copier', () => {
  it('propose les matchs et les résultats de chaque phase', () => {
    const choices = chatChoices(tournament(), view(), tr);
    expect(choices.map((c) => c.label)).toEqual([
      'Liste des inscrits',
      'Phase 1 : VS',
      'Phase 1 : résultats',
      'Phase 2 : VS',
      'Phase 2 : résultats',
      'Finale : VS',
      'Finale : résultats',
    ]);
    expect(choices[1]?.text).toContain('naruto vs sasuke vs kakashi (2 qualifiés)');
  });
});

describe('journal', () => {
  const env: JournalEnv = {
    refs: { players: { r1: 'naruto', r2: 'sasuke', r3: 'kakashi' }, users: {} },
    knownPlayers: {},
    matches: { P1M1: { round: 'Phase 1', position: 1, a: null, b: null } },
    t: tr,
  };
  const event = (type: string, payload: Record<string, unknown>) => ({
    id: 'e',
    type,
    payload,
    createdAt: '2026-12-02T10:00:00Z',
    actor: { id: 'u1', username: 'alice' },
  });

  it('dit qui se qualifie, et qui a déclaré forfait', () => {
    const line = describeEvent(
      event('RESULT_SET', { code: 'P1M1', qualified: ['r1', 'r3'], forfeits: ['r2'] }),
      env,
    );
    expect(line.title).toBe('Qualifiés désignés');
    expect(line.detail).toBe(
      'Phase 1, match 1 : qualification de naruto, kakashi · forfait : sasuke',
    );
  });

  it('dit à partir de quelle phase le parcours a changé', () => {
    const line = describeEvent(event('PHASES_CHANGED', { from: 2 }), env);
    expect(line.title).toBe('Phases modifiées');
    expect(line.detail).toBe('À partir de la phase 2');
  });
});
