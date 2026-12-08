/**
 * Suppressions automatiques (D32), sur vraie base `…_test`. Elles sont définitives : on vérifie
 * autant ce qu'elles laissent intact que ce qu'elles effacent.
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
import { monthsBefore, RetentionService } from './retention.service';

if (!testDatabaseUrl) {
  console.warn('⚠ TEST_DATABASE_URL absent : les tests d’intégration des purges sont ignorés.');
}

const PASSWORD = randomPassword();
const DAY = 24 * 60 * 60 * 1000;

describe('monthsBefore', () => {
  it('recule de mois de calendrier', () => {
    expect(monthsBefore(new Date('2027-11-28T10:00:00Z'), 12).toISOString()).toBe(
      '2026-11-28T10:00:00.000Z',
    );
  });
});

describe.skipIf(!testDatabaseUrl)('suppressions automatiques (base réelle)', () => {
  let t: TestApp;
  let retention: RetentionService;
  const client = () => new Client(t.url);

  beforeAll(async () => {
    t = await startApp();
    retention = t.app.get(RetentionService);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });

  /** Un groupe avec son admin. */
  async function world() {
    const admin = await createUser(t.prisma, {
      username: 'alice',
      password: PASSWORD,
      role: Role.MEMBER,
    });
    const group = await t.prisma.group.create({ data: { name: 'Groupe A' } });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: admin.id, role: GroupRole.SUPER_ADMIN },
    });
    return { admin, group };
  }

  /** Un tirage réel à 4 joueurs (plus un en liste d'attente et un à valider), joué par l'API. */
  async function played(groupId: string) {
    const admin = client();
    expect((await admin.login('alice', PASSWORD)).status).toBe(200);
    const created = (
      await admin.request('POST', `/groups/${groupId}/tournaments`, {
        name: 'Vieille coupe',
        format: 'ELIMINATION',
        capacity: 4,
      })
    ).body as { id: string; publicSlug: string };
    const base = `/groups/${groupId}/tournaments/${created.id}`;
    const anon = new Client(t.url, undefined);
    const self = await anon.request(
      'POST',
      `/public/tournaments/${created.publicSlug}/registrations`,
      {
        name: 'Joueur_Inscrit',
      },
    );
    const token = (self.body as { token: string }).token;
    const roster = async () =>
      (await admin.request('GET', base)).body as {
        registrations: { id: string; platoName: string; status: string }[];
      };
    await admin.request(
      'POST',
      `${base}/registrations/${(await roster()).registrations[0]!.id}/accept`,
    );
    for (const name of ['Nom_Deux', 'Nom_Trois', 'Nom_Quatre', 'Nom_Attente']) {
      await admin.request('POST', `${base}/registrations`, { name });
    }
    await anon.request('POST', `/public/tournaments/${created.publicSlug}/registrations`, {
      name: 'Nom_AValider',
    });
    await admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const p of (await roster()).registrations.filter((r) => r.status === 'ACCEPTED')) {
      await admin.request('PATCH', `${base}/registrations/${p.id}`, { presence: 'PRESENT' });
    }
    expect((await admin.request('POST', `${base}/draw`, {})).status).toBe(201);
    await admin.request('PUT', `${base}/matches/R1M1/result`, { winner: 'a' });
    return { admin, base, token, id: created.id, slug: created.publicSlug };
  }

  /** Fait comme si tout s'était passé il y a `days` jours. */
  async function age(tournamentId: string, days: number) {
    const then = new Date(Date.now() - days * DAY);
    await t.prisma.tournament.update({ where: { id: tournamentId }, data: { createdAt: then } });
    await t.prisma.tournamentEvent.updateMany({
      where: { tournamentId },
      data: { createdAt: then },
    });
  }

  const names = async (tournamentId: string) =>
    (
      await t.prisma.registration.findMany({
        where: { tournamentId },
        orderBy: { platoName: 'asc' },
      })
    ).map((r) => r.platoName);

  it('ne touche à rien avant 12 mois', async () => {
    const { group } = await world();
    const p = await played(group.id);
    await age(p.id, 360);
    const before = await names(p.id);
    expect(await retention.erasePlayers()).toEqual({ anonymized: 0, removed: 0 });
    expect(await names(p.id)).toEqual(before);
  });

  it('après 12 mois : pseudos remplacés, non retenus supprimés, tournoi toujours lisible', async () => {
    const { group } = await world();
    const p = await played(group.id);
    await age(p.id, 380);
    const drawBefore = (await p.admin.request('GET', `${p.base}/draw`)).body as {
      bracket: unknown;
    };

    expect(await retention.erasePlayers()).toEqual({ anonymized: 4, removed: 2 });

    const after = await names(p.id);
    expect(after).toHaveLength(4);
    expect(after.every((n) => /^anon-[0-9a-f]{8}$/.test(n))).toBe(true);
    const rows = await t.prisma.registration.findMany({ where: { tournamentId: p.id } });
    expect(rows.every((r) => r.tokenHash === null && r.anonymizedAt !== null)).toBe(true);
    expect(rows.every((r) => r.platoKey === r.platoName)).toBe(true);

    // Le tableau et les résultats sont intacts, et plus aucun ancien pseudo ne sort nulle part.
    const drawAfter = (await p.admin.request('GET', `${p.base}/draw`)).body as { bracket: unknown };
    expect(drawAfter.bracket).toEqual(drawBefore.bracket);
    const everything = JSON.stringify([
      drawAfter,
      (await p.admin.request('GET', p.base)).body,
      (await p.admin.request('GET', `${p.base}/events`)).body,
      (await new Client(t.url, undefined).request('GET', `/public/tournaments/${p.slug}/view`))
        .body,
    ]);
    expect(everything).not.toMatch(/Joueur_Inscrit|Nom_/);

    // Le lien personnel du joueur ne mène plus à rien.
    const mine = await new Client(t.url, undefined).request(
      'GET',
      '/public/registration',
      undefined,
      {
        headers: { 'x-player-token': p.token },
      },
    );
    expect(mine.status).toBe(404);

    // Un second passage ne change plus rien.
    expect(await retention.erasePlayers()).toEqual({ anonymized: 0, removed: 0 });
    expect(await names(p.id)).toEqual(after);
  });

  it('garde un tournoi ancien mais encore actif, ou reporté dans le futur', async () => {
    const { group } = await world();
    const active = await played(group.id);
    await age(active.id, 500);
    // Une seule ligne récente au journal suffit.
    await t.prisma.tournamentEvent.create({
      data: { tournamentId: active.id, type: 'TOURNAMENT_UPDATED', payload: {} },
    });
    const old = new Date(Date.now() - 500 * DAY);
    const postponed = await t.prisma.tournament.create({
      data: {
        groupId: group.id,
        name: 'Reporté',
        format: 'ELIMINATION',
        capacity: 4,
        publicSlug: 'reporte-0123456789abcdef',
        createdAt: old,
        startsAt: new Date(Date.now() + 30 * DAY),
        registrations: {
          create: { platoName: 'Futur', platoKey: 'futur', status: 'ACCEPTED' },
        },
      },
    });
    const before = await names(active.id);
    expect(await retention.erasePlayers()).toEqual({ anonymized: 0, removed: 0 });
    expect(await names(active.id)).toEqual(before);
    expect(await names(postponed.id)).toEqual(['Futur']);
  });

  it('traite aussi un tournoi abandonné sans tirage, par-delà un lot', async () => {
    const { group } = await world();
    const old = new Date(Date.now() - 400 * DAY);
    for (let i = 0; i < 105; i += 1) {
      await t.prisma.tournament.create({
        data: {
          groupId: group.id,
          name: `Abandonné ${i}`,
          format: 'LEAGUE',
          capacity: 4,
          publicSlug: `abandon-${i}-0123456789abcd`,
          createdAt: old,
          registrations: {
            create: { platoName: `Oublie${i}`, platoKey: `oublie${i}`, status: 'ACCEPTED' },
          },
        },
      });
    }
    expect(await retention.erasePlayers()).toEqual({ anonymized: 105, removed: 0 });
    expect(await t.prisma.registration.count({ where: { anonymizedAt: null } })).toBe(0);
  });

  it('supprime les tickets clos depuis plus de 30 jours, et eux seuls', async () => {
    const { admin } = await world();
    const ticket = (status: 'OPEN' | 'ISSUED' | 'USED' | 'CLOSED', closedDaysAgo: number | null) =>
      t.prisma.resetTicket.create({
        data: {
          userId: admin.id,
          status,
          createdAt: new Date(Date.now() - 90 * DAY),
          closedAt: closedDaysAgo === null ? null : new Date(Date.now() - closedDaysAgo * DAY),
        },
      });
    await ticket('USED', 31);
    await ticket('CLOSED', 45);
    const keptUsed = await ticket('USED', 29);
    const keptClosed = await ticket('CLOSED', 1);
    // Non clos, même anciens : le propriétaire doit encore les traiter.
    const open = await ticket('OPEN', null);
    const issued = await ticket('ISSUED', null);

    expect(await retention.purgeTickets()).toBe(2);
    const left = (await t.prisma.resetTicket.findMany()).map((r) => r.id).sort();
    expect(left).toEqual([keptUsed.id, keptClosed.id, open.id, issued.id].sort());
  });

  it('un passage complet fait les deux et rend le bilan', async () => {
    const { admin, group } = await world();
    const p = await played(group.id);
    await age(p.id, 380);
    await t.prisma.resetTicket.create({
      data: { userId: admin.id, status: 'CLOSED', closedAt: new Date(Date.now() - 40 * DAY) },
    });
    expect(await retention.run()).toEqual({ anonymized: 4, removed: 2, tickets: 1 });
    expect(await retention.run()).toEqual({ anonymized: 0, removed: 0, tickets: 0 });
  });
  it('un retrait anonyme qui fait monter la liste d’attente ne repousse pas l’effacement', async () => {
    const { group } = await world();
    const admin = client();
    await admin.login('alice', PASSWORD);
    const created = (
      await admin.request('POST', `/groups/${group.id}/tournaments`, {
        name: 'Jamais tiré',
        format: 'ELIMINATION',
        capacity: 4,
      })
    ).body as { id: string; publicSlug: string };
    const base = `/groups/${group.id}/tournaments/${created.id}`;
    const anon = new Client(t.url, undefined);
    const self = await anon.request(
      'POST',
      `/public/tournaments/${created.publicSlug}/registrations`,
      { name: 'Parti' },
    );
    const { token } = self.body as { token: string };
    const pending = await t.prisma.registration.findFirstOrThrow();
    expect((await admin.request('POST', `${base}/registrations/${pending.id}/accept`)).status).toBe(
      200,
    );
    for (const name of ['Nom_Deux', 'Nom_Trois', 'Nom_Quatre', 'Nom_Attente']) {
      await admin.request('POST', `${base}/registrations`, { name });
    }
    await age(created.id, 400);

    const left = await anon.request('DELETE', '/public/registration', undefined, {
      headers: { 'x-player-token': token },
    });
    expect(left.status).toBe(204);
    expect(
      await t.prisma.tournamentEvent.count({ where: { type: 'PLAYER_PROMOTED', actorId: null } }),
    ).toBe(1);
    expect((await retention.run()).anonymized).toBe(4);
  });

  it('une inscription anonyme ne repousse pas l’effacement', async () => {
    const { group } = await world();
    const admin = client();
    await admin.login('alice', PASSWORD);
    const created = (
      await admin.request('POST', `/groups/${group.id}/tournaments`, {
        name: 'Jamais tiré',
        format: 'ELIMINATION',
        capacity: 4,
      })
    ).body as { id: string; publicSlug: string };
    await admin.request('POST', `/groups/${group.id}/tournaments/${created.id}/registrations`, {
      name: 'Nom_Ancien',
    });
    await age(created.id, 400);
    const anon = new Client(t.url, undefined);
    await anon.request('POST', `/public/tournaments/${created.publicSlug}/registrations`, {
      name: 'Passant',
    });
    expect((await retention.run()).anonymized).toBe(1);
  });
});
