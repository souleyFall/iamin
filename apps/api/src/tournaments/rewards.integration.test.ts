/**
 * Tests d'intégration des récompenses (D44) : barème réglé à la création, modifiable avant le
 * tirage, récompenses dues à la fin du tournoi. Vraie API, vraie base `…_test`.
 */
import { GroupRole, Role } from '@prisma/client';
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
  console.warn(
    '⚠ TEST_DATABASE_URL absent : les tests d’intégration des récompenses sont ignorés.',
  );
}

const PASSWORD = randomPassword();

interface Award {
  place: number;
  playerId: string;
  currency: string;
  amount: number;
}
interface View {
  status: string;
  rewards: { place: number; currency: string; amount: number }[];
  awards: Award[];
  podium?: { first: string | null; second: string | null; third: string | null };
  players: { id: string; platoName: string }[];
  fictitious: string[];
}

const BAREME = [
  { place: 1, currency: 'PIPS', amount: 100 },
  { place: 2, currency: 'PIPS', amount: 60 },
  { place: 3, currency: 'COINS', amount: 20 },
];

describe.skipIf(!testDatabaseUrl)('récompenses (base réelle)', () => {
  let t: TestApp;
  let groupId: string;
  let admin: Client;

  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    const user = await createUser(t.prisma, {
      username: 'alice',
      password: PASSWORD,
      role: Role.MEMBER,
    });
    const group = await t.prisma.group.create({ data: { name: 'Groupe' } });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: user.id, role: GroupRole.SUPER_ADMIN },
    });
    groupId = group.id;
    admin = new Client(t.url);
    expect((await admin.login('alice', PASSWORD)).status).toBe(200);
  });

  const create = (body: Record<string, unknown>) =>
    admin.request('POST', `/groups/${groupId}/tournaments`, {
      name: 'Coupe',
      format: 'ELIMINATION',
      capacity: 4,
      ...body,
    });

  /** Tournoi tiré : `count` joueurs inscrits et présents, `fictitious` fictifs en plus. */
  async function drawn(body: Record<string, unknown>, count = 4, fictitious = 0) {
    const created = await create(body);
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;
    const base = `/groups/${groupId}/tournaments/${id}`;
    const ids: string[] = [];
    for (let i = 1; i <= count; i++) {
      const r = await admin.request('POST', `${base}/registrations`, { name: `Joueur${i}` });
      ids.push((r.body as { id: string }).id);
    }
    await admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const rid of ids) {
      await admin.request('PATCH', `${base}/registrations/${rid}`, { presence: 'PRESENT' });
    }
    const draw = await admin.request('POST', `${base}/draw`, fictitious ? { fictitious } : {});
    expect(draw.status).toBe(201);
    return { id, base };
  }
  const view = async (base: string) => (await admin.request('GET', `${base}/draw`)).body as View;
  const put = (base: string, code: string, body: unknown) =>
    admin.request('PUT', `${base}/matches/${code}/result`, body);

  describe('barème à la création et avant le tirage', () => {
    it('vaut vide par défaut, et se garde tel que saisi', async () => {
      expect(((await create({})).body as { rewards: unknown[] }).rewards).toEqual([]);
      const r = await create({ thirdPlace: true, rewards: BAREME });
      expect(r.status).toBe(201);
      expect((r.body as { rewards: unknown }).rewards).toEqual(BAREME);
    });

    it('refuse (400) un barème hors des places du format', async () => {
      // Sans match pour la 3e place, pas de 3e : les deux perdants seraient ex æquo.
      expect((await create({ rewards: BAREME })).status).toBe(400);
      expect((await create({ thirdPlace: true, rewards: [...BAREME, ...BAREME] })).status).toBe(
        400,
      );
      expect((await create({ format: 'CUSTOM', rewards: [BAREME[0]] })).status).toBe(400);
      // Une ligue récompense tout son classement : 3 places sur 4.
      expect((await create({ format: 'LEAGUE', rewards: BAREME })).status).toBe(201);
      expect((await create({ format: 'LEAGUE', capacity: 2, rewards: BAREME })).status).toBe(400);
    });

    it('refuse (400) une place manquante, un doublon, un montant ou une monnaie invalides', async () => {
      const bad = (rewards: unknown) => create({ thirdPlace: true, rewards });
      expect((await bad([{ place: 2, currency: 'PIPS', amount: 5 }])).status).toBe(400);
      expect((await bad([BAREME[0], BAREME[0]])).status).toBe(400);
      expect((await bad([{ place: 1, currency: 'PIPS', amount: 0 }])).status).toBe(400);
      expect((await bad([{ place: 1, currency: 'PIPS', amount: 2.5 }])).status).toBe(400);
      expect((await bad([{ place: 1, currency: 'PIPS', amount: 99_999_999 }])).status).toBe(400);
      expect((await bad([{ place: 1, currency: 'EUR', amount: 5 }])).status).toBe(400);
      expect((await bad([{ place: 1, currency: 'PIPS', amount: 5, extra: 1 }])).status).toBe(400);
    });

    it('se modifie avant le tirage et contrôle l’état obtenu', async () => {
      const id = ((await create({ capacity: 8 })).body as { id: string }).id;
      const base = `/groups/${groupId}/tournaments/${id}`;
      expect((await admin.request('PATCH', base, { rewards: BAREME })).status).toBe(400);
      const both = await admin.request('PATCH', base, { thirdPlace: true, rewards: BAREME });
      expect(both.status).toBe(200);
      expect((both.body as { rewards: unknown }).rewards).toEqual(BAREME);
      // Éteindre la 3e place sans retirer sa récompense : refusé.
      expect((await admin.request('PATCH', base, { thirdPlace: false })).status).toBe(400);
      const trimmed = await admin.request('PATCH', base, {
        thirdPlace: false,
        rewards: [BAREME[0], BAREME[1]],
      });
      expect(trimmed.status).toBe(200);
      expect((await admin.request('PATCH', base, { rewards: [] })).status).toBe(200);
    });

    it('est figé après le tirage (409)', async () => {
      const { base } = await drawn({ rewards: [BAREME[0]] });
      expect((await admin.request('PATCH', base, { rewards: [] })).status).toBe(409);
    });
  });

  describe('récompenses dues', () => {
    it('élimination avec 3e place : une récompense par place, quand le tournoi est terminé', async () => {
      const { base } = await drawn({
        thirdPlace: true,
        rewards: [...BAREME, { place: 4, currency: 'COINS', amount: 5 }],
      });
      expect((await view(base)).awards).toEqual([]);
      await put(base, 'R1M1', { winner: 'a' });
      await put(base, 'R1M2', { winner: 'a' });
      await put(base, 'R2M1', { winner: 'a' });
      // La finale est jouée mais pas le match pour la 3e place : rien n'est dû.
      expect((await view(base)).awards).toEqual([]);
      await put(base, 'THIRD', { winner: 'a' });
      const v = await view(base);
      expect(v.status).toBe('FINISHED');
      expect(v.awards.map((a) => [a.place, a.currency, a.amount])).toEqual([
        [1, 'PIPS', 100],
        [2, 'PIPS', 60],
        [3, 'COINS', 20],
        [4, 'COINS', 5],
      ]);
      expect(v.awards[0]?.playerId).toBe(v.podium?.first);
      expect(v.awards[1]?.playerId).toBe(v.podium?.second);
      expect(v.awards[2]?.playerId).toBe(v.podium?.third);
      expect(new Set(v.awards.map((a) => a.playerId)).size).toBe(4);
    });

    it('sans 3e place : 1er et 2e, dès la finale', async () => {
      const { base } = await drawn({ rewards: [BAREME[0], BAREME[1]] });
      await put(base, 'R1M1', { winner: 'a' });
      await put(base, 'R1M2', { winner: 'a' });
      await put(base, 'R2M1', { winner: 'b' });
      expect((await view(base)).awards.map((a) => a.place)).toEqual([1, 2]);
    });

    it('annuler la finale retire les récompenses', async () => {
      const { base } = await drawn({ rewards: [BAREME[0]] });
      await put(base, 'R1M1', { winner: 'a' });
      await put(base, 'R1M2', { winner: 'a' });
      await put(base, 'R2M1', { winner: 'a' });
      expect((await view(base)).awards).toHaveLength(1);
      await admin.request('DELETE', `${base}/matches/R2M1/result`);
      expect((await view(base)).awards).toEqual([]);
    });

    it('un fictif ne reçoit jamais rien : sa place reste sans récompense', async () => {
      // 2 réels et 2 fictifs : le 3e est un fictif (match pour la 3e place d'office).
      const { base } = await drawn({ thirdPlace: true, rewards: BAREME }, 2, 2);
      await put(base, 'R2M1', { winner: 'a' });
      const v = await view(base);
      expect(v.status).toBe('FINISHED');
      expect(v.awards.map((a) => a.place)).toEqual([1, 2]);
      for (const a of v.awards) expect(v.fictitious).not.toContain(a.playerId);
    });

    it('ligue : le classement final, pas avant', async () => {
      const { base } = await drawn({ format: 'LEAGUE', capacity: 3, rewards: BAREME }, 3);
      let v = await view(base);
      expect(v.awards).toEqual([]);
      const league = (await admin.request('GET', `${base}/draw`)).body as {
        schedule: { rounds: { id: string }[][] };
      };
      const codes = league.schedule.rounds.flat().map((m) => m.id);
      for (const code of codes.slice(0, -1)) await put(base, code, { a: 2, b: 0 });
      expect((await view(base)).awards).toEqual([]);
      await put(base, codes.at(-1)!, { a: 2, b: 0 });
      v = await view(base);
      expect(v.status).toBe('FINISHED');
      expect(v.awards.map((a) => a.place)).toEqual([1, 2, 3]);
    });

    it('la page publique les montre', async () => {
      const { id, base } = await drawn({ rewards: [BAREME[0]] });
      await put(base, 'R1M1', { winner: 'a' });
      await put(base, 'R1M2', { winner: 'a' });
      await put(base, 'R2M1', { winner: 'a' });
      const slug = (await t.prisma.tournament.findUniqueOrThrow({ where: { id } })).publicSlug;
      const pub = (await new Client(t.url).request('GET', `/public/tournaments/${slug}/view`))
        .body as View;
      expect(pub.rewards).toEqual([BAREME[0]]);
      expect(pub.awards).toHaveLength(1);
    });
  });
});
