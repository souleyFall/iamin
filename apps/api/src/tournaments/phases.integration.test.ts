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
import { ghostKey, ghostName } from './ghosts';
import { RetentionService } from '../retention/retention.service';

if (!testDatabaseUrl) {
  console.warn('⚠ TEST_DATABASE_URL absent : les tests des phases sont ignorés.');
}

const PASSWORD = randomPassword();

const duel = { size: 2, qualifiers: 1 } as const;
const trio2 = { size: 3, qualifiers: 2 } as const;
/**
 * Un parcours mélangé à 7, comme les tirages d'avant D38 : on ne peut plus le tirer, mais ceux qui
 * l'ont été doivent se jouer comme avant. `ready().draw` l'écrit donc directement en base.
 */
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
    const draw = async (body: unknown = { composition: SEVEN }) => {
      const asked = body as { composition?: Composition; fictitious?: number };
      if (asked.composition !== SEVEN) return admin.request('POST', `${base}/draw`, body);
      await oldDraw(tourId, ids, asked.fictitious ?? 0);
      return { status: 201, body: (await admin.request('GET', `${base}/draw`)).body };
    };
    const view = async () => (await admin.request('GET', `${base}/draw`)).body as View;
    const detail = async () => (await admin.request('GET', base)).body as Detail;
    return { admin, group, tourId, base, ids, draw, view, detail };
  }

  async function oldDraw(tourId: string, present: string[], fictitious: number) {
    const bots: string[] = [];
    for (let n = 1; n <= fictitious; n++) {
      const ghost = await t.prisma.registration.create({
        data: {
          tournamentId: tourId,
          platoName: ghostName('fr', n),
          platoKey: ghostKey(n),
          status: 'ACCEPTED',
          presence: 'PRESENT',
          fictitious: true,
        },
      });
      bots.push(ghost.id);
    }
    const players = [...present, ...bots].sort();
    const structure = drawPhases(players, 'graine', SEVEN, {
      fictitious: (id) => bots.includes(id),
    });
    await t.prisma.tournament.update({
      where: { id: tourId },
      data: {
        status: 'STARTED',
        drawSeed: 'graine',
        drawPlayers: players,
        structure: structure as unknown as Prisma.InputJsonValue,
        drawnAt: new Date(),
      },
    });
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
      const r = await ready({ names: NAMES.slice(0, 6) });
      const six: Composition = [[duel, duel, duel], [{ size: 3, qualifiers: 1 }]];
      const reply = await r.draw({ composition: six });
      expect(reply.status).toBe(201);
      const v = reply.body as View;
      expect(v.format).toBe('CUSTOM');
      expect(v.status).toBe('STARTED');
      expect(v.phases.map((p) => p.map((m) => [m.slots.length, m.qualifiers]))).toEqual([
        [
          [2, 1],
          [2, 1],
          [2, 1],
        ],
        [[3, 1]],
      ]);
      expect(v.champion).toBeNull();
      expect(v.recomposableFrom).toBe(2);
      const again = drawPhases(v.initialPlayers, v.seed, six);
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
      const r = await ready({ names: NAMES.slice(0, 5), capacity: 8 });
      const eight: Composition = [[duel, duel, duel, duel], [duel, duel], [duel]];
      expect((await r.draw({ composition: eight })).status).toBe(400);
      expect(await t.prisma.registration.count()).toBe(5);
      const v = (await r.draw({ composition: eight, fictitious: 3 })).body as View;
      expect(v.fictitious).toHaveLength(3);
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
      const r = await ready();
      expect((await r.admin.request('PATCH', r.base, { format: 'ELIMINATION' })).status).toBe(200);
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

  type Ready = Awaited<ReturnType<typeof ready>>;
  const match = (v: View, code: string) => v.phases.flat().find((m) => m.id === code)!;
  const seated = (v: View, code: string) => match(v, code).slots.map((x) => x.playerId);

  /** Tirage à 7 avec des affrontements choisis : Ana, Bob, Cleo | Dan, Eve | Fay, Gus. */
  async function drawn(r: Ready) {
    expect((await r.draw()).status).toBe(201);
    await rig(r.tourId, r.ids);
    const [ana, bob, cleo, dan, eve, fay, gus] = r.ids as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    return { ana, bob, cleo, dan, eve, fay, gus };
  }

  const put = (r: Ready, code: string, body: unknown) =>
    r.admin.request('PUT', `${r.base}/matches/${code}/result`, body);
  const pick = (r: Ready, code: string, ...qualified: string[]) => put(r, code, { qualified });
  const undo = (r: Ready, code: string) =>
    r.admin.request('DELETE', `${r.base}/matches/${code}/result`);

  describe('résultats', () => {
    it('mène jusqu’au vainqueur, affiché partout, et l’annulation rouvre le tournoi', async () => {
      const r = await ready();
      const p = await drawn(r);
      expect((await pick(r, 'P1M1', p.cleo, p.ana)).status).toBe(200);
      await pick(r, 'P1M2', p.dan);
      let v = (await pick(r, 'P1M3', p.fay)).body as View;
      expect(match(v, 'P1M1').qualified).toEqual([p.ana, p.cleo]);
      expect(v.versions).toEqual({ P1M1: 1, P1M2: 1, P1M3: 1 });
      for (const code of ['P2M1', 'P2M2']) {
        v = (await pick(r, code, seated(v, code)[0]!)).body as View;
      }
      v = (await pick(r, 'P3M1', seated(v, 'P3M1')[0]!)).body as View;
      expect(v.status).toBe('FINISHED');
      const champion = v.players.find((x) => x.id === v.champion)!.platoName;
      expect((await r.detail()).winner).toBe(champion);
      const list = (await r.admin.request('GET', `/groups/${r.group.id}/tournaments`)).body as {
        winner: string | null;
      }[];
      expect(list[0]?.winner).toBe(champion);
      const owner = await loggedIn('owner');
      const page = (await owner.request('GET', '/overview/tournaments')).body as {
        tournaments: { winner: string | null }[];
      };
      expect(page.tournaments[0]?.winner).toBe(champion);

      v = (await undo(r, 'P3M1')).body as View;
      expect(v.status).toBe('STARTED');
      expect(v.champion).toBeNull();
      expect((await r.detail()).winner).toBeNull();
      const event = await t.prisma.tournamentEvent.findFirstOrThrow({
        where: { type: 'RESULT_SET' },
        orderBy: { createdAt: 'asc' },
      });
      expect(event.payload).toEqual({
        code: 'P1M1',
        qualified: [p.cleo, p.ana],
        forfeits: [],
        version: 1,
      });
    });

    it('refuse un écran périmé', async () => {
      const r = await ready();
      const p = await drawn(r);
      await put(r, 'P1M2', { qualified: [p.dan], version: 0 });
      const stale = await put(r, 'P1M2', { qualified: [p.eve], version: 0 });
      expect(stale.status).toBe(409);
      expect((stale.body as Reply).message).toBe('Ce score a changé depuis : rechargez la page');
      expect((await put(r, 'P1M2', { qualified: [p.eve], version: 1 })).status).toBe(200);
    });

    it('ne change pas qui joue un match déjà saisi', async () => {
      const r = await ready();
      const p = await drawn(r);
      await pick(r, 'P1M1', p.ana, p.bob);
      await pick(r, 'P1M2', p.dan);
      await pick(r, 'P1M3', p.fay);
      // Chemins : P2M1 réunit le qualifié 1 de P1M1 et celui de P1M2 ; P2M2, les deux autres.
      expect(seated(await r.view(), 'P2M1')).toEqual([p.ana, p.dan]);
      await pick(r, 'P2M1', p.dan);

      const refused = await pick(r, 'P1M2', p.eve);
      expect(refused.status).toBe(409);
      expect((refused.body as Reply).message).toBe(
        'Un match suivant a déjà un résultat : corrigez-le d’abord',
      );
      expect((await undo(r, 'P1M2')).status).toBe(409);
      // P2M2 n'a pas de résultat : ses joueurs peuvent encore changer.
      expect((await pick(r, 'P1M3', p.gus)).status).toBe(200);
      expect((await pick(r, 'P1M1', p.ana, p.cleo)).status).toBe(200);
      expect(seated(await r.view(), 'P2M2')).toEqual([p.cleo, p.gus]);
      expect((await pick(r, 'P1M2', p.dan)).status).toBe(200);
    });

    it('refuse des qualifiés faux, un autre corps, un match pas prêt ou inconnu', async () => {
      const r = await ready();
      const p = await drawn(r);
      expect((await pick(r, 'P1M1', p.ana)).status).toBe(400);
      expect((await pick(r, 'P1M2', p.ana)).status).toBe(400);
      expect((await put(r, 'P1M2', { winner: 'a' })).status).toBe(400);
      expect((await put(r, 'P1M2', { a: 1, b: 0 })).status).toBe(400);
      expect((await put(r, 'P1M2', { forfeit: 'a' })).status).toBe(400);
      expect((await pick(r, 'P2M1', p.ana)).status).toBe(409);
      expect((await pick(r, 'P9M9', p.ana)).status).toBe(404);
      expect(await t.prisma.phaseMatchResult.count()).toBe(0);
    });

    it('refuse les qualifiés sur une élimination classique', async () => {
      const r = await ready({ names: ['Ana', 'Bob'], format: 'ELIMINATION' });
      await r.draw({});
      const reply = await put(r, 'R1M1', { qualified: [r.ids[0]] });
      expect(reply.status).toBe(400);
      expect((reply.body as Reply).message).toBe(
        'Les qualifiés ne se désignent qu’en élimination personnalisée',
      );
    });

    it('enregistre les forfaits avec le résultat', async () => {
      const r = await ready();
      const p = await drawn(r);
      expect((await put(r, 'P1M1', { qualified: [p.ana, p.bob], forfeits: [p.cleo] })).status).toBe(
        200,
      );
      expect(match(await r.view(), 'P1M1').forfeits).toEqual([p.cleo]);
      const both = await put(r, 'P1M2', { qualified: [p.dan], forfeits: [p.dan] });
      expect(both.status).toBe(400);
    });

    it('n’a rien à saisir sur un match gagné d’office', async () => {
      const r = await ready({ names: NAMES.slice(0, 5), capacity: 7 });
      const v = (await r.draw({ composition: SEVEN, fictitious: 2 })).body as View;
      const [f1, f2] = v.fictitious as [string, string];
      const [ana, bob, cleo, dan, eve] = r.ids as [string, string, string, string, string];
      await rig(r.tourId, [ana, bob, cleo, dan, f1, eve, f2]);
      const reply = await pick(r, 'P1M2', dan);
      expect(reply.status).toBe(409);
      expect((reply.body as Reply).message).toBe(
        'Ce match est gagné d’office : il n’y a rien à saisir',
      );
      expect((await undo(r, 'P1M2')).status).toBe(404);
    });
  });

  describe('remplacements', () => {
    const replace = (r: Ready, body: unknown) =>
      r.admin.request('POST', `${r.base}/replacements`, body);
    const waiting = (r: Ready, name: string) =>
      t.prisma.registration.create({
        data: {
          tournamentId: r.tourId,
          platoName: name,
          platoKey: name.toLowerCase(),
          status: 'WAITLIST',
        },
      });

    it('remplace une personne qui n’a pas joué, pas une qui a joué', async () => {
      const r = await ready({ capacity: 7 });
      const p = await drawn(r);
      await pick(r, 'P1M2', p.dan);
      const file = await waiting(r, 'File');
      const refused = await replace(r, { outId: p.eve, inId: file.id });
      expect(refused.status).toBe(409);
      expect((refused.body as Reply).message).toMatch(/déjà joué/);
      const done = await replace(r, { outId: p.fay, inId: file.id });
      expect(done.status).toBe(200);
      expect(seated(done.body as View, 'P1M3')).toEqual([file.id, p.gus]);
    });

    /** 5 réels et 2 fictifs, placés à la main : Ana, Bob, Cleo | Dan, f1 | Eve, f2. */
    async function ghosted() {
      const r = await ready({ names: NAMES.slice(0, 5), capacity: 7 });
      const v = (await r.draw({ composition: SEVEN, fictitious: 2 })).body as View;
      const [f1, f2] = v.fictitious as [string, string];
      const [ana, bob, cleo, dan, eve] = r.ids as [string, string, string, string, string];
      await rig(r.tourId, [ana, bob, cleo, dan, f1, eve, f2]);
      return { r, ana, bob, cleo, dan, eve, f1, f2 };
    }

    it('fait entrer un retardataire à la place d’un fictif, et son match redevient à jouer', async () => {
      const { r, dan, f1 } = await ghosted();
      expect(match(await r.view(), 'P1M2').status).toBe('walkover');
      const reply = await replace(r, { outId: f1, name: 'Tard' });
      expect(reply.status).toBe(200);
      const after = reply.body as View;
      const added = after.players.find((x) => x.platoName === 'Tard')!.id;
      expect(match(after, 'P1M2')).toMatchObject({ status: 'ready' });
      expect(seated(after, 'P1M2')).toEqual([dan, added]);
    });

    it('refuse quand un match saisi dépend de la victoire d’office', async () => {
      const { r, ana, bob, dan, f1, f2 } = await ghosted();
      await pick(r, 'P1M1', ana, bob);
      const v = await r.view();
      const next = v.phases[1]!.find((m) => seated(v, m.id).includes(dan))!.id;
      expect((await pick(r, next, dan)).status).toBe(200);
      const now = await r.view();
      expect(now.replaceable).not.toContain(f1);
      const refused = await replace(r, { outId: f1, name: 'Tard' });
      expect(refused.status).toBe(409);
      expect((refused.body as Reply).message).toMatch(/ne peut plus être remplacé/);
      expect(await t.prisma.registration.count({ where: { platoKey: 'tard' } })).toBe(0);
      expect(now.replaceable.every((id) => id === f2)).toBe(true);
    });
  });

  describe('modifier les phases à venir', () => {
    const change = (r: Ready, from: number, composition: unknown, who = r.admin) =>
      who.request('PUT', `${r.base}/phases`, { from, composition });
    /** Un total faux : 5 places pour les 4 qualifiés de la phase 1. */
    const SHORT = [[{ size: 3, qualifiers: 1 }, duel]];

    it('change la suite tant que personne ne sait qui y jouera, et le direct le sait', async () => {
      const r = await ready();
      await drawn(r);
      const before = await r.view();
      const slug = (await r.detail()).publicSlug;
      const revision = async () =>
        ((await client().request('GET', `/public/tournaments/${slug}/view`)).body as View)
          .revision!;
      const seen = await revision();

      const reply = await change(r, 2, [[trio2, { size: 2, qualifiers: 1 }]]);
      expect(reply.status).toBe(400);

      const done = await change(r, 3, [[duel]]);
      expect(done.status).toBe(200);
      const after = done.body as View;
      expect(after.phases.slice(0, 2)).toEqual(before.phases.slice(0, 2));
      expect(await revision()).toBeGreaterThan(seen);
      const event = await t.prisma.tournamentEvent.findFirstOrThrow({
        where: { type: 'PHASES_CHANGED' },
      });
      expect(event.payload).toEqual({ from: 3, composition: [[duel]] });
    });

    it('accepte une autre forme avant tout résultat', async () => {
      const r = await ready();
      await drawn(r);
      const reply = await change(r, 2, [[duel, duel], [duel]]);
      expect(reply.status).toBe(200);
      expect((reply.body as View).phases.map((p) => p.length)).toEqual([3, 2, 1]);
    });

    it('se ferme dès qu’un résultat est saisi dans la phase précédente', async () => {
      const r = await ready();
      const p = await drawn(r);
      await pick(r, 'P1M2', p.dan);
      expect((await r.view()).recomposableFrom).toBe(3);
      const refused = await change(r, 2, [[duel, duel], [duel]]);
      expect(refused.status).toBe(409);
      expect((refused.body as Reply).message).toBe(
        'Cette phase ne peut plus être modifiée : des résultats sont déjà saisis',
      );
      expect((await change(r, 3, [[duel]])).status).toBe(200);
    });

    it('refuse la phase 1, une phase inexistante, un mauvais total et un admin sans la main', async () => {
      const r = await ready();
      await drawn(r);
      expect((await change(r, 1, SEVEN)).status).toBe(400);
      expect((await change(r, 4, [[duel]])).status).toBe(400);
      const wrong = await change(r, 2, SHORT);
      expect(wrong.status).toBe(400);
      expect((wrong.body as Reply).message).toMatch(/Phase 2 : .*4 joueurs, pas 5/);
      const adam = await loggedIn('adam');
      expect((await change(r, 3, [[duel]], adam)).status).toBe(403);
      expect(await t.prisma.tournamentEvent.count({ where: { type: 'PHASES_CHANGED' } })).toBe(0);
    });

    it('n’existe ni en élimination classique ni sur un tournoi terminé', async () => {
      const r = await ready({ names: ['Ana', 'Bob', 'Cleo'] });
      await r.draw({ composition: [[{ size: 3, qualifiers: 2 }], [duel]] });
      let v = await r.view();
      v = (await pick(r, 'P1M1', ...(seated(v, 'P1M1').slice(0, 2) as string[]))).body as View;
      await pick(r, 'P2M1', seated(v, 'P2M1')[0]!);
      const finished = await change(r, 2, [[duel]]);
      expect(finished.status).toBe(409);
      expect((finished.body as Reply).message).toBe(
        'Le tournoi est terminé : plus de modification possible',
      );
      await t.prisma.tournament.update({
        where: { id: r.tourId },
        data: { format: 'ELIMINATION' },
      });
      const classic = await change(r, 2, [[duel]]);
      expect(classic.status).toBe(409);
      expect((classic.body as Reply).message).toBe(
        'Seule une élimination personnalisée a des phases à modifier',
      );
    });
  });

  describe('données', () => {
    it('efface les pseudos après 12 mois, comme pour les autres formats', async () => {
      const r = await ready();
      const p = await drawn(r);
      await pick(r, 'P1M2', p.dan);
      const then = new Date(Date.now() - 400 * 24 * 3600 * 1000);
      await t.prisma.tournament.update({ where: { id: r.tourId }, data: { createdAt: then } });
      await t.prisma.tournamentEvent.updateMany({
        where: { tournamentId: r.tourId },
        data: { createdAt: then },
      });
      expect((await t.app.get(RetentionService).erasePlayers()).anonymized).toBe(7);
      expect((await r.view()).players.map((x) => x.platoName)).not.toContain('Dan');
    });

    it('supprime les résultats avec le tournoi', async () => {
      const r = await ready();
      const p = await drawn(r);
      await pick(r, 'P1M2', p.dan);
      await t.prisma.tournament.delete({ where: { id: r.tourId } });
      expect(await t.prisma.phaseMatchResult.count()).toBe(0);
    });
  });
});
