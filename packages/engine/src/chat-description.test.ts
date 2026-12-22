import { describe, expect, it } from 'vitest';
import { DESCRIPTION_MAX, formatDescription } from './chat';

const url = 'https://iamin.fr/t/aB3dE9xQ';
const when = 'sam. 27/12 20:30 UTC+1';

describe('description du salon', () => {
  it('met le mot Tournoi, le jeu, la date, l’heure puis le lien, chacun sur sa ligne', () => {
    expect(formatDescription({ title: 'Skull King', when, url })).toBe(
      `Tournoi Skull King\n${when}\n${url}`,
    );
  });

  it('tient dans la limite, sans compter plus de trois retours à la ligne', () => {
    const text = formatDescription({ title: 'Les Aventuriers du Rail', when, url });
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(text.split('\n').length).toBeLessThanOrEqual(4);
  });

  it('raccourcit le nom du jeu, jamais le lien ni la date', () => {
    const text = formatDescription({
      title: 'Un nom de jeu vraiment beaucoup trop long pour la description du salon',
      when,
      url,
    });
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    const [first, second, third] = text.split('\n');
    expect(first).toMatch(/^Tournoi Un nom de jeu.*…$/);
    expect(second).toBe(when);
    expect(third).toBe(url);
  });

  it('ne coupe pas un emoji en deux en raccourcissant', () => {
    const text = formatDescription({ title: '🎲'.repeat(60), when, url });
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });

  it('nettoie le nom : pas de retour à la ligne glissé par l’admin', () => {
    expect(formatDescription({ title: 'Coupe\ndu\tvendredi', when, url })).toBe(
      `Tournoi Coupe du vendredi\n${when}\n${url}`,
    );
  });

  it('ne répète pas le mot quand le nom du tournoi le contient déjà', () => {
    expect(formatDescription({ title: 'Tournoi Mille Bornes', when, url })).toBe(
      `Tournoi Mille Bornes\n${when}\n${url}`,
    );
    expect(formatDescription({ title: 'tournoi du vendredi', when, url }).split('\n')[0]).toBe(
      'tournoi du vendredi',
    );
    // Un mot qui commence pareil n'est pas le mot : « Tournoiement » reçoit « Tournoi » devant.
    expect(formatDescription({ title: 'Tournoiement', when, url }).split('\n')[0]).toBe(
      'Tournoi Tournoiement',
    );
  });

  it('fait tenir « Les Aventuriers du Rail » avec la date courte et son fuseau', () => {
    const text = formatDescription({
      title: 'Les Aventuriers du Rail',
      when: '27/12 20:30 UTC+1',
      url,
    });
    expect(text).toBe(`Tournoi Les Aventuriers du Rail\n27/12 20:30 UTC+1\n${url}`);
    expect(text.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
  });

  it('sans date (anciens tournois), garde le nom et le lien', () => {
    expect(formatDescription({ title: 'Skull King', url })).toBe(`Tournoi Skull King\n${url}`);
  });

  it('suit la langue du tournoi', () => {
    expect(
      formatDescription({ title: 'Cup', url, locale: 'en' }).startsWith('Tournament Cup'),
    ).toBe(true);
    expect(formatDescription({ title: 'Copa', url, locale: 'es' }).startsWith('Torneo Copa')).toBe(
      true,
    );
  });

  it('garde le lien entier même si la place manque pour le nom', () => {
    const long = `https://iamin.fr/t/${'x'.repeat(40)}`;
    const text = formatDescription({ title: 'Skull King', when, url: long });
    expect(text.endsWith(`\n${long}`)).toBe(true);
    expect(text.startsWith('Tournoi')).toBe(true);
  });
});
