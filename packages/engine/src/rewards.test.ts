import { describe, expect, it } from 'vitest';
import { buildBracket, EngineError, resolveBracket, withThirdPlace } from './bracket';
import {
  assertRewards,
  awardsFor,
  bracketRanking,
  CURRENCY_SYMBOL,
  leagueRanking,
  maxRewardPlaces,
  type RewardRule,
} from './rewards';
import { buildLeague, computeStandings } from './league';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

/** Joue tout le tableau, A gagnant chaque match. */
function played(n: number, third: boolean, skip: string[] = []) {
  const bracket = withThirdPlace(buildBracket(ids(n), 's'), third);
  const results: Record<string, { a: number; b: number }> = {};
  for (let guard = 0; guard < 60; guard++) {
    const next = resolveBracket(bracket, results)
      .rounds.flat()
      .find((m) => m.status === 'ready' && !skip.includes(m.id));
    if (!next) break;
    results[next.id] = { a: 1, b: 0 };
  }
  return resolveBracket(bracket, results);
}

describe('maxRewardPlaces', () => {
  it('élimination : 2 places, ou 4 avec le match pour la 3e place (pas de 3e inventé)', () => {
    expect(maxRewardPlaces({ format: 'ELIMINATION', capacity: 8, thirdPlace: false })).toBe(2);
    expect(maxRewardPlaces({ format: 'ELIMINATION', capacity: 8, thirdPlace: true })).toBe(4);
    expect(maxRewardPlaces({ format: 'ELIMINATION', capacity: 2, thirdPlace: false })).toBe(2);
  });
  it('ligue : toutes les places ; personnalisée : aucune', () => {
    expect(maxRewardPlaces({ format: 'LEAGUE', capacity: 6, thirdPlace: false })).toBe(6);
    expect(maxRewardPlaces({ format: 'CUSTOM', capacity: 9, thirdPlace: false })).toBe(0);
  });
});

describe('assertRewards', () => {
  const ok: RewardRule[] = [
    { place: 1, currency: 'PIPS', amount: 100 },
    { place: 2, currency: 'COINS', amount: 50 },
  ];
  it('accepte une liste vide ou des places consécutives dès la 1re', () => {
    expect(() => assertRewards([], 4)).not.toThrow();
    expect(() => assertRewards(ok, 4)).not.toThrow();
  });
  it.each([
    ['trop de places', [...ok, { place: 3, currency: 'PIPS', amount: 1 }], 2],
    ['place manquante', [{ place: 2, currency: 'PIPS', amount: 1 }], 4],
    ['place en double', [ok[0], ok[0]], 4],
    ['montant nul', [{ place: 1, currency: 'PIPS', amount: 0 }], 4],
    ['montant décimal', [{ place: 1, currency: 'PIPS', amount: 1.5 }], 4],
    ['montant énorme', [{ place: 1, currency: 'PIPS', amount: 10_000_000 }], 4],
    ['monnaie inconnue', [{ place: 1, currency: 'EUR', amount: 5 }], 4],
  ])('refuse : %s', (_label, rules, max) => {
    expect(() => assertRewards(rules as RewardRule[], max)).toThrow(EngineError);
  });
});

describe('classement', () => {
  it('élimination avec 3e place : 1er, 2e, 3e et 4e (perdant du match pour la 3e place)', () => {
    const r = played(4, true);
    const third = r.rounds.at(-1)?.[0];
    expect(bracketRanking(r)).toEqual([
      r.podium.first,
      r.podium.second,
      r.podium.third,
      third?.winner === third?.a ? third?.b : third?.a,
    ]);
  });
  it('sans 3e place : 1er et 2e seulement', () => {
    const r = played(4, false);
    expect(bracketRanking(r)).toEqual([r.podium.first, r.podium.second, null, null]);
  });
  it('rien tant que la finale n’est pas jouée', () => {
    const r = played(4, true, ['R2M1', 'THIRD']);
    expect(bracketRanking(r).every((x) => x === null)).toBe(true);
  });
  it('ligue : le classement final, seulement quand tous les matchs sont joués', () => {
    const league = buildLeague(ids(3), 's');
    const scores = Object.fromEntries(league.rounds.flat().map((m) => [m.id, { a: 2, b: 0 }]));
    const done = computeStandings(league, scores);
    expect(leagueRanking(done)).toEqual(done.rows.map((r) => r.playerId));
    expect(leagueRanking(computeStandings(league, {}))).toEqual([]);
  });
});

describe('awardsFor', () => {
  const rules: RewardRule[] = [
    { place: 1, currency: 'PIPS', amount: 100 },
    { place: 2, currency: 'PIPS', amount: 60 },
    { place: 3, currency: 'COINS', amount: 20 },
  ];
  it('attribue chaque place à son joueur, dans la monnaie de la place', () => {
    expect(awardsFor(rules, ['a', 'b', 'c'])).toEqual([
      { place: 1, playerId: 'a', currency: 'PIPS', amount: 100 },
      { place: 2, playerId: 'b', currency: 'PIPS', amount: 60 },
      { place: 3, playerId: 'c', currency: 'COINS', amount: 20 },
    ]);
  });
  it('saute une place sans joueur (3e pas jouée, fictif) et ne décale personne', () => {
    expect(awardsFor(rules, ['a', 'b', null]).map((a) => a.playerId)).toEqual(['a', 'b']);
    expect(awardsFor(rules, ['a', null, 'c']).map((a) => a.playerId)).toEqual(['a', 'c']);
    expect(awardsFor(rules, [])).toEqual([]);
  });
  it('ne donne rien sans barème', () => {
    expect(awardsFor([], ['a', 'b'])).toEqual([]);
  });
});

describe('symboles', () => {
  it('💎 pour les pips, 🪙 pour les coins', () => {
    expect(CURRENCY_SYMBOL).toEqual({ PIPS: '💎', COINS: '🪙' });
  });

  it('les points de code sont ceux du diamant (U+1F48E) et de la pièce (U+1FA99)', () => {
    // Un symbole voisin (U+1FA8E, un coffre) avait été pris pour la pièce : il n'est affiché
    // correctement que sur les appareils très récents.
    expect(CURRENCY_SYMBOL.PIPS.codePointAt(0)).toBe(0x1f48e);
    expect(CURRENCY_SYMBOL.COINS.codePointAt(0)).toBe(0x1fa99);
  });
});
