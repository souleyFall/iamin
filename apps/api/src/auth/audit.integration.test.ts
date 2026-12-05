/**
 * Failles trouvées à l'audit du 2026-12-05 (registre des risques) : chaque test rejoue l'attaque.
 * Même fonctionnement que les autres tests d'intégration : vraie API, vraie base `…_test`.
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
  totpCodeFor,
} from './test-harness';

const PASSWORD = randomPassword();

describe.skipIf(!testDatabaseUrl)('audit de sécurité (base réelle)', () => {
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

  it('le propriétaire ne touche pas aux membres d’un groupe sans ressaisir son code', async () => {
    await createUser(t.prisma, {
      username: 'owner',
      password: PASSWORD,
      role: Role.PLATFORM_OWNER,
    });
    const group = await t.prisma.group.create({ data: { name: 'Groupe A' } });
    const adam = await createUser(t.prisma, {
      username: 'adam',
      password: PASSWORD,
      role: Role.MEMBER,
    });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: adam.id, role: GroupRole.ADMIN },
    });
    const c = client();
    await c.login('owner', PASSWORD);
    // Session volée : ouverte, mais le code n'a pas été donné récemment.
    await t.prisma.session.updateMany({ data: { elevatedUntil: null } });

    const base = `/groups/${group.id}`;
    for (const [method, path, body] of [
      ['POST', `${base}/invitations`, { groupRole: 'SUPER_ADMIN' }],
      ['DELETE', `${base}/invitations/00000000-0000-4000-8000-000000000000`, undefined],
      ['DELETE', `${base}/members/${adam.id}`, undefined],
    ] as const) {
      const reply = await c.request(method, path, body);
      expect(reply.status, `${method} ${path}`).toBe(403);
      expect(reply.body).toMatchObject({ code: 'ELEVATION_REQUIRED' });
    }
    expect(await t.prisma.invitation.count()).toBe(0);
    expect(await t.prisma.groupMember.count()).toBe(1);
    // Lire reste possible sans ressaisie.
    expect((await c.request('GET', base)).status).toBe(200);
  });

  it('un super admin gère toujours son groupe sans code', async () => {
    const group = await t.prisma.group.create({ data: { name: 'Groupe A' } });
    const alice = await createUser(t.prisma, {
      username: 'alice',
      password: PASSWORD,
      role: Role.GROUP_CREATOR,
    });
    await t.prisma.groupMember.create({
      data: { groupId: group.id, userId: alice.id, role: GroupRole.SUPER_ADMIN },
    });
    const c = client();
    await c.login('alice', PASSWORD);
    expect((await c.request('POST', `/groups/${group.id}/invitations`, {})).status).toBe(201);
  });

  const startedLogin = async () =>
    (
      (await client().request('POST', '/auth/login', { username: 'karim', password: PASSWORD }))
        .body as { challenge: string }
    ).challenge;
  const karim = () =>
    createUser(t.prisma, { username: 'karim', password: PASSWORD, role: Role.MEMBER, mfa: true });
  const finish = (challenge: string) =>
    client().request('POST', '/auth/login/mfa', { challenge, code: totpCodeFor('karim') });

  it('changer le mot de passe annule les connexions commencées avec l’ancien', async () => {
    await karim();
    const c = client();
    await c.login('karim', PASSWORD);
    const pending = await startedLogin();
    const changed = await c.request('POST', '/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: randomPassword(),
    });
    expect(changed.status).toBe(204);
    await t.prisma.user.updateMany({ data: { totpLastStep: null } });
    expect((await finish(pending)).status).toBe(401);
  });

  it('réinitialiser le mot de passe annule les connexions commencées avec l’ancien', async () => {
    await createUser(t.prisma, {
      username: 'owner',
      password: PASSWORD,
      role: Role.PLATFORM_OWNER,
    });
    await karim();
    const pending = await startedLogin();
    await client().request('POST', '/auth/reset-requests', { username: 'karim' });
    const owner = client();
    await owner.login('owner', PASSWORD);
    const ticket = await t.prisma.resetTicket.findFirstOrThrow();
    const issued = await owner.request('POST', `/reset-tickets/${ticket.id}/issue`);
    const { token } = issued.body as { token: string };
    const reset = await client().request('POST', '/auth/reset', {
      token,
      newPassword: randomPassword(),
    });
    expect(reset.status).toBe(204);
    expect((await finish(pending)).status).toBe(401);
  });

  it('une session seule ne suffit pas pour activer la double authentification', async () => {
    await createUser(t.prisma, { username: 'lea', password: PASSWORD, role: Role.MEMBER });
    const c = client();
    await c.login('lea', PASSWORD);
    const setup = (body?: object) => c.request('POST', '/auth/mfa/setup', body);

    expect((await setup()).status).toBe(400);
    const wrong = await setup({ password: randomPassword() });
    expect(wrong.status).toBe(400);
    expect(wrong.body).toMatchObject({ message: 'Mot de passe incorrect' });
    const lea = () => t.prisma.user.findUniqueOrThrow({ where: { username: 'lea' } });
    expect((await lea()).totpSecretEnc).toBeNull();

    expect((await setup({ password: PASSWORD })).status).toBe(201);
    expect((await lea()).totpSecretEnc).not.toBeNull();
  });

  it('un corps trop gros est refusé (413), pas traité comme une panne (500)', async () => {
    const reply = await client().request('POST', '/auth/login', { username: 'a'.repeat(200_000) });
    expect(reply.status).toBe(413);
    expect(reply.body).toMatchObject({ statusCode: 413, message: 'Requête trop volumineuse' });
  });
});
