/** `deploy/after-restore.sql` : ce qu'une sauvegarde remet en service doit être refermé. */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { Role } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createUser,
  randomPassword,
  resetDatabase,
  startApp,
  testDatabaseUrl,
  type TestApp,
} from './auth/test-harness';

describe.skipIf(!testDatabaseUrl)('après une restauration (base réelle)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await startApp();
    await resetDatabase(t.prisma);
  });
  afterAll(async () => {
    await t.close();
  });

  it('ferme sessions, défis, invitations non utilisées et liens de réinitialisation', async () => {
    const user = await createUser(t.prisma, {
      username: 'alice',
      password: randomPassword(),
      role: Role.MEMBER,
    });
    const expiresAt = new Date(Date.now() + 3_600_000);
    await t.prisma.session.create({
      data: { tokenHash: 's', csrfToken: 'c', userId: user.id, expiresAt },
    });
    await t.prisma.mfaChallenge.create({ data: { tokenHash: 'm', userId: user.id, expiresAt } });
    await t.prisma.invitation.create({
      data: { tokenHash: 'i', createdById: user.id, platoUsername: 'x', expiresAt },
    });
    await t.prisma.resetTicket.create({ data: { userId: user.id, tokenHash: 'r', expiresAt } });

    // Le fichier entier, comme le fait restore.sh avec psql.
    const run = spawnSync(process.execPath, [
      resolve(process.cwd(), 'node_modules/prisma/build/index.js'),
      'db',
      'execute',
      '--file',
      resolve(process.cwd(), '../../deploy/after-restore.sql'),
      '--url',
      testDatabaseUrl!,
    ]);
    expect(run.status).toBe(0);

    expect(await t.prisma.session.count()).toBe(0);
    expect(await t.prisma.mfaChallenge.count()).toBe(0);
    expect(await t.prisma.invitation.count()).toBe(0);
    expect(await t.prisma.resetTicket.count({ where: { tokenHash: { not: null } } })).toBe(0);
    expect(await t.prisma.user.count()).toBe(1);
  });
});
