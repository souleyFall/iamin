/** D38 : matchs à 4, jusqu'à 3 qualifiés, et des matchs identiques dans chaque phase. */
import type { Composition, ResolvedPhaseMatch } from '@iamin/engine';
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

const PASSWORD = randomPassword();
const NAMES = ['Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Fay', 'Gus', 'Hal'];
const four3 = { size: 4, qualifiers: 3 } as const;
const trio = { size: 3, qualifiers: 1 } as const;
const duel = { size: 2, qualifiers: 1 } as const;
const EIGHT: Composition = [[four3, four3], [trio, trio], [duel]];

interface View {
  phases: ResolvedPhaseMatch[][];
  champion: string | null;
}

describe.skipIf(!testDatabaseUrl)('phases uniformes (base réelle)', () => {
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

  async function ready(count: number) {
    const group = await t.prisma.group.create({ data: { name: 'Groupe' } });
    const user = await createUser(t.prisma, {
      username: 'alice',
      password: PASSWORD,
      role: Role.MEMBER,
    });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: user.id, role: GroupRole.ADMIN },
    });
    const admin = new Client(t.url);
    expect((await admin.login('alice', PASSWORD)).status).toBe(200);
    const created = await admin.request('POST', `/groups/${group.id}/tournaments`, {
      name: 'Tournoi',
      format: 'CUSTOM',
      capacity: count,
    });
    const base = `/groups/${group.id}/tournaments/${(created.body as { id: string }).id}`;
    const ids: string[] = [];
    for (const name of NAMES.slice(0, count)) {
      const r = await admin.request('POST', `${base}/registrations`, { name });
      ids.push((r.body as { id: string }).id);
    }
    await admin.request('PATCH', base, { status: 'CHECK_IN' });
    for (const id of ids) {
      await admin.request('PATCH', `${base}/registrations/${id}`, { presence: 'PRESENT' });
    }
    return { admin, base };
  }

  it('joue des matchs à 4 avec 3 qualifiés jusqu’au vainqueur', async () => {
    const r = await ready(8);
    expect((await r.admin.request('POST', `${r.base}/draw`, { composition: EIGHT })).status).toBe(
      201,
    );
    const view = async () => (await r.admin.request('GET', `${r.base}/draw`)).body as View;
    for (let phase = 0; phase < 3; phase++) {
      for (const m of (await view()).phases[phase]!) {
        const reply = await r.admin.request('PUT', `${r.base}/matches/${m.id}/result`, {
          qualified: m.slots.slice(0, m.qualifiers).map((s) => s.playerId),
        });
        expect(reply.status, m.id).toBe(200);
      }
    }
    expect((await view()).champion).not.toBeNull();
  });

  it('accepte trois forfaits dans un match à 4', async () => {
    const r = await ready(4);
    await r.admin.request('POST', `${r.base}/draw`, {
      composition: [[{ size: 4, qualifiers: 1 }]],
    });
    const [m] = ((await r.admin.request('GET', `${r.base}/draw`)).body as View).phases[0]!;
    const players = m!.slots.map((s) => s.playerId);
    const reply = await r.admin.request('PUT', `${r.base}/matches/${m!.id}/result`, {
      qualified: [players[0]],
      forfeits: players.slice(1),
    });
    expect(reply.status).toBe(200);
  });

  it('refuse des matchs différents dans une même phase', async () => {
    const r = await ready(5);
    const reply = await r.admin.request('POST', `${r.base}/draw`, {
      composition: [[duel, trio], [duel]],
    });
    expect(reply.status).toBe(400);
    expect((reply.body as { message: string }).message).toMatch(/identiques/);
  });
});
