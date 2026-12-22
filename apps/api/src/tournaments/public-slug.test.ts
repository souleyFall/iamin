import { describe, expect, it } from 'vitest';
import { newPublicSlug, publicSlugSchema } from './public-slug';

describe('lien public du tournoi', () => {
  it('fait 8 caractères, lisibles dans une adresse', () => {
    for (let i = 0; i < 50; i += 1) expect(newPublicSlug()).toMatch(/^[A-Za-z0-9_-]{8}$/);
  });

  it('ne se répète pas d’un tirage à l’autre', () => {
    const seen = new Set(Array.from({ length: 1000 }, () => newPublicSlug()));
    expect(seen.size).toBe(1000);
  });

  it('accepte les nouveaux liens courts ET les anciens liens de 22 caractères', () => {
    expect(publicSlugSchema.safeParse('aB3dE9xQ').success).toBe(true);
    expect(publicSlugSchema.safeParse('aB3dE9xQaB3dE9xQaB3dE9').success).toBe(true);
  });

  it('refuse ce qui ne peut pas être un lien', () => {
    for (const bad of ['', 'abc', 'aB3dE9x', 'aB3dE9x!', 'aB3d E9xQ', 'x'.repeat(65)]) {
      expect(publicSlugSchema.safeParse(bad).success).toBe(false);
    }
  });
});
