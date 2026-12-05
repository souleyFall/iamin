import { describe, expect, it } from 'vitest';
import {
  assertComposition,
  canFinish,
  type Composition,
  defaultComposition,
  drawPhases,
  type MatchSpec,
  phaseOptions,
  playableAround,
  resolvePhases,
} from './phases';

/** D38 : dans une phase tous les matchs sont identiques, et un match réunit 2, 3 ou 4 joueurs. */

const spec = (size: 2 | 3 | 4, qualifiers: 1 | 2 | 3 = 1): MatchSpec => ({ size, qualifiers });
const times = (n: number, m: MatchSpec) => Array.from({ length: n }, () => ({ ...m }));
const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

describe('règles d’une composition', () => {
  it('accepte des matchs à 4, avec 1 à 3 qualifiés', () => {
    expect(() => assertComposition([[spec(4)]], 4)).not.toThrow();
    expect(() =>
      assertComposition([times(2, spec(4, 3)), times(2, spec(3)), [spec(2)]], 8),
    ).not.toThrow();
    expect(() => assertComposition([[spec(4, 3)], [spec(3)]], 4)).not.toThrow();
  });

  it('refuse des matchs différents dans une même phase', () => {
    expect(() => assertComposition([[spec(2), spec(2), spec(3)], [spec(3)]], 7)).toThrow(
      /Phase 1 : tous les matchs doivent être identiques/,
    );
    expect(() => assertComposition([[spec(3), spec(3, 2)], [spec(3)]], 6)).toThrow(/identiques/);
  });

  it('refuse autant de qualifiés que de joueurs', () => {
    expect(() => assertComposition([[{ size: 3, qualifiers: 3 }]], 3)).toThrow(/Phase 1/);
  });
});

describe('ce que l’écran peut proposer', () => {
  it('dit quels nombres de joueurs mènent à un vainqueur', () => {
    const yes = [2, 3, 4, 6, 8, 9, 12, 16];
    const no = [1, 5, 7, 10, 11];
    expect(yes.filter((n) => !canFinish(n))).toEqual([]);
    expect(no.filter(canFinish)).toEqual([]);
  });

  it('ne propose que des réglages qui permettent de finir', () => {
    // À 9 : des matchs à 3. Avec 2 qualifiés il en resterait 6, qui se jouent encore.
    expect(phaseOptions(9)).toEqual([spec(3), spec(3, 2)]);
    // À 8 : jamais 4 matchs à 2 puis 5 qualifiés ; 6 (à 4, 3 qualifiés) se joue.
    expect(phaseOptions(8)).toEqual([spec(2), spec(4), spec(4, 2), spec(4, 3)]);
    expect(phaseOptions(7)).toEqual([]);
  });

  it('indique les nombres voisins qui se jouent', () => {
    expect(playableAround(7)).toEqual({ lower: 6, upper: 8 });
    expect(playableAround(11)).toEqual({ lower: 9, upper: 12 });
    expect(playableAround(2)).toEqual({ lower: 2, upper: 2 });
  });

  it('préremplit une composition valide pour tout nombre qui se joue', () => {
    for (let n = 2; n <= 256; n++) {
      if (!canFinish(n)) continue;
      expect(() => assertComposition(defaultComposition(n), n), `${n}`).not.toThrow();
    }
    expect(defaultComposition(6)).toEqual([times(3, spec(2)), [spec(3)]]);
    expect(defaultComposition(9)).toEqual([times(3, spec(3)), [spec(3)]]);
    expect(() => defaultComposition(7)).toThrow(/7 joueurs/);
  });
});

describe('matchs à 4', () => {
  const composition: Composition = [times(2, spec(4, 3)), times(2, spec(3)), [spec(2)]];

  it('tire et fait avancer trois qualifiés jusqu’au vainqueur', () => {
    const d = drawPhases(players(8), 'graine', composition);
    expect(d.phases.map((p) => p.map((m) => m.slots.length))).toEqual([[4, 4], [3, 3], [2]]);
    const results: Record<string, { qualified: string[]; forfeits: string[] }> = {};
    for (let phase = 0; phase < 3; phase++) {
      for (const m of resolvePhases(d, results).phases[phase]!) {
        results[m.id] = {
          qualified: m.slots.slice(0, m.qualifiers).map((s) => s.playerId!),
          forfeits: [],
        };
      }
    }
    expect(resolvePhases(d, results).champion).not.toBeNull();
  });

  it('avec un fictif et 3 qualifiés, le match est gagné d’office', () => {
    const ids = [...players(7), 'fictif'];
    const isGhost = (id: string) => id === 'fictif';
    const d = drawPhases(ids, 'graine', composition, { fictitious: isGhost });
    const walked = resolvePhases(d, {}, isGhost).phases[0]!.filter((m) => m.status === 'walkover');
    expect(walked).toHaveLength(1);
    expect(walked[0]!.qualified).toHaveLength(3);
    expect(walked[0]!.qualified).not.toContain('fictif');
  });
});
