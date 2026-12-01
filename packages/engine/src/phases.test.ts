import { describe, expect, it } from 'vitest';
import { EngineError } from './bracket';
import {
  assertComposition,
  type Composition,
  defaultComposition,
  drawPhases,
  type MatchSpec,
} from './phases';

const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const isGhost = (id: string) => id.startsWith('fictif');

const duel: MatchSpec = { size: 2, qualifiers: 1 };
const trio: MatchSpec = { size: 3, qualifiers: 1 };
const trio2: MatchSpec = { size: 3, qualifiers: 2 };

/** L'exemple de la conception, à 7 joueurs. */
const seven: Composition = [[trio2, duel, duel], [duel, duel], [duel]];

describe('composition préremplie', () => {
  it('met des matchs à 2, un match à 3 si le nombre est impair, jusqu’à la finale', () => {
    expect(defaultComposition(2)).toEqual([[duel]]);
    expect(defaultComposition(3)).toEqual([[trio]]);
    expect(defaultComposition(5)).toEqual([[duel, trio], [duel]]);
    expect(defaultComposition(7)).toEqual([[duel, duel, trio], [trio]]);
  });

  it('est toujours valide, de 2 à 256 joueurs', () => {
    for (let n = 2; n <= 256; n++) {
      expect(() => assertComposition(defaultComposition(n), n), `${n}`).not.toThrow();
    }
  });
});

describe('composition refusée', () => {
  it('accepte l’exemple à 7 : 4 places en phase 2, finale à 2', () => {
    expect(() => assertComposition(seven, 7)).not.toThrow();
  });

  it.each<[string, Composition, number, RegExp]>([
    ['vide', [], 4, /au moins une phase/],
    ['phase sans match', [[]], 4, /Phase 1/],
    ['somme fausse', [[duel, duel], [duel]], 5, /Phase 1 .*5 joueurs, pas 4/],
    ['somme fausse plus loin', [[duel, duel], [trio]], 4, /Phase 2 .*2 joueurs, pas 3/],
    ['à 2, 2 qualifiés', [[{ size: 2, qualifiers: 2 }]], 2, /Phase 1/],
    ['match à 4', [[{ size: 4, qualifiers: 1 } as unknown as MatchSpec]], 4, /Phase 1/],
    ['dernière phase à deux matchs', [[duel, duel]], 4, /dernière phase/],
    ['finale à 2 qualifiés', [[trio2]], 3, /dernière phase/],
    ['phase après le vainqueur', [[duel], [duel]], 2, /Phase 2 .*il ne reste qu’un joueur/],
  ])('%s', (_label, composition, count, message) => {
    expect(() => assertComposition(composition, count)).toThrow(EngineError);
    expect(() => assertComposition(composition, count)).toThrow(message);
  });
});

describe('tirage', () => {
  it('se rejoue à l’identique, quel que soit l’ordre des inscriptions', () => {
    const a = drawPhases(players(7), 'graine', seven);
    const b = drawPhases([...players(7)].reverse(), 'graine', seven);
    expect(a).toEqual(b);
    expect(a).not.toEqual(drawPhases(players(7), 'autre', seven));
  });

  it('place chaque joueur une seule fois en phase 1, aux tailles composées', () => {
    const d = drawPhases(players(7), 'graine', seven);
    const first = d.phases[0]!;
    expect(first.map((m) => [m.id, m.slots.length, m.qualifiers])).toEqual([
      ['P1M1', 3, 2],
      ['P1M2', 2, 1],
      ['P1M3', 2, 1],
    ]);
    const placed = first.flatMap((m) =>
      m.slots.map((s) => (s.kind === 'player' ? s.playerId : '')),
    );
    expect(placed).toEqual(d.draw);
    expect([...placed].sort()).toEqual(players(7).sort());
    expect(d.phases.map((p) => p.map((m) => m.slots.length))).toEqual([[3, 2, 2], [2, 2], [2]]);
  });

  it('fait descendre chaque place de qualifié une seule fois', () => {
    const d = drawPhases(players(7), 'graine', seven);
    const sources = d.phases[1]!.flatMap((m) =>
      m.slots.map((s) => (s.kind === 'qualifier' ? `${s.matchId}#${s.rank}` : '')),
    );
    expect(sources.sort()).toEqual(['P1M1#1', 'P1M1#2', 'P1M2#1', 'P1M3#1']);
  });

  it.each<[string, Composition, number]>([
    ['pair au début', seven, 7],
    ['pair après les simples', [[duel, duel, duel, trio2], [duel, trio], [duel]], 9],
    [
      'une paire et trois simples vers un match à 2 et un à 3',
      [[trio2, duel, duel, duel], [duel, trio], [duel]],
      9,
    ],
  ])('sépare les deux qualifiés d’un même match (%s)', (_label, composition, count) => {
    for (let n = 0; n < 40; n++) {
      const d = drawPhases(players(count), `g${n}`, composition);
      for (const m of d.phases[1]!) {
        const from = m.slots.map((s) => (s.kind === 'qualifier' ? s.matchId : ''));
        expect(new Set(from).size, m.id).toBe(from.length);
      }
    }
  });

  it('refuse une graine vide, un doublon ou une composition pour un autre nombre', () => {
    expect(() => drawPhases(players(7), ' ', seven)).toThrow(EngineError);
    expect(() => drawPhases(['a', 'a'], 'g', [[duel]])).toThrow(EngineError);
    expect(() => drawPhases(players(6), 'g', seven)).toThrow(EngineError);
  });

  it('répartit les fictifs un par match, en dernière position', () => {
    const ids = ['ana', 'bob', 'cleo', 'dan', 'eve', 'fictif1', 'fictif2'];
    for (let n = 0; n < 30; n++) {
      const d = drawPhases(ids, `g${n}`, seven, { fictitious: isGhost });
      for (const m of d.phases[0]!) {
        const ghosts = m.slots.map((s) => s.kind === 'player' && isGhost(s.playerId));
        expect(ghosts.filter(Boolean).length).toBeLessThanOrEqual(1);
        if (ghosts.includes(true)) expect(ghosts.at(-1)).toBe(true);
      }
    }
  });

  it('en met un deuxième seulement quand chaque match en a un', () => {
    const ids = ['ana', 'bob', 'fictif1', 'fictif2', 'fictif3', 'fictif4', 'fictif5'];
    for (let n = 0; n < 30; n++) {
      const d = drawPhases(ids, `g${n}`, seven, { fictitious: isGhost });
      for (const m of d.phases[0]!) {
        const ghosts = m.slots.filter((s) => s.kind === 'player' && isGhost(s.playerId));
        expect(ghosts.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('laisse le hasard décider quels réels tombent sur un fictif', () => {
    const reals = ['ana', 'bob', 'cleo', 'dan', 'eve', 'fay'];
    const met = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const d = drawPhases([...reals, 'fictif1'], `g${n}`, seven, { fictitious: isGhost });
      for (const m of d.phases[0]!) {
        const ids = m.slots.map((s) => (s.kind === 'player' ? s.playerId : ''));
        if (ids.some(isGhost)) for (const id of ids) if (!isGhost(id)) met.add(id);
      }
    }
    expect([...met].sort()).toEqual(reals);
  });
});
