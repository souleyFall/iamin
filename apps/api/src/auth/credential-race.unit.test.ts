import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { HttpException, UnauthorizedException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { maskSecretPaths } from '../logging/client-errors.controller';
import { AuthService } from './auth.service';
import { hashPassword, sha256 } from './crypto';
import { LoginThrottle } from './login-throttle';
import { MfaService } from './mfa.service';

/**
 * Pistes 1 à 4 de l'audit : fausses dépendances, aucun accès à une base. Les courses sont
 * déclenchées à la main, à l'endroit exact où l'audit les situe.
 */
const PASSWORD = randomBytes(18).toString('base64url');

async function fakeUser(over: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    username: 'alice',
    platoUsername: 'Alice',
    role: Role.MEMBER,
    passwordHash: await hashPassword(PASSWORD),
    totpEnabledAt: null,
    ...over,
  };
}

describe('piste 1 : session ouverte pendant un changement de mot de passe', () => {
  it('refuse et supprime la session créée après la révocation', async () => {
    const user = await fakeUser();
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      user: { findUnique: vi.fn(() => Promise.resolve({ ...user })) },
      session: { deleteMany },
    };
    const sessions = {
      // La révocation (nouvelle empreinte) survient entre la vérification et l'insertion.
      create: vi.fn(() => {
        user.passwordHash = 'nouvelle-empreinte';
        return Promise.resolve({
          token: 'jeton-factice',
          csrfToken: 'c',
          expiresAt: new Date(),
          elevatedUntil: null,
        });
      }),
    };
    const security = { record: vi.fn(), recordOnce: vi.fn() };
    const auth = new AuthService(
      prisma as never,
      sessions as never,
      {} as never,
      security as never,
    );

    await expect(auth.login('alice', PASSWORD)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(deleteMany).toHaveBeenCalledWith({ where: { tokenHash: sha256('jeton-factice') } });
  });
});

describe('piste 2 : verrou par compte et rafale concurrente', () => {
  it('ne vérifie pas plus de 50 mots de passe faux, même lancés en même temps', async () => {
    const user = await fakeUser();
    const prisma = { user: { findUnique: vi.fn(() => Promise.resolve(user)) } };
    const security = { record: vi.fn(), recordOnce: vi.fn() };
    const auth = new AuthService(prisma as never, {} as never, {} as never, security as never);

    const attempts = Array.from({ length: 60 }, (_, i) =>
      auth.login('alice', 'mauvais-mot-de-passe', { ip: `10.0.0.${i}` }).catch((e: unknown) => e),
    );
    const results = await Promise.all(attempts);

    const verified = results.filter((e) => e instanceof UnauthorizedException).length;
    const refused = results.filter(
      (e) => e instanceof HttpException && e.getStatus() === 429,
    ).length;
    expect(verified).toBeLessThanOrEqual(50);
    expect(verified + refused).toBe(60);
  }, 60_000);

  it('rend sa place au compteur quand la connexion réussit', () => {
    const throttle = new LoginThrottle(2);
    throttle.recordFailure('k');
    throttle.recordFailure('k');
    expect(throttle.isLocked('k')).toBe(true);
    throttle.release('k');
    expect(throttle.isLocked('k')).toBe(false);
    throttle.release('inconnu'); // sans effet, sans erreur
  });
});

describe('piste 3 : désactivation de la double authentification', () => {
  it('verrouille le compte après trop de mots de passe faux, quel que soit le suivant', async () => {
    const user = await fakeUser({ totpEnabledAt: new Date() });
    const prisma = { user: { findUniqueOrThrow: vi.fn(() => Promise.resolve(user)) } };
    const mfa = new MfaService({} as never, prisma as never, {} as never, {} as never);

    let locked = 0;
    for (let i = 0; i < 12; i++) {
      await mfa.disable('u1', 'mauvais-mot-de-passe', '000000').catch((e: unknown) => {
        if (e instanceof HttpException && e.getStatus() === 429) locked++;
      });
    }
    expect(locked).toBeGreaterThan(0);
    // Même le bon mot de passe ne répond plus : la réponse ne permet pas de le distinguer.
    await expect(mfa.disable('u1', PASSWORD, '000000')).rejects.toMatchObject({ status: 429 });
  }, 60_000);
});

describe('piste 4 : jetons dans les chemins de pages', () => {
  it.each([
    ['/invitation/abc123-DEF_x', '/invitation/:jeton'],
    ['/reinitialisation/abc123', '/reinitialisation/:jeton'],
    ['/t/mon-slug-secret', '/t/:jeton'],
  ])('masque %s', (path, masked) => {
    expect(maskSecretPaths(path)).toBe(masked);
  });

  it('masque aussi un chemin cité dans un message ou une pile d’appels', () => {
    const text = 'Erreur sur https://exemple.test/invitation/SECRET et /t/AUTRE?x=1 fin';
    const out = maskSecretPaths(text);
    expect(out).not.toContain('SECRET');
    expect(out).not.toContain('AUTRE');
  });

  it('laisse les autres chemins intacts', () => {
    expect(maskSecretPaths('/apercu')).toBe('/apercu');
  });
});
