/**
 * Élimination classique : le nombre de joueurs se divise par deux jusqu'à la finale (2, 4, 8, 16…).
 * Sinon l'API refuse et dit quoi faire : ajuster le nombre, ou passer en élimination personnalisée.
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
  console.warn('⚠ TEST_DATABASE_URL absent : les tests de taille sont ignorés.');
}

const PASSWORD = randomPassword();

describe.skipIf(!testDatabaseUrl)('taille d’une élimination classique (base réelle)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });

  async function world() {
    const user = await createUser(t.prisma, {
      username: 'alice',
      password: PASSWORD,
      role: Role.MEMBER,
    });
    const group = await t.prisma.group.create({ data: { name: 'Groupe' } });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: user.id, role: GroupRole.ADMIN },
    });
    const admin = new Client(t.url);
    expect((await admin.login('alice', PASSWORD)).status).toBe(200);
    const create = (format: string, capacity: number) =>
      admin.request('POST', `/groups/${group.id}/tournaments`, {
        name: 'Golf',
        format,
        capacity,
      });
    return { admin, group, create };
  }

  /** Un tournoi au pointage, avec `present` joueurs présents. */
  async function checkedIn(format: string, capacity: number, present: number) {
    const w = await world();
    const created = await w.create(format, capacity);
    expect(created.status).toBe(201);
    const base = `/groups/${w.group.id}/tournaments/${(created.body as { id: string }).id}`;
    const ids: string[] = [];
    for (let i = 1; i <= present; i++) {
      const r = await w.admin.request('POST', `${base}/registrations`, { name: `Joueur_${i}` });
      ids.push((r.body as { id: string }).id);
    }
    await w.admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const id of ids) {
      await w.admin.request('PATCH', `${base}/registrations/${id}`, { presence: 'PRESENT' });
    }
    const draw = (body: unknown = {}) => w.admin.request('POST', `${base}/draw`, body);
    return { ...w, base, ids, draw };
  }

  const message = (body: unknown) => (body as { message: string }).message;

  it('refuse un nombre de places qui ne tombe pas juste, et propose quoi faire', async () => {
    const w = await world();
    const reply = await w.create('ELIMINATION', 9);
    expect(reply.status).toBe(400);
    expect(message(reply.body)).toBe(
      'En élimination classique, le nombre de places doit être 2, 4, 8, 16… et non 9. Choisissez 8 ou 16, ou l’élimination personnalisée.',
    );
    expect(await t.prisma.tournament.count()).toBe(0);
    expect((await w.create('ELIMINATION', 16)).status).toBe(201);
    expect((await w.create('CUSTOM', 9)).status).toBe(201);
    expect((await w.create('LEAGUE', 9)).status).toBe(201);
  });

  it('l’explique dans la langue de la personne', async () => {
    const w = await world();
    const reply = await w.admin.request(
      'POST',
      `/groups/${w.group.id}/tournaments`,
      { name: 'Golf', format: 'ELIMINATION', capacity: 12 },
      { headers: { 'accept-language': 'en' } },
    );
    expect(message(reply.body)).toBe(
      'In a classic knockout, the number of places must be 2, 4, 8, 16… not 12. Choose 8 or 16, or the custom knockout.',
    );
  });

  it('applique la même règle quand on change les places', async () => {
    const r = await checkedIn('ELIMINATION', 8, 0);
    expect((await r.admin.request('PATCH', r.base, { capacity: 12 })).status).toBe(400);
    expect((await r.admin.request('PATCH', r.base, { capacity: 16 })).status).toBe(200);
    // En passant en personnalisée en même temps, 12 devient valable.
    expect(
      (await r.admin.request('PATCH', r.base, { format: 'CUSTOM', capacity: 12 })).status,
    ).toBe(200);
  });

  it('refuse le tirage quand les présents ne tombent pas juste, sans rien créer', async () => {
    const r = await checkedIn('ELIMINATION', 8, 7);
    const reply = await r.draw();
    expect(reply.status).toBe(400);
    expect(message(reply.body)).toBe(
      'En élimination classique, il faut 2, 4, 8, 16… joueurs au tirage, et non 7. Passez à 4 ou à 8 joueurs, ou en élimination personnalisée.',
    );
    expect(await t.prisma.registration.count()).toBe(7);
    // Un fictif complète : le tableau n'a aucun bye.
    const done = await r.draw({ fictitious: 1 });
    expect(done.status).toBe(201);
    expect((done.body as { bracket: { size: number; byes: number } }).bracket).toMatchObject({
      size: 8,
      byes: 0,
    });
  });

  it('compte les fictifs : 5 présents et 1 fictif font 6, c’est encore refusé', async () => {
    const r = await checkedIn('ELIMINATION', 8, 5);
    expect((await r.draw({ fictitious: 1 })).status).toBe(400);
    expect(await t.prisma.registration.count()).toBe(5);
    expect((await r.draw({ fictitious: 3 })).status).toBe(201);
  });

  it('s’applique aussi après un passage de personnalisée à classique', async () => {
    const r = await checkedIn('CUSTOM', 9, 9);
    expect((await r.admin.request('PATCH', r.base, { format: 'ELIMINATION' })).status).toBe(200);
    expect((await r.draw()).status).toBe(400);
    await r.admin.request('PATCH', `${r.base}/registrations/${r.ids[0]}`, { presence: 'ABSENT' });
    expect((await r.draw()).status).toBe(201);
  });
});
