import { describe, expect, it } from 'vitest';
import { buildBracket, resolveBracket, withThirdPlace } from './bracket';
import { formatBracketResults, formatStandings, LOCALES } from './chat';
import { buildLeague, computeStandings } from './league';
import type { RewardRule } from './rewards';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const names = Object.fromEntries(ids(8).map((id, i) => [id, `Joueur${i + 1}`]));
const rules: RewardRule[] = [
  { place: 1, currency: 'PIPS', amount: 100 },
  { place: 2, currency: 'PIPS', amount: 60 },
  { place: 3, currency: 'COINS', amount: 20 },
  { place: 4, currency: 'COINS', amount: 5 },
];

function finished() {
  const bracket = withThirdPlace(buildBracket(ids(4), 's'), true);
  const results = {
    R1M1: { a: 1, b: 0 },
    R1M2: { a: 1, b: 0 },
    R2M1: { a: 1, b: 0 },
    THIRD: { a: 1, b: 0 },
  };
  return resolveBracket(bracket, results);
}

describe('chat : récompenses', () => {
  it('ajoute 💎 et 🪙 à côté de chaque place du podium', () => {
    const text = formatBracketResults(finished(), 3, names, 'Coupe', 'fr', rules);
    expect(text).toMatch(/🏆 Vainqueur du tournoi : Joueur\d \(💎 100\)/);
    expect(text).toMatch(/🥈 2e : Joueur\d \(💎 60\)/);
    expect(text).toMatch(/🥉 3e : Joueur\d \(🪙 20\)/);
    expect(text).toMatch(/4e : Joueur\d \(🪙 5\)/);
    // Le symbole voisin U+1FA8E (un coffre, très récent) ne doit jamais remplacer la pièce.
    expect(text).not.toContain(String.fromCodePoint(0x1fa8e));
    expect(text.split('\n').length).toBeLessThanOrEqual(3);
  });

  it('sans barème, le texte est inchangé', () => {
    expect(formatBracketResults(finished(), 3, names, 'Coupe')).toBe(
      formatBracketResults(finished(), 3, names, 'Coupe', 'fr', []),
    );
  });

  it.each(LOCALES)('reste à trois lignes au plus (%s)', (locale) => {
    const r = finished();
    for (let round = 1; round <= r.rounds.length; round += 1) {
      expect(
        formatBracketResults(r, round, names, 'Coupe', locale, rules).split('\n').length,
      ).toBeLessThanOrEqual(3);
    }
  });

  it('ligue : le classement final annonce la récompense de chaque place', () => {
    const league = buildLeague(ids(3), 's');
    const scores = Object.fromEntries(league.rounds.flat().map((m) => [m.id, { a: 2, b: 0 }]));
    const done = computeStandings(league, scores);
    const text = formatStandings(done, names, 'Ligue', 'fr', rules);
    expect(text).toMatch(/1\. Joueur\d \d+ pts? \(💎 100\)/);
    expect(text).toMatch(/3\. Joueur\d \d+ pts? \(🪙 20\)/);
    // En cours de saison : rien n'est dû.
    const partial = computeStandings(league, {});
    expect(formatStandings(partial, names, 'Ligue', 'fr', rules)).not.toContain('💎');
  });
});
