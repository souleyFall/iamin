import { HttpException } from '@nestjs/common';
import { afterEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../prisma.service';
import { LiveService, MAX_STREAMS_PER_CLIENT } from './live.service';

const prisma = {
  tournament: { findUnique: () => Promise.resolve({ id: 't' }) },
  tournamentEvent: { count: () => Promise.resolve(0) },
} as unknown as PrismaService;

describe('direct : part par client', () => {
  const live = new LiveService(prisma);
  const open = async (client: string) => (await live.stream('slug', client)).subscribe();
  const subscriptions: { unsubscribe(): void }[] = [];
  afterEach(() => {
    for (const s of subscriptions.splice(0)) s.unsubscribe();
  });

  it('refuse au-delà du plafond d’un client, sans gêner les autres', async () => {
    for (let i = 0; i < MAX_STREAMS_PER_CLIENT; i++) subscriptions.push(await open('a'));
    await expect(open('a')).rejects.toThrow(HttpException);
    subscriptions.push(await open('b'));
    subscriptions.shift()?.unsubscribe();
    subscriptions.push(await open('a'));
  });

  it('tient aussi quand les ouvertures arrivent en même temps', async () => {
    const streams = await Promise.all(
      Array.from({ length: MAX_STREAMS_PER_CLIENT + 10 }, () => live.stream('slug', 'a')),
    );
    for (const s of streams) subscriptions.push(s.subscribe());
    expect(live.openStreams).toBe(MAX_STREAMS_PER_CLIENT);
  });
});
