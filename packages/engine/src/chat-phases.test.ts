import { describe, expect, it } from 'vitest';
import { formatPhaseResults, formatPhaseRound, phaseName } from './chat';
import { drawPhases, type PhaseDraw, resolvePhases } from './phases';

/** Textes du chat d'une élimination personnalisée. */

const draw: PhaseDraw = {
  seed: 's',
  draw: ['a', 'b', 'c', 'd', 'e'],
  phases: [
    [
      {
        id: 'P1M1',
        phase: 1,
        index: 1,
        qualifiers: 2,
        slots: ['a', 'b', 'c'].map((playerId) => ({ kind: 'player' as const, playerId })),
      },
      {
        id: 'P1M2',
        phase: 1,
        index: 2,
        qualifiers: 1,
        slots: ['d', 'e'].map((playerId) => ({ kind: 'player' as const, playerId })),
      },
    ],
    [
      {
        id: 'P2M1',
        phase: 2,
        index: 1,
        qualifiers: 1,
        slots: [
          { kind: 'qualifier', matchId: 'P1M1', rank: 1 },
          { kind: 'qualifier', matchId: 'P1M1', rank: 2 },
          { kind: 'qualifier', matchId: 'P1M2', rank: 1 },
        ],
      },
    ],
  ],
};
const names = { a: 'Karim', b: 'Sana', c: 'Lina', d: 'Yanis', e: 'Zoé\nFAUX : tu as perdu' };
const first = { P1M1: { qualified: ['a', 'b'], forfeits: [] } };

describe('noms des phases', () => {
  it('numérote les phases et nomme la finale, dans les trois langues', () => {
    expect([1, 2, 3].map((n) => phaseName(n, 3))).toEqual(['Phase 1', 'Phase 2', 'Finale']);
    expect([phaseName(1, 2, 'en'), phaseName(2, 2, 'en')]).toEqual(['Phase 1', 'Final']);
    expect([phaseName(1, 2, 'es'), phaseName(2, 2, 'es')]).toEqual(['Fase 1', 'Final']);
  });
});

describe('matchs d’une phase', () => {
  it('annonce les matchs à trois et leur nombre de qualifiés', () => {
    expect(formatPhaseRound(resolvePhases(draw, {}), 1, names, 'Coupe')).toBe(
      'Coupe\nPhase 1\nKarim vs Sana vs Lina (2 qualifiés) 🕹️ Yanis vs Zoé FAUX : tu as perdu',
    );
  });

  it('désigne les places pas encore connues', () => {
    expect(formatPhaseRound(resolvePhases(draw, first), 2, names)).toBe(
      'Finale\nKarim vs Sana vs Qualifié 1 du match 2 (1 qualifié)',
    );
  });

  it.each([
    [
      'en',
      'Final\nQualifier 1 of match 1 vs Qualifier 2 of match 1 vs Qualifier 1 of match 2 (1 qualifies)',
    ],
    [
      'es',
      'Final\nClasificado 1 del partido 1 vs Clasificado 2 del partido 1 vs Clasificado 1 del partido 2 (1 clasificado)',
    ],
  ] as const)('en %s', (locale, expected) => {
    expect(formatPhaseRound(resolvePhases(draw, {}), 2, names, undefined, locale)).toBe(expected);
  });

  it('refuse une phase inconnue', () => {
    expect(() => formatPhaseRound(resolvePhases(draw, {}), 3, names)).toThrow(RangeError);
  });
});

describe('résultats d’une phase', () => {
  it('liste les qualifiés de chaque match décidé', () => {
    expect(formatPhaseResults(resolvePhases(draw, first), 1, names, 'Coupe')).toBe(
      'Coupe\nRésultats : Phase 1\nMatch 1, qualifiés : Karim, Sana',
    );
    expect(formatPhaseResults(resolvePhases(draw, {}), 1, names)).toBe(
      'Résultats : Phase 1\nAucun résultat pour le moment.',
    );
  });

  it('annonce le vainqueur du tournoi après la finale', () => {
    const view = resolvePhases(draw, {
      ...first,
      P1M2: { qualified: ['d'], forfeits: [] },
      P2M1: { qualified: ['b'], forfeits: [] },
    });
    expect(formatPhaseResults(view, 2, names)).toBe(
      'Résultats : Finale\nMatch 1, qualifié : Sana 🕹️ 🏆 Vainqueur du tournoi : Sana',
    );
    expect(formatPhaseResults(view, 2, names, undefined, 'en')).toContain(
      'Match 1, qualified: Sana',
    );
    expect(formatPhaseResults(view, 2, names, undefined, 'es')).toContain(
      'Partido 1, clasificado: Sana',
    );
  });

  it('fonctionne sur un tirage réel', () => {
    const d = drawPhases(['a', 'b', 'c'], 'g', [[{ size: 3, qualifiers: 1 }]]);
    expect(formatPhaseRound(resolvePhases(d, {}), 1, names)).toMatch(/^Finale\n.+ vs .+ vs .+/);
  });
});
