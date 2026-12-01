import { type Composition, defaultComposition, drawPhases, resolvePhases } from '@iamin/engine';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setCsrfToken } from '../api/client';
import type { PhasesView, Tournament } from '../api/types';
import { AuthProvider } from '../auth/session';
import { PhaseComposer } from '../components/PhaseComposer';
import { I18nProvider } from '../lib/i18n';

/** Élimination personnalisée : choisir le format et composer les phases (D36). */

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

const phase = (n: number | string) => within(screen.getByRole('group', { name: `${n}` }));

function Harness({ players, onValue }: { players: number; onValue?: (c: Composition) => void }) {
  const [value, setValue] = useState(() => defaultComposition(players));
  return (
    <PhaseComposer
      players={players}
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
    />
  );
}
const composer = (players: number, onValue?: (c: Composition) => void) => {
  render(
    <I18nProvider>
      <Harness players={players} onValue={onValue} />
    </I18nProvider>,
  );
  return userEvent.setup();
};

describe('composer les phases', () => {
  it('est prérempli, avec le compte de chaque phase', () => {
    composer(7);
    expect(phase('Phase 1').getByText('7 / 7 joueurs placés')).toBeTruthy();
    expect(phase('Phase 1').getByText('→ 3 qualifiés')).toBeTruthy();
    expect(phase('Finale').getByText('3 / 3 joueurs placés')).toBeTruthy();
    expect(screen.getAllByRole('group')).toHaveLength(2);
  });

  it('retire la suite tant qu’une phase est incomplète, puis la prérègle de nouveau', async () => {
    let last: Composition = [];
    const user = composer(7, (c) => (last = c));
    await user.click(phase('Phase 1').getByRole('button', { name: 'Moins : À 2, 1 qualifié' }));
    expect(phase('Phase 1').getByText('5 / 7 joueurs placés')).toBeTruthy();
    expect(screen.getAllByRole('group')).toHaveLength(1);
    await user.click(phase('Phase 1').getByRole('button', { name: 'Moins : À 3, 1 qualifié' }));
    await user.click(phase('Phase 1').getByRole('button', { name: 'Plus : À 3, 2 qualifiés' }));
    await user.click(phase('Phase 1').getByRole('button', { name: 'Plus : À 2, 1 qualifié' }));
    expect(last).toEqual([
      [
        { size: 2, qualifiers: 1 },
        { size: 2, qualifiers: 1 },
        { size: 3, qualifiers: 2 },
      ],
      ...defaultComposition(4),
    ]);
  });

  it('n’ajoute pas un match qui dépasserait le nombre de joueurs', () => {
    composer(7);
    for (const name of ['À 2, 1 qualifié', 'À 3, 1 qualifié', 'À 3, 2 qualifiés']) {
      expect(
        phase('Phase 1')
          .getByRole('button', { name: `Plus : ${name}` })
          .hasAttribute('disabled'),
      ).toBe(true);
    }
  });

  it('reste court à 256 joueurs : trois lignes par phase, jamais une par match', () => {
    composer(256);
    const groups = screen.getAllByRole('group');
    expect(groups.length).toBe(defaultComposition(256).length);
    for (const g of groups) expect(within(g).getAllByRole('status')).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------------------------

const IDS = Array.from({ length: 7 }, (_, i) => `r${i + 1}`);
const regs = (n: number) =>
  IDS.slice(0, n).map((id) => ({
    id,
    platoName: `joueur_${id}`,
    status: 'ACCEPTED' as const,
    presence: 'PRESENT' as const,
    createdAt: '',
  }));

const tournament = (over: Partial<Tournament> = {}): Tournament => ({
  id: 't1',
  name: 'Coupe',
  format: 'CUSTOM',
  capacity: 7,
  status: 'CHECK_IN',
  publicSlug: 's'.repeat(22),
  forfeitScore: 1,
  allowDraws: false,
  language: 'fr',
  startsAt: null,
  winner: null,
  createdAt: '2026-12-02T10:00:00Z',
  drawnAt: null,
  drawSeed: null,
  holder: { id: 'u1', username: 'alice' },
  handoverTo: null,
  registrations: regs(7),
  ...over,
});

function signedIn(t: () => Tournament) {
  const group = { id: 'g1', name: 'Les Stratèges', myRole: 'ADMIN', memberCount: 2 };
  handlers['GET /auth/me'] = () => ({
    body: {
      user: { id: 'u1', username: 'alice', platoUsername: 'a', role: 'MEMBER', mfaEnabled: false },
      csrfToken: 'c',
    },
  });
  handlers['GET /groups'] = () => ({ body: [group] });
  handlers['GET /groups/g1'] = () => ({ body: { ...group, members: [] } });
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
const DRAW = 'POST /groups/g1/tournaments/t1/draw';

describe('onglet Tirage', () => {
  it('tire sans rien toucher, avec la composition préremplie', async () => {
    signedIn(() => tournament());
    handlers[DRAW] = () => ({ status: 201, body: {} });
    const user = renderAt('/tournois/t1/tirage');
    await user.click(await screen.findByRole('button', { name: 'Faire le tirage' }));
    await waitFor(() => expect(sent(DRAW)).toEqual({ composition: defaultComposition(7) }));
  });

  it('bloque le tirage tant que le parcours est incomplet', async () => {
    signedIn(() => tournament());
    const user = renderAt('/tournois/t1/tirage');
    await screen.findByRole('group', { name: 'Phase 1' });
    await user.click(phase('Phase 1').getByRole('button', { name: 'Moins : À 2, 1 qualifié' }));
    expect(screen.getByRole('button', { name: 'Faire le tirage' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('prérègle de nouveau quand le nombre de joueurs change, et le dit', async () => {
    signedIn(() => tournament({ capacity: 8 }));
    handlers[DRAW] = () => ({ status: 201, body: {} });
    const user = renderAt('/tournois/t1/tirage');
    await screen.findByRole('group', { name: 'Phase 1' });
    await user.click(phase('Phase 1').getByRole('button', { name: 'Moins : À 2, 1 qualifié' }));
    await user.click(screen.getByRole('button', { name: 'Ajouter un joueur fictif' }));
    expect(
      screen.getByText(
        'Le nombre de joueurs a changé : la composition a été préremplie de nouveau.',
      ),
    ).toBeTruthy();
    expect(phase('Phase 1').getByText('8 / 8 joueurs placés')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Faire le tirage' }));
    await waitFor(() =>
      expect(sent(DRAW)).toEqual({ composition: defaultComposition(8), fictitious: 1 }),
    );
  });

  it('change entre classique et personnalisée avant le tirage', async () => {
    signedIn(() => tournament({ format: 'ELIMINATION' }));
    const user = renderAt('/tournois/t1/tirage');
    const custom = await screen.findByRole('button', { name: 'Personnalisée' });
    expect(screen.queryByRole('group', { name: 'Phase 1' })).toBeNull();
    await user.click(custom);
    await waitFor(() =>
      expect(sent('PATCH /groups/g1/tournaments/t1')).toEqual({ format: 'CUSTOM' }),
    );
  });

  it('ne propose pas ce choix en ligue', async () => {
    signedIn(() => tournament({ format: 'LEAGUE' }));
    renderAt('/tournois/t1/tirage');
    await screen.findByRole('button', { name: 'Faire le tirage' });
    expect(screen.queryByRole('button', { name: 'Personnalisée' })).toBeNull();
  });
});

describe('après le tirage', () => {
  const drawn = (recomposableFrom: number | null): PhasesView => {
    const d = drawPhases(IDS, 'seed', defaultComposition(7));
    const resolved = resolvePhases(d, {});
    return {
      format: 'CUSTOM',
      status: 'STARTED',
      seed: 'seed',
      drawnAt: '2026-12-02T10:05:00Z',
      initialPlayers: IDS,
      forfeitScore: 1,
      allowDraws: false,
      players: IDS.map((id) => ({ id, platoName: `joueur_${id}`, status: 'ACCEPTED' as const })),
      versions: {},
      forfeits: {},
      fictitious: [],
      replaceable: [],
      walkovers: [],
      phases: resolved.phases,
      champion: null,
      recomposableFrom,
    };
  };
  const started = () =>
    tournament({ status: 'STARTED', drawnAt: '2026-12-02T10:05:00Z', drawSeed: 'seed' });
  const PUT = 'PUT /groups/g1/tournaments/t1/phases';

  it('modifie les phases à venir', async () => {
    signedIn(started);
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: drawn(2) });
    handlers[PUT] = () => ({ body: drawn(2) });
    const user = renderAt('/tournois/t1/tirage');
    await user.click(await screen.findByText('Modifier les phases à venir'));
    // La phase 2 est une finale à trois : on la remplace par un match à 2 puis la finale.
    await user.click(phase('Finale').getByRole('button', { name: 'Moins : À 3, 1 qualifié' }));
    await user.click(phase('Phase 2').getByRole('button', { name: 'Plus : À 3, 2 qualifiés' }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les phases' }));
    await waitFor(() =>
      expect(sent(PUT)).toEqual({
        from: 2,
        composition: [[{ size: 3, qualifiers: 2 }], [{ size: 2, qualifiers: 1 }]],
      }),
    );
    expect(
      await screen.findByText('Phases enregistrées : les joueurs voient le nouveau parcours.'),
    ).toBeTruthy();
  });

  it('ne le propose pas quand plus rien n’est modifiable', async () => {
    signedIn(started);
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: drawn(null) });
    renderAt('/tournois/t1/tirage');
    await screen.findByText('Détails du tirage');
    await waitFor(() => expect(screen.queryByText('Modifier les phases à venir')).toBeNull());
  });

  it('ne le propose pas à un admin sans la main', async () => {
    signedIn(() => ({ ...started(), holder: { id: 'u2', username: 'adam' } }));
    handlers['GET /groups/g1/tournaments/t1/draw'] = () => ({ body: drawn(2) });
    renderAt('/tournois/t1/tirage');
    await screen.findByText('Détails du tirage');
    expect(screen.queryByText('Modifier les phases à venir')).toBeNull();
  });
});

describe('création', () => {
  it('propose une élimination classique ou personnalisée', async () => {
    signedIn(() => tournament());
    handlers['POST /groups/g1/tournaments'] = () => ({ status: 201, body: tournament() });
    handlers['GET /groups/g1/tournaments'] = () => ({ body: [] });
    const user = renderAt('/nouveau');
    await user.type(await screen.findByLabelText('Nom du tournoi'), 'Ma coupe');
    fireEvent.change(screen.getByLabelText('Date et heure du tournoi'), {
      target: { value: '2026-12-05T20:30' },
    });
    expect(screen.getByRole('button', { name: 'Classique' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Personnalisée' }));
    // L’explication suit le choix : plus question d’un seul vainqueur par match.
    expect(screen.queryByText(/vainqueur de chaque match/)).toBeNull();
    expect(screen.getByText(/tu composes les phases au moment du tirage/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Créer le tournoi' }));
    await waitFor(() =>
      expect(sent('POST /groups/g1/tournaments')).toMatchObject({ format: 'CUSTOM' }),
    );
  });
});
