/**
 * Élimination directe personnalisée (D36) : vraie API, vraie base `…_test`. L'admin compose les
 * phases au tirage ; les matchs se jouent à 2 ou à 3, et on désigne les qualifiés, sans score.
 */
import {
  type Composition,
  drawPhases,
  type PhaseDraw,
  type ResolvedPhaseMatch,
} from '@iamin/engine';
import { GroupRole, type Prisma, Role } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Client,
  createUser,
  randomPassword,
  resetDatabase,
  startApp,
  testDatabaseUrl,
  type TestApp,
} from '../auth/test-harness';

if (!testDatabaseUrl) {
  console.warn('⚠ TEST_DATABASE_URL absent : les tests des phases sont ignorés.');
}

const PASSWORD = randomPassword();

const duel = { size: 2, qualifiers: 1 } as const;
const trio2 = { size: 3, qualifiers: 2 } as const;
/** L'exemple de la conception, à 7 joueurs. */
const SEVEN: Composition = [[trio2, duel, duel], [duel, duel], [duel]];
const NAMES = ['Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Fay', 'Gus'];

interface View {
  format: string;
  status: string;
  seed: string;
  initialPlayers: string[];
  players: { id: string; platoName: string; status: string }[];
  fictitious: string[];
  replaceable: string[];
  walkovers: string[];
  versions?: Record<string, number>;
  phases: ResolvedPhaseMatch[][];
  champion: string | null;
  recomposableFrom?: number | null;
  revision?: number;
}
interface Detail {
  format: string;
  status: string;
  winner: string | null;
  publicSlug: string;
  registrations: { id: string; platoName: string; status: string; presence: string }[];
}
interface Reply {
  message: string;
}

describe.skipIf(!testDatabaseUrl)('élimination personnalisée (base réelle)', () => {
  let t: TestApp;
  const client = () => new Client(t.url);

  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });

  const loggedIn = async (username: string) => {
    const c = client();
    expect((await c.login(username, PASSWORD)).status).toBe(200);
    return c;
  };

  /** Un groupe, deux admins, des joueurs inscrits et présents, pointage ouvert. */
  async function ready(opts: { names?: string[]; capacity?: number; format?: string } = {}) {
    const names = opts.names ?? NAMES;
    await createUser(t.prisma, {
      username: 'owner',
      password: PASSWORD,
      role: Role.PLATFORM_OWNER,
    });
    const group = await t.prisma.group.create({ data: { name: 'Groupe' } });
    for (const username of ['alice', 'adam']) {
      const user = await createUser(t.prisma, { username, password: PASSWORD, role: Role.MEMBER });
      await t.prisma.groupMember.create({
        data: { groupId: group.id, userId: user.id, role: GroupRole.ADMIN },
      });
    }
    const admin = await loggedIn('alice');
    const created = await admin.request('POST', `/groups/${group.id}/tournaments`, {
      name: 'Tournoi',
      format: opts.format ?? 'CUSTOM',
      capacity: opts.capacity ?? Math.max(2, names.length),
    });
    expect(created.status).toBe(201);
    const tourId = (created.body as { id: string }).id;
    const base = `/groups/${group.id}/tournaments/${tourId}`;
    const ids: string[] = [];
    for (const name of names) {
      const r = await admin.request('POST', `${base}/registrations`, { name });
      ids.push((r.body as { id: string }).id);
    }
    await admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const id of ids) {
      await admin.request('PATCH', `${base}/registrations/${id}`, { presence: 'PRESENT' });
    }
    const draw = (body: unknown = { composition: SEVEN }) =>
      admin.request('POST', `${base}/draw`, body);
    const view = async () => (await admin.request('GET', `${base}/draw`)).body as View;
    const detail = async () => (await admin.request('GET', base)).body as Detail;
    return { admin, group, tourId, base, ids, draw, view, detail };
  }

  /** Impose qui tombe sur qui en phase 1 : le tirage est aléatoire, pas les cas à vérifier. */
  async function rig(tourId: string, order: string[]) {
    const row = await t.prisma.tournament.findUniqueOrThrow({ where: { id: tourId } });
    const structure = row.structure as unknown as PhaseDraw;
    let i = 0;
    for (const m of structure.phases[0]!) {
      m.slots = m.slots.map(() => ({ kind: 'player' as const, playerId: order[i++]! }));
    }
    structure.draw = order;
    await t.prisma.tournament.update({
      where: { id: tourId },
      data: { structure: structure as unknown as Prisma.InputJsonValue },
    });
  }

  describe('au tirage', () => {
    it('suit la composition demandée, et se rejoue avec la graine publiée', async () => {
      const r = await ready();
      const reply = await r.draw();
      expect(reply.status).toBe(201);
      const v = reply.body as View;
      expect(v.format).toBe('CUSTOM');
      expect(v.status).toBe('STARTED');
      expect(v.phases.map((p) => p.map((m) => [m.slots.length, m.qualifiers]))).toEqual([
        [
          [3, 2],
          [2, 1],
          [2, 1],
        ],
        [
          [2, 1],
          [2, 1],
        ],
        [[2, 1]],
      ]);
      expect(v.champion).toBeNull();
      expect(v.recomposableFrom).toBe(2);
      const again = drawPhases(v.initialPlayers, v.seed, SEVEN);
      expect(v.phases[0]!.map((m) => m.slots.map((s) => s.playerId))).toEqual(
        again.phases[0]!.map((m) => m.slots.map((s) => (s.kind === 'player' ? s.playerId : null))),
      );
      expect(await r.view()).toMatchObject({ phases: v.phases, versions: {} });
    });

    it('refuse sans composition, ou avec une composition pour un autre nombre', async () => {
      const r = await ready();
      const none = await r.draw({});
      expect(none.status).toBe(400);
      expect((none.body as Reply).message).toBe('Composez les phases avant le tirage');
      const wrong = await r.draw({ composition: [[duel, duel], [duel]] });
      expect(wrong.status).toBe(400);
      expect((wrong.body as Reply).message).toMatch(/Phase 1 : .*7 joueurs, pas 4/);
      expect((await r.draw({ composition: [[{ size: 4, qualifiers: 1 }]] })).status).toBe(400);
      expect((await r.draw({ composition: [] })).status).toBe(400);
      const english = await r.admin.request(
        'POST',
        `${r.base}/draw`,
        { composition: [[duel]] },
        {
          headers: { 'accept-language': 'en' },
        },
      );
      expect((english.body as Reply).message).toMatch(/Phase 1: the matches must seat 7 players/);
      expect(await t.prisma.registration.count()).toBe(7);
      expect((await r.detail()).status).toBe('CHECK_IN');
    });

    it('complète avec des fictifs comptés dans la composition', async () => {
      const r = await ready({ names: NAMES.slice(0, 5), capacity: 7 });
      expect((await r.draw({ composition: SEVEN })).status).toBe(400);
      expect(await t.prisma.registration.count()).toBe(5);
      const v = (await r.draw({ composition: SEVEN, fictitious: 2 })).body as View;
      expect(v.fictitious).toHaveLength(2);
      expect(v.replaceable.sort()).toEqual([...v.fictitious].sort());
    });

    it('refuse une composition sur une élimination classique', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], format: 'ELIMINATION' });
      const reply = await r.draw({ composition: [[duel]] });
      expect(reply.status).toBe(400);
      expect((reply.body as Reply).message).toBe(
        'La composition des phases ne concerne que l’élimination personnalisée',
      );
    });

    it('reste réservé à l’admin qui a la main, dans son groupe', async () => {
      const r = await ready();
      const adam = await loggedIn('adam');
      expect((await adam.request('POST', `${r.base}/draw`, { composition: SEVEN })).status).toBe(
        403,
      );
      const owner = await loggedIn('owner');
      expect((await owner.request('GET', `${r.base}/draw`)).status).toBe(404);
      const other = await t.prisma.group.create({ data: { name: 'Autre' } });
      const elsewhere = `/groups/${other.id}/tournaments/${r.tourId}/draw`;
      expect((await r.admin.request('GET', elsewhere)).status).toBe(404);
    });

    it('montre le parcours au public, sans versions ni droit de modifier', async () => {
      const r = await ready();
      await r.draw();
      const slug = (await r.detail()).publicSlug;
      const pub = (await client().request('GET', `/public/tournaments/${slug}/view`)).body as View;
      expect(pub.phases).toHaveLength(3);
      expect(pub).not.toHaveProperty('versions');
      expect(pub).not.toHaveProperty('recomposableFrom');
      expect(pub.replaceable).toEqual([]);
    });
  });

  describe('format', () => {
    it('passe de classique à personnalisée tant que le tirage n’est pas fait', async () => {
      const r = await ready({ format: 'ELIMINATION' });
      expect((await r.admin.request('PATCH', r.base, { format: 'CUSTOM' })).status).toBe(200);
      expect((await r.detail()).format).toBe('CUSTOM');
      expect((await r.admin.request('PATCH', r.base, { format: 'LEAGUE' })).status).toBe(400);
      expect((await r.draw()).status).toBe(201);
      const late = await r.admin.request('PATCH', r.base, { format: 'ELIMINATION' });
      expect(late.status).toBe(409);
      expect((late.body as Reply).message).toBe('Le tirage est fait : le format est figé');
    });

    it('ne change pas le format d’une ligue', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], format: 'LEAGUE' });
      const reply = await r.admin.request('PATCH', r.base, { format: 'CUSTOM' });
      expect(reply.status).toBe(400);
      expect((reply.body as Reply).message).toBe('Le format d’une ligue ne change pas');
    });
  });

  // Les tâches suivantes complètent ce fichier : `rig` sert aux résultats.
  void rig;
});
