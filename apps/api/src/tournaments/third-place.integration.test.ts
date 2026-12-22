/**
 * Tests d'intégration du match pour la 3e place (D43) : création, tirage, saisie, fin du tournoi,
 * annulations, joueurs fictifs. Vraie API, vraie base `…_test`.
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
  console.warn('⚠ TEST_DATABASE_URL absent : les tests d’intégration de la 3e place sont ignorés.');
}

const PASSWORD = randomPassword();

interface BracketMatch {
  id: string;
  a: string | null;
  b: string | null;
  winner: string | null;
  status: string;
}
interface View {
  status: string;
  thirdPlace: boolean;
  bracket: { rounds: BracketMatch[][] };
  champion: string | null;
  podium: { first: string | null; second: string | null; third: string | null };
  versions: Record<string, number>;
  walkovers: string[];
  players: { id: string; platoName: string }[];
}
interface PublicView extends Partial<View> {
  drawn: boolean;
}

describe.skipIf(!testDatabaseUrl)('match pour la 3e place (base réelle)', () => {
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

  /** Tournoi à la 3e place, `n` joueurs inscrits et présents, tiré au sort. */
  async function drawn(opts: { capacity?: number; names?: number; fictitious?: number } = {}) {
    const names = opts.names ?? 4;
    const created = await create({ capacity: opts.capacity ?? 4, thirdPlace: true });
    expect(created.status).toBe(201);
    const id = (created.body as { id: string }).id;
    const base = `/groups/${groupId}/tournaments/${id}`;
    const ids: string[] = [];
    for (let i = 1; i <= names; i++) {
      const r = await admin.request('POST', `${base}/registrations`, { name: `Joueur${i}` });
      expect(r.status).toBe(201);
      ids.push((r.body as { id: string }).id);
    }
    expect((await admin.request('PATCH', base, { status: 'CHECK_IN' })).status).toBe(200);
    for (const rid of ids) {
      await admin.request('PATCH', `${base}/registrations/${rid}`, { presence: 'PRESENT' });
    }
    const draw = await admin.request(
      'POST',
      `${base}/draw`,
      opts.fictitious ? { fictitious: opts.fictitious } : {},
    );
    expect(draw.status).toBe(201);
    return { base, id };
  }

  const view = async (base: string) => (await admin.request('GET', `${base}/draw`)).body as View;
  const put = (base: string, code: string, body: unknown) =>
    admin.request('PUT', `${base}/matches/${code}/result`, body);
  const find = (v: View, code: string) => v.bracket.rounds.flat().find((m) => m.id === code)!;
  const status = async (id: string) =>
    (await t.prisma.tournament.findUniqueOrThrow({ where: { id } })).status;

  /** Joue les deux demi-finales (le joueur A gagne) d'un tableau de 4. */
  async function playSemis(base: string) {
    expect((await put(base, 'R1M1', { winner: 'a' })).status).toBe(200);
    expect((await put(base, 'R1M2', { winner: 'a' })).status).toBe(200);
    return view(base);
  }

  describe('création et réglage', () => {
    it('vaut faux par défaut, et vrai quand on le demande', async () => {
      const plain = await create({});
      expect(plain.status).toBe(201);
      expect((plain.body as { thirdPlace: boolean }).thirdPlace).toBe(false);
      const wanted = await create({ thirdPlace: true });
      expect(wanted.status).toBe(201);
      expect((wanted.body as { thirdPlace: boolean }).thirdPlace).toBe(true);
    });

    it('refuse (400) une ligue, une élimination personnalisée ou moins de 4 places', async () => {
      expect((await create({ format: 'LEAGUE', thirdPlace: true })).status).toBe(400);
      expect((await create({ format: 'CUSTOM', thirdPlace: true })).status).toBe(400);
      expect((await create({ capacity: 2, thirdPlace: true })).status).toBe(400);
      expect((await create({ capacity: 2, thirdPlace: false })).status).toBe(201);
    });

    it('se modifie avant le tirage, avec les mêmes refus', async () => {
      const id = ((await create({})).body as { id: string }).id;
      const base = `/groups/${groupId}/tournaments/${id}`;
      const on = await admin.request('PATCH', base, { thirdPlace: true });
      expect(on.status).toBe(200);
      expect((on.body as { thirdPlace: boolean }).thirdPlace).toBe(true);
      // Le résultat doit rester valable : ni moins de 4 places, ni une autre élimination.
      expect((await admin.request('PATCH', base, { capacity: 2 })).status).toBe(400);
      expect((await admin.request('PATCH', base, { format: 'CUSTOM' })).status).toBe(400);
      const both = await admin.request('PATCH', base, { capacity: 2, thirdPlace: false });
      expect(both.status).toBe(200);
      expect((both.body as { capacity: number }).capacity).toBe(2);
      expect((await admin.request('PATCH', base, { thirdPlace: true })).status).toBe(400);
    });

    it('est figé après le tirage (409)', async () => {
      const { base } = await drawn();
      expect((await admin.request('PATCH', base, { thirdPlace: false })).status).toBe(409);
    });

    it('refuse le tirage si le tableau tiré aurait moins de 4 joueurs', async () => {
      const created = await create({ capacity: 4, thirdPlace: true });
      const base = `/groups/${groupId}/tournaments/${(created.body as { id: string }).id}`;
      for (const name of ['Un', 'Deux']) {
        const r = await admin.request('POST', `${base}/registrations`, { name });
        await admin.request('PATCH', base, { status: 'CHECK_IN' });
        await admin.request('PATCH', `${base}/registrations/${(r.body as { id: string }).id}`, {
          presence: 'PRESENT',
        });
      }
      expect((await admin.request('POST', `${base}/draw`, {})).status).toBe(400);
    });
  });

  describe('tableau, saisie et fin du tournoi', () => {
    it('ajoute le match THIRD, sans le stocker dans la structure', async () => {
      const { base, id } = await drawn();
      const v = await view(base);
      expect(v.thirdPlace).toBe(true);
      expect(v.bracket.rounds).toHaveLength(3);
      expect(find(v, 'THIRD')).toMatchObject({ a: null, b: null, status: 'waiting' });
      const stored = (await t.prisma.tournament.findUniqueOrThrow({ where: { id } })).structure as {
        rounds: { id: string }[][];
      };
      expect(stored.rounds.flat().some((m) => m.id === 'THIRD')).toBe(false);
    });

    it('refuse un score THIRD avant les deux demi-finales', async () => {
      const { base } = await drawn();
      expect((await put(base, 'THIRD', { winner: 'a' })).status).toBe(409);
      await put(base, 'R1M1', { winner: 'a' });
      expect((await put(base, 'THIRD', { winner: 'a' })).status).toBe(409);
    });

    it('met les perdants des demi-finales dans THIRD', async () => {
      const { base } = await drawn();
      const v = await playSemis(base);
      const [s1, s2] = v.bracket.rounds[0]!;
      const third = find(v, 'THIRD');
      expect(third.status).toBe('ready');
      expect(third.a).toBe(s1!.b); // A a gagné : le perdant est B
      expect(third.b).toBe(s2!.b);
    });

    it('ne termine le tournoi qu’après la finale ET le match THIRD', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      expect((await put(base, 'R2M1', { winner: 'a' })).status).toBe(200);
      expect(await status(id)).toBe('STARTED');
      const mid = await view(base);
      expect(mid.champion).not.toBeNull();
      expect(mid.podium.third).toBeNull();

      expect((await put(base, 'THIRD', { winner: 'b' })).status).toBe(200);
      expect(await status(id)).toBe('FINISHED');
      const v = await view(base);
      const third = find(v, 'THIRD');
      expect(v.podium).toEqual({
        first: v.champion,
        second: find(v, 'R2M1').b,
        third: third.b,
      });
      // Le score est rangé comme les autres, dans MatchResult.
      const rows = await t.prisma.matchResult.findMany({ where: { tournamentId: id } });
      expect(rows.map((r) => r.code).sort()).toEqual(['R1M1', 'R1M2', 'R2M1', 'THIRD']);
    });

    it('termine aussi quand THIRD est joué avant la finale', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      await put(base, 'THIRD', { winner: 'a' });
      expect(await status(id)).toBe('STARTED');
      await put(base, 'R2M1', { winner: 'b' });
      expect(await status(id)).toBe('FINISHED');
    });

    it('un tournoi sans 3e place se termine toujours à la finale, sans 3e', async () => {
      const created = await create({ capacity: 4 });
      const id = (created.body as { id: string }).id;
      const base = `/groups/${groupId}/tournaments/${id}`;
      const ids: string[] = [];
      for (const name of ['A1', 'A2', 'A3', 'A4']) {
        ids.push(
          ((await admin.request('POST', `${base}/registrations`, { name })).body as { id: string })
            .id,
        );
      }
      await admin.request('PATCH', base, { status: 'CHECK_IN' });
      for (const rid of ids) {
        await admin.request('PATCH', `${base}/registrations/${rid}`, { presence: 'PRESENT' });
      }
      await admin.request('POST', `${base}/draw`, {});
      await playSemis(base);
      await put(base, 'R2M1', { winner: 'a' });
      expect(await status(id)).toBe('FINISHED');
      const v = await view(base);
      expect(v.podium.third).toBeNull();
      expect(v.podium.second).not.toBeNull();
      expect(find(v, 'R2M1')).toBeDefined();
      expect(v.bracket.rounds).toHaveLength(2);
    });

    it('accepte un forfait au match THIRD, et une version périmée est refusée', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      const forfeit = await put(base, 'THIRD', { forfeit: 'a' });
      expect(forfeit.status).toBe(200);
      const v = await view(base);
      expect(v.versions.THIRD).toBe(1);
      expect(find(v, 'THIRD').winner).toBe(find(v, 'THIRD').b);
      // L'écran affichait « pas de score » (version 0) alors qu'un forfait a été saisi.
      expect((await put(base, 'THIRD', { winner: 'a', version: 0 })).status).toBe(409);
      expect((await put(base, 'THIRD', { winner: 'a', version: 1 })).status).toBe(200);
      const events = await t.prisma.tournamentEvent.findMany({
        where: { tournamentId: id, type: 'RESULT_SET' },
      });
      expect(events.some((e) => (e.payload as { code?: string }).code === 'THIRD')).toBe(true);
    });
  });

  describe('annulations et corrections', () => {
    it('annuler le score de la finale rouvre le tournoi et retire le podium', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      await put(base, 'R2M1', { winner: 'a' });
      await put(base, 'THIRD', { winner: 'a' });
      expect(await status(id)).toBe('FINISHED');
      expect((await admin.request('DELETE', `${base}/matches/R2M1/result`)).status).toBe(200);
      expect(await status(id)).toBe('STARTED');
      const v = await view(base);
      expect(v.champion).toBeNull();
      expect(v.podium).toMatchObject({ first: null, second: null });
      expect(v.podium.third).not.toBeNull();
    });

    it('annuler le score de THIRD rouvre le tournoi', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      await put(base, 'R2M1', { winner: 'a' });
      await put(base, 'THIRD', { winner: 'a' });
      expect((await admin.request('DELETE', `${base}/matches/THIRD/result`)).status).toBe(200);
      expect(await status(id)).toBe('STARTED');
    });

    it('refuse de changer ou d’annuler une demi-finale tant que THIRD a un score', async () => {
      const { base } = await drawn();
      await playSemis(base);
      await put(base, 'THIRD', { winner: 'a' });
      // Changer le vainqueur de la demi-finale changerait les joueurs de THIRD.
      expect((await put(base, 'R1M1', { winner: 'b' })).status).toBe(409);
      expect((await admin.request('DELETE', `${base}/matches/R1M1/result`)).status).toBe(409);
      // Le même vainqueur (par exemple pour passer en forfait) ne change rien : accepté.
      expect((await put(base, 'R1M1', { forfeit: 'b' })).status).toBe(200);
      // Après l'annulation de THIRD, la demi-finale se corrige.
      await admin.request('DELETE', `${base}/matches/THIRD/result`);
      expect((await put(base, 'R1M1', { winner: 'b' })).status).toBe(200);
      expect(find(await view(base), 'THIRD').status).toBe('ready');
    });

    it('un code THIRD est inconnu quand le tournoi n’a pas de 3e place', async () => {
      const created = await create({ capacity: 4 });
      const id = (created.body as { id: string }).id;
      const base = `/groups/${groupId}/tournaments/${id}`;
      const ids: string[] = [];
      for (const name of ['A1', 'A2', 'A3', 'A4']) {
        ids.push(
          ((await admin.request('POST', `${base}/registrations`, { name })).body as { id: string })
            .id,
        );
      }
      await admin.request('PATCH', base, { status: 'CHECK_IN' });
      for (const rid of ids) {
        await admin.request('PATCH', `${base}/registrations/${rid}`, { presence: 'PRESENT' });
      }
      await admin.request('POST', `${base}/draw`, {});
      expect((await put(base, 'THIRD', { winner: 'a' })).status).toBe(404);
    });
  });

  describe('vues publiques et liste', () => {
    it('la page publique et la liste donnent le podium et le gagnant', async () => {
      const { base, id } = await drawn();
      await playSemis(base);
      await put(base, 'R2M1', { winner: 'a' });
      await put(base, 'THIRD', { winner: 'a' });
      const slug = (await t.prisma.tournament.findUniqueOrThrow({ where: { id } })).publicSlug;
      const pub = (await new Client(t.url).request('GET', `/public/tournaments/${slug}/view`))
        .body as PublicView;
      expect(pub.thirdPlace).toBe(true);
      expect(pub.podium?.third).not.toBeNull();
      expect(pub.champion).toBe(pub.podium?.first);
      const list = (await admin.request('GET', `/groups/${groupId}/tournaments`)).body as {
        id: string;
        winner: string | null;
      }[];
      expect(list.find((x) => x.id === id)?.winner).toMatch(/^Joueur\d$/);
    });
  });

  describe('joueurs fictifs', () => {
    it('le match THIRD contre un fictif est gagné d’office, et le tournoi se termine', async () => {
      // 2 joueurs réels et 2 fictifs sur 4 places : on les fait tomber en demi-finale.
      const { base, id } = await drawn({ capacity: 4, names: 2, fictitious: 2 });
      let v = await view(base);
      // Les deux demi-finales opposent chacune un réel à un fictif : gagnées d'office.
      expect(v.walkovers).toEqual(expect.arrayContaining(['R1M1', 'R1M2']));
      // THIRD réunit les deux fictifs : le match est joué d'office, sans rien à saisir.
      expect(v.walkovers).toContain('THIRD');
      expect((await put(base, 'THIRD', { winner: 'a' })).status).toBe(409);
      expect(await status(id)).toBe('STARTED'); // la finale reste à jouer
      await put(base, 'R2M1', { winner: 'a' });
      expect(await status(id)).toBe('FINISHED');
      v = await view(base);
      // Un fictif ne monte jamais sur le podium.
      expect(v.podium.first).not.toBeNull();
      expect(v.podium.second).not.toBeNull();
      expect(v.podium.third).toBeNull();
    });

    it('un fictif perd contre un réel : le réel prend la 3e place d’office', async () => {
      // 3 réels et 1 fictif : le fictif perd sa demi-finale et affronte le perdant de l'autre.
      const { base, id } = await drawn({ capacity: 4, names: 3, fictitious: 1 });
      let v = await view(base);
      const real = v.players.filter((p) => !p.platoName.startsWith('Fictif')).map((p) => p.id);
      expect(real).toHaveLength(3);
      const pending = v.bracket.rounds[0]!.find((m) => m.status === 'ready')!;
      await put(base, pending.id, { winner: 'a' });
      v = await view(base);
      expect(v.walkovers).toContain('THIRD');
      expect(find(v, 'THIRD').winner).not.toBeNull();
      await put(base, 'R2M1', { winner: 'a' });
      expect(await status(id)).toBe('FINISHED');
      v = await view(base);
      expect(real).toContain(v.podium.third);
    });
  });
});
