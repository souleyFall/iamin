/**
 * Joueurs fictifs (D35) : vraie API, vraie base `…_test`. Ils complètent les places libres au
 * tirage, on gagne d'office contre eux, et un retardataire peut prendre la place de l'un d'eux.
 */
import { buildBracket } from '@iamin/engine';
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
  console.warn('⚠ TEST_DATABASE_URL absent : les tests des joueurs fictifs sont ignorés.');
}

const PASSWORD = randomPassword();

interface Match {
  id: string;
  a: string | null;
  b: string | null;
  winner: string | null;
  status: string;
}
interface View {
  status: string;
  initialPlayers: string[];
  players: { id: string; platoName: string; status: string }[];
  fictitious: string[];
  replaceable: string[];
  walkovers: string[];
  bracket?: { rounds: Match[][] };
  champion?: string | null;
  scores?: Record<string, { a: number; b: number }>;
  schedule?: { rounds: { id: string; a: string; b: string }[][] };
  standings?: { complete: boolean; rows: { playerId: string }[] };
}
interface Detail {
  winner: string | null;
  publicSlug: string;
  registrations: { id: string; platoName: string; status: string; presence: string }[];
}

describe.skipIf(!testDatabaseUrl)('joueurs fictifs (base réelle)', () => {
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

  /** Un groupe, deux admins ; `names` inscrits, les `present` premiers présents, les autres absents. */
  async function ready(opts: {
    names: string[];
    capacity: number;
    format?: string;
    present?: number;
    language?: string;
  }) {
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
      format: opts.format ?? 'ELIMINATION',
      capacity: opts.capacity,
      ...(opts.language ? { language: opts.language } : {}),
    });
    const tourId = (created.body as { id: string }).id;
    const base = `/groups/${group.id}/tournaments/${tourId}`;
    const ids: string[] = [];
    for (const name of opts.names) {
      const r = await admin.request('POST', `${base}/registrations`, { name });
      ids.push((r.body as { id: string }).id);
    }
    await admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const [i, id] of ids.entries()) {
      const presence = i < (opts.present ?? ids.length) ? 'PRESENT' : 'ABSENT';
      await admin.request('PATCH', `${base}/registrations/${id}`, { presence });
    }
    const draw = (fictitious?: number) =>
      admin.request('POST', `${base}/draw`, fictitious === undefined ? {} : { fictitious });
    const view = async () => (await admin.request('GET', `${base}/draw`)).body as View;
    const detail = async () => (await admin.request('GET', base)).body as Detail;
    const win = (code: string, winner: 'a' | 'b' = 'a') =>
      admin.request('PUT', `${base}/matches/${code}/result`, { winner });
    const late = (outId: string, name: string) =>
      admin.request('POST', `${base}/replacements`, { outId, name });
    return { admin, group, tourId, base, ids, draw, view, detail, win, late };
  }

  /** Impose qui tombe sur qui : le tirage est aléatoire, pas les cas à vérifier. */
  async function rig(tourId: string, order: string[]) {
    const bracket = buildBracket(order, 'graine');
    const first = bracket.rounds[0]!;
    first.forEach((m, i) => {
      m.a = { kind: 'player', playerId: order[2 * i]! };
      m.b = { kind: 'player', playerId: order[2 * i + 1]! };
    });
    await t.prisma.tournament.update({
      where: { id: tourId },
      data: { structure: { ...bracket, draw: order } as unknown as Prisma.InputJsonValue },
    });
  }

  const match = (v: View, code: string) => v.bracket!.rounds.flat().find((m) => m.id === code)!;
  const nameIn = (v: View, id: string) => v.players.find((p) => p.id === id)?.platoName;

  describe('au tirage', () => {
    it('complète les places libres, sans compter les fictifs parmi les inscrits', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4 });
      const reply = await r.draw(2);
      expect(reply.status).toBe(201);
      const v = reply.body as View;
      expect(v.initialPlayers).toHaveLength(4);
      expect(v.fictitious).toHaveLength(2);
      expect(v.fictitious.map((id) => nameIn(v, id)).sort()).toEqual(['Fictif 1', 'Fictif 2']);

      expect((await r.detail()).registrations.map((x) => x.platoName)).toEqual(['Ana', 'Bob']);
      const list = (await r.admin.request('GET', `/groups/${r.group.id}/tournaments`)).body as {
        counts: { accepted: number };
      }[];
      expect(list[0]?.counts.accepted).toBe(2);

      const owner = await loggedIn('owner');
      const summary = (await owner.request('GET', '/overview')).body as {
        registrations: { total: number; players: number };
        groups: { registrations: number }[];
      };
      expect(summary.registrations).toMatchObject({ total: 2, players: 2 });
      expect(summary.groups[0]?.registrations).toBe(2);
      const page = (await owner.request('GET', '/overview/tournaments')).body as {
        tournaments: { counts: { accepted: number } }[];
      };
      expect(page.tournaments[0]?.counts.accepted).toBe(2);
    });

    it('nomme les fictifs dans la langue du tournoi', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo'], capacity: 4, language: 'en' });
      const v = (await r.draw(1)).body as View;
      expect(nameIn(v, v.fictitious[0]!)).toBe('Bot 1');
    });

    it('prend la place des absents', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo', 'Dan'], capacity: 4, present: 2 });
      const reply = await r.draw(2);
      expect(reply.status).toBe(201);
      expect((reply.body as View).initialPlayers).toHaveLength(4);
    });

    it('refuse de dépasser les places libres, un nombre faux, ou un seul joueur réel', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo'], capacity: 4 });
      const over = await r.draw(2);
      expect(over.status).toBe(400);
      expect((over.body as { message: string }).message).toMatch(/places libres : 1 au plus/);
      expect((await r.draw(-1)).status).toBe(400);
      expect((await r.draw(1.5)).status).toBe(400);
      expect(await t.prisma.registration.count()).toBe(3);

      await r.admin.request('PATCH', `${r.base}/registrations/${r.ids[0]}`, { presence: 'ABSENT' });
      await r.admin.request('PATCH', `${r.base}/registrations/${r.ids[1]}`, { presence: 'ABSENT' });
      expect((await r.draw(3)).status).toBe(409);
    });
  });

  describe('gagner d’office', () => {
    it('avec autant de fictifs que de réels, chacun en rencontre un dès le premier tour', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4 });
      const v = (await r.draw(2)).body as View;
      for (const m of v.bracket!.rounds[0]!) {
        expect([m.a, m.b].filter((id) => v.fictitious.includes(id!))).toHaveLength(1);
      }
      expect(v.walkovers).toEqual(['R1M1', 'R1M2']);
      expect(match(v, 'R2M1').status).toBe('ready');
    });

    it('en ligue : seul le match entre réels se joue, et il termine le tournoi', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4, format: 'LEAGUE' });
      let v = (await r.draw(2)).body as View;
      const matches = v.schedule!.rounds.flat();
      expect(v.walkovers).toHaveLength(matches.length - 1);
      const real = matches.find((m) => !v.fictitious.includes(m.a) && !v.fictitious.includes(m.b))!;
      const ghost = v.walkovers[0]!;
      const refused = await r.admin.request('PUT', `${r.base}/matches/${ghost}/result`, {
        a: 3,
        b: 0,
      });
      expect(refused.status).toBe(409);
      expect((refused.body as { message: string }).message).toMatch(/gagné d’office/);
      expect((await r.admin.request('DELETE', `${r.base}/matches/${ghost}/result`)).status).toBe(
        404,
      );

      v = (await r.admin.request('PUT', `${r.base}/matches/${real.id}/result`, { a: 2, b: 1 }))
        .body as View;
      expect(v.status).toBe('FINISHED');
      expect(v.standings!.rows.slice(0, 2).map((x) => x.playerId)).toEqual([real.a, real.b]);
      expect((await r.detail()).winner).toBe(nameIn(v, real.a));
      expect(await t.prisma.matchResult.count()).toBe(1);
    });

    it('en élimination : le réel passe, et le champion est un réel', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4 });
      const v = (await r.draw(2)).body as View;
      const [g1, g2] = v.fictitious;
      await rig(r.tourId, [r.ids[0]!, g1!, g2!, r.ids[1]!]);
      let now = await r.view();
      expect(now.walkovers).toEqual(['R1M1', 'R1M2']);
      expect(match(now, 'R2M1')).toMatchObject({ a: r.ids[0], b: r.ids[1], status: 'ready' });
      expect((await r.win('R1M1', 'b')).status).toBe(409);
      now = (await r.win('R2M1', 'b')).body as View;
      expect(now.champion).toBe(r.ids[1]);
      expect(now.status).toBe('FINISHED');
      expect((await r.detail()).winner).toBe('Bob');
      const slug = (await r.detail()).publicSlug;
      const pub = (await client().request('GET', `/public/tournaments/${slug}/view`)).body as View;
      expect(pub.champion).toBe(r.ids[1]);
      expect(pub.walkovers).toEqual(['R1M1', 'R1M2']);
    });

    it('ne laisse pas changer un vainqueur dont la suite, après un passage d’office, est jouée', async () => {
      const names = ['Ana', 'Bob', 'Cleo', 'Dan'];
      const r = await ready({ names, capacity: 8 });
      const v = (await r.draw(4)).body as View;
      const [g1, g2, g3, g4] = v.fictitious as [string, string, string, string];
      const [ana, bob, cleo, dan] = r.ids as [string, string, string, string];
      await rig(r.tourId, [ana, bob, g1, g2, cleo, dan, g3, g4]);
      await r.win('R1M1', 'a'); // Ana, puis d'office contre un fictif au tour 2
      await r.win('R1M3', 'a'); // Cleo, de même
      await r.win('R3M1', 'a'); // la finale Ana - Cleo
      await r.admin.request('DELETE', `${r.base}/matches/R3M1/result`);
      await r.win('R3M1', 'a');
      expect((await r.win('R1M1', 'b')).status).toBe(409);
      expect((await r.admin.request('DELETE', `${r.base}/matches/R1M1/result`)).status).toBe(409);
      expect((await r.win('R1M1', 'a')).status).toBe(200); // même vainqueur
    });
  });

  describe('un retardataire prend la place d’un fictif', () => {
    it('est ajouté par un admin, rend ses matchs jouables, et les inscriptions restent fermées', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4, format: 'LEAGUE' });
      const v = (await r.draw(2)).body as View;
      const out = v.fictitious[0]!;
      expect(v.replaceable.sort()).toEqual([...v.fictitious].sort());

      const reply = await r.late(out, '  Retard_42 ');
      expect(reply.status).toBe(200);
      const after = reply.body as View;
      const added = after.players.find((p) => p.platoName === 'Retard_42')!;
      expect(after.fictitious).toHaveLength(1);
      const matches = after.schedule!.rounds.flat();
      const mine = matches.filter((m) => [m.a, m.b].includes(added.id));
      // Il joue pour de vrai contre les deux réels ; contre l'autre fictif il gagne d'office.
      expect(mine.filter((m) => after.walkovers.includes(m.id))).toHaveLength(1);
      expect((await r.detail()).registrations.map((x) => x.platoName)).toEqual([
        'Ana',
        'Bob',
        'Retard_42',
      ]);
      // La graine et la liste d'origine ne bougent pas : le tirage reste vérifiable.
      expect(after.initialPlayers).toEqual(v.initialPlayers);

      const slug = (await r.detail()).publicSlug;
      const info = await client().request('GET', `/public/tournaments/${slug}`);
      expect(info.body).toMatchObject({ registrationOpen: false });
      const pub = await client().request('POST', `/public/tournaments/${slug}/registrations`, {
        name: 'Autre',
      });
      expect(pub.status).toBe(409);
      const event = await t.prisma.tournamentEvent.findFirstOrThrow({
        where: { type: 'PLAYER_REPLACED' },
      });
      expect(event.payload).toEqual({ outId: out, inId: added.id });
    });

    it('retrouve son inscription restée à valider au lieu de la refuser en doublon', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4 });
      const slug = (await r.detail()).publicSlug;
      await client().request('POST', `/public/tournaments/${slug}/registrations`, { name: 'Lent' });
      const v = (await r.draw(2)).body as View;
      const reply = await r.late(v.replaceable[0]!, 'lent');
      expect(reply.status).toBe(200);
      const rows = await t.prisma.registration.findMany({ where: { platoKey: 'lent' } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ status: 'ACCEPTED', presence: 'PRESENT' });
    });

    it('refuse un joueur déjà dans le tirage, la place d’un réel, ou un admin sans la main', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], capacity: 4 });
      const v = (await r.draw(2)).body as View;
      const ghost = v.replaceable[0]!;
      expect((await r.late(ghost, 'ANA')).status).toBe(409);
      expect((await r.late(r.ids[0]!, 'Nouveau')).status).toBe(400);
      expect((await r.late(ghost, '   ')).status).toBe(400);
      const adam = await loggedIn('adam');
      const other = await adam.request('POST', `${r.base}/replacements`, {
        outId: ghost,
        name: 'Nouveau',
      });
      expect(other.status).toBe(403);
      expect(await t.prisma.registration.count()).toBe(4);
    });

    it('ne prend plus la place d’un fictif dont l’adversaire a déjà joué la suite', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo', 'Dan'], capacity: 8 });
      const v = (await r.draw(4)).body as View;
      const [g1, g2, g3, g4] = v.fictitious as [string, string, string, string];
      const [ana, bob, cleo, dan] = r.ids as [string, string, string, string];
      // Ana passe d'office contre g1, puis joue le vainqueur de Bob - Cleo.
      await rig(r.tourId, [ana, g1, bob, cleo, g2, g3, g4, dan]);
      await r.win('R1M2', 'a');
      await r.win('R2M1', 'a');
      const now = await r.view();
      expect(now.replaceable).not.toContain(g1);
      expect(now.replaceable).toEqual(expect.arrayContaining([g2, g3, g4]));
      const refused = await r.late(g1, 'Tard');
      expect(refused.status).toBe(409);
      expect((refused.body as { message: string }).message).toMatch(/ne peut plus être remplacé/);
      expect(await t.prisma.registration.count({ where: { platoKey: 'tard' } })).toBe(0);

      // g4 était l'adversaire d'office de Dan : le retardataire le rencontre pour de vrai.
      const after = (await r.late(g4, 'Tard')).body as View;
      expect(match(after, 'R1M4')).toMatchObject({ b: dan, status: 'ready' });
    });

    it('un joueur de la liste d’attente peut aussi prendre la place d’un fictif', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo'], capacity: 4 });
      const v = (await r.draw(1)).body as View;
      const waiting = await t.prisma.registration.create({
        data: { tournamentId: r.tourId, platoName: 'File', platoKey: 'file', status: 'WAITLIST' },
      });
      const reply = await r.admin.request('POST', `${r.base}/replacements`, {
        outId: v.replaceable[0],
        inId: waiting.id,
      });
      expect(reply.status).toBe(200);
      expect((reply.body as View).fictitious).toEqual([]);
    });
  });
});
