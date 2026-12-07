import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ClientQuota } from './client-quota';
import { PublicTournamentsController } from './tournaments.controller';
import type { TournamentsService } from './tournaments.service';

const SLUG = 'a'.repeat(22);

describe('ClientQuota', () => {
  it('borne chaque clé sur la fenêtre, et rend la place rendue', () => {
    let now = 0;
    const quota = new ClientQuota(2, 1000, () => now);
    const first = quota.take('x');
    expect(first).toBeDefined();
    expect(quota.take('x')).toBeDefined();
    expect(quota.take('x')).toBeUndefined();
    expect(quota.take('y')).toBeDefined();
    first?.();
    expect(quota.take('x')).toBeDefined();
    now = 1001;
    expect(quota.take('x')).toBeDefined();
  });
});

describe('inscription publique : part par client', () => {
  const controller = (register: () => Promise<unknown>) =>
    new PublicTournamentsController({ register } as unknown as TournamentsService);

  it('refuse la 41e inscription d’une même adresse, pas celle d’une autre', async () => {
    const c = controller(() => Promise.resolve({}));
    for (let i = 0; i < 40; i++) await c.register(SLUG, { name: `j${i}` }, '10.0.0.1');
    await expect(c.register(SLUG, { name: 'trop' }, '10.0.0.1')).rejects.toThrow(HttpException);
    await expect(c.register(SLUG, { name: 'autre' }, '10.0.0.2')).resolves.toBeDefined();
  });

  it('ne compte pas une inscription refusée', async () => {
    let fail = true;
    const c = controller(() => (fail ? Promise.reject(new Error('doublon')) : Promise.resolve({})));
    for (let i = 0; i < 40; i++) {
      await expect(c.register(SLUG, { name: 'x' }, '10.0.0.1')).rejects.toThrow('doublon');
    }
    fail = false;
    await expect(c.register(SLUG, { name: 'y' }, '10.0.0.1')).resolves.toBeDefined();
  });
});
