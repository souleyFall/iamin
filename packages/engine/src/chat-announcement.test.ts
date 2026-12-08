import { describe, expect, it } from 'vitest';
import { formatAnnouncement } from './chat';

const url = 'https://iamin.fr/t/abc';

describe('message d’annonce', () => {
  it('tient en trois lignes : le tournoi, l’invitation, le lien', () => {
    expect(formatAnnouncement({ title: 'Coupe\ndu vendredi', url })).toBe(
      `Coupe du vendredi\nInscriptions ouvertes ! Inscris-toi ici 👇\n${url}`,
    );
  });

  it('suit la langue du tournoi', () => {
    expect(formatAnnouncement({ title: 'Cup', url, locale: 'en' })).toContain('Sign-ups are open');
    expect(formatAnnouncement({ title: 'Copa', url, locale: 'es' })).toContain('Apúntate');
  });
});
