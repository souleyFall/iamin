// @vitest-environment node
import { defaultComposition } from '@iamin/engine';
import { describe, expect, it } from 'vitest';
import type {
  DrawView,
  Journal,
  PublicView,
  Tournament,
  TournamentSummary,
} from '../src/api/types';
import { isBracketView, isLeagueView, isPhasesView } from '../src/api/types';
import { seedDemo } from './seed';
import { createDemoServer, GROUP_ID } from './server';

const base = `/groups/${GROUP_ID}/tournaments`;

function setup(storage = new Map<string, string>()) {
  const store = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
  };
  const server = createDemoServer(store);
  function call<T>(method: string, path: string, body?: unknown, token?: string): T {
    const r = server(method, path, body, token);
    if (r.status >= 400) throw new Error(`${r.status} ${(r.body as { message: string }).message}`);
    return r.body as T;
  }
  return { server, call, store };
}

type Call = ReturnType<typeof setup>['call'];

function ready(call: Call, format: string, count: number, capacity = count) {
  const t = call<Tournament>('POST', base, { name: 'Essai', format, capacity });
  const path = `${base}/${t.id}`;
  for (let i = 1; i <= count; i++) call('POST', `${path}/registrations`, { name: `joueur${i}` });
  call('PATCH', path, { status: 'CHECK_IN' });
  for (const r of call<Tournament>('GET', path).registrations) {
    if (r.status === 'ACCEPTED') {
      call('PATCH', `${path}/registrations/${r.id}`, { presence: 'PRESENT' });
    }
  }
  return path;
}

function playAll(call: Call, path: string) {
  for (let guard = 0; guard < 200; guard++) {
    const v = call<DrawView>('GET', `${path}/draw`);
    if (v.status === 'FINISHED') return;
    if (isPhasesView(v)) {
      const m = v.phases.flat().find((x) => x.status === 'ready')!;
      const qualified = m.slots.slice(0, m.qualifiers).map((s) => s.playerId);
      call('PUT', `${path}/matches/${m.id}/result`, { qualified });
    } else if (isBracketView(v)) {
      const m = v.bracket.rounds.flat().find((x) => x.a && x.b && !x.winner)!;
      call('PUT', `${path}/matches/${m.id}/result`, { winner: 'a' });
    } else if (isLeagueView(v)) {
      const m = v.schedule.rounds.flat().find((x) => !(x.id in v.scores))!;
      call('PUT', `${path}/matches/${m.id}/result`, { a: 2, b: 1 });
    }
  }
}

describe('serveur de la démo', () => {
  it.each([
    ['ELIMINATION', 4, undefined],
    ['CUSTOM', 9, defaultComposition(9)],
    ['LEAGUE', 5, undefined],
  ])('mène un tournoi %s jusqu’au vainqueur', (format, count, composition) => {
    const { call } = setup();
    const path = ready(call, format, count);
    call('POST', `${path}/draw`, { composition });
    playAll(call, path);
    const t = call<Tournament>('GET', path);
    expect(t.status).toBe('FINISHED');
    expect(t.winner).toMatch(/^joueur/);
    const journal = call<Journal>('GET', `${path}/events?limit=100`);
    expect(journal.events.map((e) => e.type)).toContain('DRAW_DONE');
    expect(Object.values(journal.refs.players)).toContain('joueur1');
  });

  it('inscrit par le lien, met en attente puis promeut', () => {
    const { call, server } = setup();
    const t = call<Tournament>('POST', base, { name: 'Lien', format: 'ELIMINATION', capacity: 2 });
    const path = `${base}/${t.id}`;
    call('POST', `${path}/registrations`, { name: 'alpha' });
    call('POST', `${path}/registrations`, { name: 'beta' });
    const { token } = call<{ token: string }>(
      'POST',
      `/public/tournaments/${t.publicSlug}/registrations`,
      { name: 'gamma' },
    );
    const pending = call<Tournament>('GET', path).registrations.find(
      (r) => r.platoName === 'gamma',
    )!;
    expect(pending.status).toBe('PENDING');
    call('POST', `${path}/registrations/${pending.id}/accept`);
    expect(call('GET', '/public/registration', undefined, token)).toMatchObject({
      status: 'WAITLIST',
      waitlistPosition: 1,
    });
    const first = call<Tournament>('GET', path).registrations[0]!;
    call('DELETE', `${path}/registrations/${first.id}`);
    expect(call('GET', '/public/registration', undefined, token)).toMatchObject({
      status: 'ACCEPTED',
    });
    expect(call<PublicView>('GET', `/public/tournaments/${t.publicSlug}/view`).drawn).toBe(false);
    expect(server('POST', `${path}/registrations`, { name: 'BETA' }).status).toBe(409);
  });

  it('le match pour la 3e place termine le tournoi avec un podium complet', () => {
    const { server, call } = setup();
    const t = call<Tournament>('POST', base, {
      name: 'Avec 3e place',
      format: 'ELIMINATION',
      capacity: 4,
      thirdPlace: true,
    });
    expect(t.thirdPlace).toBe(true);
    const path = ready(call, 'ELIMINATION', 4);
    call('PATCH', path, { thirdPlace: true });
    call('POST', `${path}/draw`, {});
    const play = (code: string) => call('PUT', `${path}/matches/${code}/result`, { winner: 'a' });
    expect(server('PUT', `${path}/matches/THIRD/result`, { winner: 'a' }).status).toBe(409);
    play('R1M1');
    play('R1M2');
    play('R2M1');
    // La finale est jouée mais pas le match pour la 3e place : le tournoi continue.
    expect(call<Tournament>('GET', path).status).toBe('STARTED');
    play('THIRD');
    expect(call<Tournament>('GET', path).status).toBe('FINISHED');
    const view = call<DrawView>('GET', `${path}/draw`);
    if (!isBracketView(view)) throw new Error('tableau attendu');
    expect(Object.values(view.podium).every((id) => id !== null)).toBe(true);
    expect(new Set(Object.values(view.podium)).size).toBe(3);
    // Mêmes refus que l'API : pas de 3e place en ligue, ni sous 4 places.
    expect(
      server('POST', base, { name: 'Ligue', format: 'LEAGUE', capacity: 4, thirdPlace: true })
        .status,
    ).toBe(400);
    expect(
      server('POST', base, { name: 'Duel', format: 'ELIMINATION', capacity: 2, thirdPlace: true })
        .status,
    ).toBe(400);
  });

  it('les récompenses : mêmes refus que l’API, dues à la fin, jamais avant', () => {
    const { server, call } = setup();
    const bareme = [
      { place: 1, currency: 'PIPS', amount: 100 },
      { place: 2, currency: 'COINS', amount: 20 },
    ];
    const make = (body: object) =>
      server('POST', base, { name: 'Prix', format: 'ELIMINATION', capacity: 4, ...body });
    // Pas de 3e place : seuls le 1er et le 2e se récompensent.
    expect(make({ rewards: [...bareme, { place: 3, currency: 'PIPS', amount: 1 }] }).status).toBe(
      400,
    );
    expect(
      make({ thirdPlace: true, rewards: [{ place: 2, currency: 'PIPS', amount: 1 }] }).status,
    ).toBe(400);
    expect(make({ rewards: [{ place: 1, currency: 'EUR', amount: 1 }] }).status).toBe(400);
    expect(make({ rewards: [{ place: 1, currency: 'PIPS', amount: 0 }] }).status).toBe(400);

    const t = call<Tournament>('POST', base, {
      name: 'Prix',
      format: 'ELIMINATION',
      capacity: 4,
      rewards: bareme,
    });
    expect(t.rewards).toEqual(bareme);
    const path = ready(call, 'ELIMINATION', 4);
    call('PATCH', path, { rewards: bareme });
    call('POST', `${path}/draw`, {});
    expect(server('PATCH', path, { rewards: [] }).status).toBe(409);
    const view = () => call<DrawView>('GET', `${path}/draw`);
    expect(view().awards).toEqual([]);
    playAll(call, path);
    const done = view();
    expect(call<Tournament>('GET', path).status).toBe('FINISHED');
    expect(done.awards.map((a) => [a.place, a.currency, a.amount])).toEqual([
      [1, 'PIPS', 100],
      [2, 'COINS', 20],
    ]);
  });

  it('refuse les tailles impossibles et les écrans hors démo', () => {
    const { server, call } = setup();
    expect(server('POST', base, { name: 'Six', format: 'ELIMINATION', capacity: 6 }).status).toBe(
      400,
    );
    const path = ready(call, 'CUSTOM', 7, 8);
    expect(server('POST', `${path}/draw`, { composition: defaultComposition(8) }).status).toBe(400);
    call('POST', `${path}/draw`, { composition: defaultComposition(8), fictitious: 1 });
    expect(server('GET', '/overview').body).toMatchObject({
      message: 'Pas disponible dans la démo.',
    });
  });

  it('garde son état d’une page à l’autre et part avec des exemples', () => {
    const storage = new Map<string, string>();
    const first = setup(storage);
    seedDemo(first.server);
    const list = setup(storage).call<TournamentSummary[]>('GET', base);
    expect(list.map((t) => t.status).sort()).toEqual([
      'CHECK_IN',
      'FINISHED',
      'REGISTRATION',
      'STARTED',
    ]);
  });
});
