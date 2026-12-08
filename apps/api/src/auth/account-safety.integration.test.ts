/**
 * Changement de mot de passe et désactivation de la double authentification : ce qui doit
 * s'arrêter avec eux, et les essais simultanés. Vraie API, vraie base `…_test`.
 */
import type { HttpException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MfaService } from './mfa.service';
import {
  Client,
  createUser,
  randomPassword,
  resetDatabase,
  startApp,
  testDatabaseUrl,
  type TestApp,
} from './test-harness';

if (!testDatabaseUrl) {
  console.warn('⚠ TEST_DATABASE_URL absent : les tests d’intégration du compte sont ignorés.');
}

const PASSWORD = randomPassword();

describe.skipIf(!testDatabaseUrl)('protection du compte (base réelle)', () => {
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

  it('changer son mot de passe annule le lien de réinitialisation déjà émis', async () => {
    await createUser(t.prisma, {
      username: 'owner',
      password: PASSWORD,
      role: Role.PLATFORM_OWNER,
    });
    await createUser(t.prisma, { username: 'karim', password: PASSWORD, role: Role.MEMBER });
    await client().request('POST', '/auth/reset-requests', { username: 'karim' });
    const ticket = await t.prisma.resetTicket.findFirstOrThrow();
    const owner = client();
    expect((await owner.login('owner', PASSWORD)).status).toBe(200);
    const issued = await owner.request('POST', `/reset-tickets/${ticket.id}/issue`);
    const { token } = issued.body as { token: string };

    const karim = client();
    expect((await karim.login('karim', PASSWORD)).status).toBe(200);
    const changed = await karim.request('POST', '/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: randomPassword(),
    });
    expect(changed.status).toBe(204);

    const late = await client().request('POST', '/auth/reset', {
      token,
      newPassword: randomPassword(),
    });
    expect(late.status).toBe(400);
    expect((await t.prisma.resetTicket.findFirstOrThrow()).status).toBe('CLOSED');
  });

  it('des essais de désactivation simultanés sont comptés avant d’être vérifiés', async () => {
    await createUser(t.prisma, {
      username: 'karim',
      password: PASSWORD,
      role: Role.MEMBER,
      mfa: true,
    });
    // Appel direct au service : la limite par adresse ne joue pas, seul le verrou du compte reste.
    const service = t.app.get(MfaService);
    const { id } = await t.prisma.user.findFirstOrThrow();

    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => service.disable(id, randomPassword(), '000000')),
    );
    const statuses = results.map((r) =>
      r.status === 'rejected' ? (r.reason as HttpException).getStatus() : 200,
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(25);
  });

  it('des codes de secours essayés en même temps sont comptés avant d’être vérifiés', async () => {
    const user = await createUser(t.prisma, {
      username: 'samia',
      password: PASSWORD,
      role: Role.MEMBER,
      mfa: true,
    });
    const service = t.app.get(MfaService);

    const results = await Promise.allSettled(
      Array.from({ length: 30 }, () => service.verify(user, 'AAAAA-AAAAA')),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  });
});
