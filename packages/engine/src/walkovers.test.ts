import { describe, expect, it } from 'vitest';
import { buildBracket, resolveBracket, type Bracket } from './bracket';
import { buildLeague, computeStandings } from './league';
import { bracketResults, leagueResults } from './walkovers';

const isGhost = (id: string) => id.startsWith('fictif');

/** Tableau à 4 écrit à la main : on choisit qui tombe sur qui. */
const four = (a: string, b: string, c: string, d: string): Bracket => ({
  seed: 's',
  draw: [a, b, c, d],
  size: 4,
  byes: 0,
  rounds: [
    [
      {
        id: 'R1M1',
        round: 1,
        index: 1,
        a: { kind: 'player', playerId: a },
        b: { kind: 'player', playerId: b },
      },
      {
        id: 'R1M2',
        round: 1,
        index: 2,
        a: { kind: 'player', playerId: c },
        b: { kind: 'player', playerId: d },
      },
    ],
    [
      {
        id: 'R2M1',
        round: 2,
        index: 1,
        a: { kind: 'winner-of', matchId: 'R1M1' },
        b: { kind: 'winner-of', matchId: 'R1M2' },
      },
    ],
  ],
});

describe('élimination : qui tombe sur un joueur fictif gagne d’office', () => {
  it('fait passer le joueur réel, de quelque côté qu’il soit', () => {
    const bracket = four('ana', 'fictif1', 'fictif2', 'bob');
    const { results, walkovers } = bracketResults(bracket, {}, isGhost);
    expect(walkovers).toEqual(['R1M1', 'R1M2']);
    expect(resolveBracket(bracket, results).rounds[1]?.[0]).toMatchObject({
      a: 'ana',
      b: 'bob',
      status: 'ready',
    });
  });

  it('enchaîne : deux fictifs entre eux, puis le joueur réel passe encore', () => {
    const bracket = four('ana', 'bob', 'fictif1', 'fictif2');
    // Rien à passer d'office en finale tant qu'ana et bob n'ont pas joué.
    expect(bracketResults(bracket, {}, isGhost).walkovers).toEqual(['R1M2']);
    // Une fois la demi-finale saisie, la finale contre un fictif se gagne d'office.
    const after = bracketResults(bracket, { R1M1: { a: 0, b: 1 } }, isGhost);
    expect(after.walkovers).toEqual(['R1M2', 'R2M1']);
    expect(resolveBracket(bracket, after.results).champion).toBe('bob');
  });

  it('lit un résultat saisi après un tour gagné d’office', () => {
    const bracket = four('ana', 'fictif1', 'fictif2', 'bob');
    const { results, walkovers } = bracketResults(bracket, { R2M1: { a: 1, b: 0 } }, isGhost);
    expect(walkovers).toEqual(['R1M1', 'R1M2']);
    expect(resolveBracket(bracket, results).champion).toBe('ana');
  });

  it('un champion est toujours un joueur réel, quel que soit le tirage', () => {
    for (let n = 0; n < 40; n++) {
      const bracket = buildBracket(
        ['ana', 'bob', 'fictif1', 'fictif2', 'fictif3', 'fictif4'],
        `g${n}`,
      );
      let results: Record<string, { a: number; b: number }> = {};
      for (let i = 0; i < 8; i++) {
        const view = resolveBracket(bracket, bracketResults(bracket, results, isGhost).results);
        const next = view.rounds.flat().find((m) => m.status === 'ready');
        if (!next) break;
        results = { ...results, [next.id]: { a: 1, b: 0 } };
      }
      const end = resolveBracket(bracket, bracketResults(bracket, results, isGhost).results);
      expect(['ana', 'bob'], `graine g${n}`).toContain(end.champion);
    }
  });

  it('au tirage, ne met jamais deux fictifs face à face quand les réels tiennent la moitié du tableau', () => {
    for (const [reals, ghosts] of [
      [2, 2],
      [3, 1],
      [4, 2],
      [4, 4],
      [5, 3],
      [9, 7],
    ] as const) {
      const ids = [
        ...Array.from({ length: reals }, (_, i) => `joueur${i}`),
        ...Array.from({ length: ghosts }, (_, i) => `fictif${i}`),
      ];
      for (let n = 0; n < 30; n++) {
        const bracket = buildBracket(ids, `g${n}`, { fictitious: isGhost });
        for (const m of bracket.rounds[0]!) {
          const facing = [m.a, m.b].filter((s) => s.kind === 'player' && isGhost(s.playerId));
          expect(facing.length, `${reals} réels, ${ghosts} fictifs, g${n}, ${m.id}`).toBeLessThan(
            2,
          );
        }
      }
    }
  });

  it('le hasard décide toujours quels réels tombent sur un fictif', () => {
    const lucky = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const bracket = buildBracket(['ana', 'bob', 'cleo', 'fictif1'], `g${n}`, {
        fictitious: isGhost,
      });
      for (const m of bracket.rounds[0]!) {
        if (m.a.kind !== 'player' || m.b.kind !== 'player') continue;
        if (isGhost(m.a.playerId)) lucky.add(m.b.playerId);
        if (isGhost(m.b.playerId)) lucky.add(m.a.playerId);
      }
    }
    expect([...lucky].sort()).toEqual(['ana', 'bob', 'cleo']);
  });

  it('ne change rien sans joueur fictif', () => {
    const bracket = four('ana', 'bob', 'cleo', 'dan');
    expect(bracketResults(bracket, {}, isGhost)).toEqual({ results: {}, walkovers: [] });
  });
});

describe('ligue : un joueur fictif perd tous ses matchs contre les réels', () => {
  const players = ['ana', 'bob', 'fictif1', 'fictif2', 'fictif3', 'fictif4', 'fictif5', 'fictif6'];
  const league = buildLeague(players, 'graine');
  const matches = league.rounds.flat();

  it('donne la victoire au réel avec le score de forfait', () => {
    const { results, walkovers } = leagueResults(league, {}, isGhost, 2);
    for (const m of matches) {
      if (isGhost(m.a) === isGhost(m.b)) continue;
      expect(results[m.id]).toEqual(isGhost(m.a) ? { a: 0, b: 2 } : { a: 2, b: 0 });
    }
    // Seul le match entre les deux réels reste à jouer.
    expect(walkovers).toHaveLength(matches.length - 1);
  });

  it('les réels restent devant tous les fictifs, même le battu', () => {
    const real = matches.find((m) => !isGhost(m.a) && !isGhost(m.b))!;
    const { results } = leagueResults(league, { [real.id]: { a: 1, b: 0 } }, isGhost, 1);
    const standings = computeStandings(league, results);
    expect(standings.complete).toBe(true);
    expect(standings.rows.slice(0, 2).map((r) => r.playerId)).toEqual([real.a, real.b]);
  });
});
