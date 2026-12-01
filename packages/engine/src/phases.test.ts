import { describe, expect, it } from 'vitest';
import { EngineError } from './bracket';
import {
  assertComposition,
  canRecomposeFrom,
  canReplaceInPhases,
  changedPlayedMatches,
  type Composition,
  decidedByForfeits,
  defaultComposition,
  drawPhases,
  type MatchSpec,
  type PhaseDraw,
  type PhaseResult,
  type PhaseResults,
  type PhaseSlot,
  recompose,
  replaceInPhases,
  resolvePhases,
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

// ---------------------------------------------------------------------------------------------
// Résultats
// ---------------------------------------------------------------------------------------------

const player = (playerId: string): PhaseSlot => ({ kind: 'player', playerId });
const from = (matchId: string, rank: 1 | 2 = 1): PhaseSlot => ({
  kind: 'qualifier',
  matchId,
  rank,
});
const match = (id: string, qualifiers: 1 | 2, ...slots: PhaseSlot[]) => ({
  id,
  phase: Number(id[1]),
  index: Number(id[3]),
  qualifiers,
  slots,
});
const won = (...qualified: string[]): PhaseResult => ({ qualified, forfeits: [] });

/** Parcours à 7 écrit à la main : on choisit qui tombe sur qui. */
const hand = (a: string[]): PhaseDraw => {
  const [p1, p2, p3, p4, p5, p6, p7] = a as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  return {
    seed: 's',
    draw: a,
    phases: [
      [
        match('P1M1', 2, player(p1), player(p2), player(p3)),
        match('P1M2', 1, player(p4), player(p5)),
        match('P1M3', 1, player(p6), player(p7)),
      ],
      [
        match('P2M1', 1, from('P1M1', 1), from('P1M2')),
        match('P2M2', 1, from('P1M1', 2), from('P1M3')),
      ],
      [match('P3M1', 1, from('P2M1'), from('P2M2'))],
    ],
  };
};
const names = ['ana', 'bob', 'cleo', 'dan', 'eve', 'fay', 'gus'];
const seat = (d: PhaseDraw, results: PhaseResults, id: string, ghost = isGhost) =>
  resolvePhases(d, results, ghost)
    .phases.flat()
    .find((m) => m.id === id)!;

describe('résultats', () => {
  const d = hand(names);

  it('fait avancer les qualifiés à leur place, dans l’ordre des positions', () => {
    // Saisis à l’envers : le « qualifié 1 » reste la personne placée le plus haut.
    const results = { P1M1: won('cleo', 'ana'), P1M2: won('eve') };
    expect(seat(d, results, 'P1M1')).toMatchObject({ status: 'done', qualified: ['ana', 'cleo'] });
    const next = seat(d, results, 'P2M1');
    expect(next.status).toBe('ready');
    expect(next.slots).toEqual([
      { playerId: 'ana', from: { matchId: 'P1M1', rank: 1 } },
      { playerId: 'eve', from: { matchId: 'P1M2', rank: 1 } },
    ]);
    expect(seat(d, results, 'P2M2')).toMatchObject({
      status: 'waiting',
      slots: [{ playerId: 'cleo' }, { playerId: null }],
    });
  });

  it('désigne le vainqueur après la finale, y compris à trois', () => {
    const final: PhaseDraw = {
      seed: 's',
      draw: ['ana', 'bob', 'cleo'],
      phases: [[match('P1M1', 1, player('ana'), player('bob'), player('cleo'))]],
    };
    expect(resolvePhases(final, {}).champion).toBeNull();
    expect(resolvePhases(final, { P1M1: won('bob') }).champion).toBe('bob');
  });

  it.each<[string, PhaseResults, RegExp]>([
    ['match inconnu', { P9M1: won('ana') }, /inconnu/],
    ['joueurs pas encore connus', { P2M1: won('ana') }, /pas encore/],
    ['pas assez de qualifiés', { P1M1: won('ana') }, /attendu : 2/],
    ['trop de qualifiés', { P1M2: won('dan', 'eve') }, /attendu : 1/],
    ['doublon', { P1M1: won('ana', 'ana') }, /attendu : 2/],
    ['personne extérieure au match', { P1M2: won('ana') }, /ne joue pas/],
    ['forfait coché qualifié', { P1M2: { qualified: ['dan'], forfeits: ['dan'] } }, /forfait/],
    ['forfait extérieur', { P1M2: { qualified: ['dan'], forfeits: ['ana'] } }, /ne joue pas/],
    [
      'trop de forfaits',
      { P1M1: { qualified: ['ana', 'bob'], forfeits: ['bob', 'cleo'] } },
      /forfaits/,
    ],
  ])('refuse : %s', (_label, results, message) => {
    expect(() => resolvePhases(d, results)).toThrow(EngineError);
    expect(() => resolvePhases(d, results)).toThrow(message);
  });
});

describe('joueurs fictifs', () => {
  it('fait passer d’office quand les réels ne dépassent pas les places', () => {
    const d = hand(['ana', 'bob', 'fictif1', 'dan', 'fictif2', 'fictif3', 'fictif4']);
    const view = resolvePhases(d, {}, isGhost);
    // Dès le tirage, le match de phase 2 qui ne réunit qu’un réel est lui aussi décidé.
    expect(view.walkovers).toEqual(['P1M1', 'P1M2', 'P1M3', 'P2M2']);
    expect(view.phases[0]!.map((m) => m.qualified)).toEqual([['ana', 'bob'], ['dan'], ['fictif3']]);
    // Au tour suivant : ana contre dan se joue, bob passe devant le fictif.
    expect(seat(d, {}, 'P2M1').status).toBe('ready');
    expect(seat(d, {}, 'P2M2')).toMatchObject({ status: 'walkover', qualified: ['bob'] });
  });

  it('complète avec des fictifs, dans l’ordre des positions', () => {
    const d = hand(['ana', 'fictif1', 'fictif2', 'dan', 'eve', 'fay', 'gus']);
    expect(seat(d, {}, 'P1M1')).toMatchObject({
      status: 'walkover',
      qualified: ['ana', 'fictif1'],
    });
  });

  it('refuse de saisir un match gagné d’office', () => {
    const d = hand(['ana', 'bob', 'cleo', 'dan', 'fictif1', 'fay', 'gus']);
    expect(() => resolvePhases(d, { P1M2: won('dan') }, isGhost)).toThrow(/d’office/);
  });

  const trio3: PhaseDraw = {
    seed: 's',
    draw: ['ana', 'bob', 'fictif1'],
    phases: [[match('P1M1', 1, player('ana'), player('bob'), player('fictif1'))]],
  };

  it('ne laisse jamais un fictif passer devant un réel, ni le déclarer forfait', () => {
    expect(() => resolvePhases(trio3, { P1M1: won('fictif1') }, isGhost)).toThrow(/fictif/);
    expect(() =>
      resolvePhases(trio3, { P1M1: { qualified: ['ana'], forfeits: ['fictif1'] } }, isGhost),
    ).toThrow(/fictif/);
    expect(() =>
      resolvePhases(trio3, { P1M1: { qualified: ['fictif1'], forfeits: ['ana', 'bob'] } }, isGhost),
    ).toThrow(EngineError);
  });

  it('a toujours un champion réel, quel que soit le tirage', () => {
    const ids = ['ana', 'bob', 'fictif1', 'fictif2', 'fictif3', 'fictif4', 'fictif5'];
    for (let n = 0; n < 40; n++) {
      const d = drawPhases(ids, `g${n}`, seven, { fictitious: isGhost });
      const results: Record<string, PhaseResult> = {};
      for (let i = 0; i < 12; i++) {
        const open = resolvePhases(d, results, isGhost)
          .phases.flat()
          .find((m) => m.status === 'ready');
        if (!open) break;
        const reals = open.slots.map((s) => s.playerId!).filter((id) => !isGhost(id));
        results[open.id] = won(
          ...reals
            .slice(n % 2)
            .concat(reals)
            .slice(0, open.qualifiers),
        );
      }
      expect(['ana', 'bob'], `graine g${n}`).toContain(resolvePhases(d, results, isGhost).champion);
    }
  });
});

describe('forfaits qui décident le match', () => {
  const d = hand(names);

  it('qualifie ceux qui restent quand il en reste juste assez', () => {
    expect(decidedByForfeits(seat(d, {}, 'P1M1'), ['bob'])).toEqual(['ana', 'cleo']);
    expect(decidedByForfeits(seat(d, {}, 'P1M2'), ['dan'])).toEqual(['eve']);
  });

  it('ne décide rien tant qu’il reste du jeu, ni avec trop de forfaits', () => {
    const final: PhaseDraw = {
      seed: 's',
      draw: ['ana', 'bob', 'cleo'],
      phases: [[match('P1M1', 1, player('ana'), player('bob'), player('cleo'))]],
    };
    const m = seat(final, {}, 'P1M1');
    expect(decidedByForfeits(m, ['ana'])).toBeNull();
    expect(decidedByForfeits(seat(d, {}, 'P1M1'), ['ana', 'bob'])).toBeNull();
    expect(decidedByForfeits(seat(d, {}, 'P2M1'), ['ana'])).toBeNull();
  });
});

describe('corriger sans changer les matchs déjà joués', () => {
  const d = hand(names);
  const before = { P1M1: won('ana', 'bob'), P1M2: won('dan'), P2M1: won('ana') };

  it('signale un match saisi dont les joueurs changeraient', () => {
    const after = { ...before, P1M2: won('eve') };
    expect(changedPlayedMatches(d, before, after)).toEqual(['P2M1']);
  });

  it('laisse passer une correction qui ne touche aucun match saisi', () => {
    const after = { ...before, P1M1: won('ana', 'cleo') };
    expect(changedPlayedMatches(d, before, after)).toEqual([]);
  });

  it('signale l’annulation d’un résultat qui a nourri un match saisi', () => {
    const after = { P1M1: before.P1M1, P2M1: before.P2M1 };
    expect(changedPlayedMatches(d, before, after)).toEqual(['P2M1']);
  });

  it('regarde qui joue, pas la position dans le match', () => {
    // Les deux qualifiés vont au même match : changer leur rang ne change pas qui y joue.
    const same: PhaseDraw = {
      seed: 's',
      draw: ['ana', 'bob', 'cleo'],
      phases: [
        [match('P1M1', 2, player('ana'), player('bob'), player('cleo'))],
        [match('P2M1', 1, from('P1M1', 2), from('P1M1', 1))],
      ],
    };
    const results = { P1M1: won('ana', 'bob'), P2M1: won('ana') };
    expect(changedPlayedMatches(same, results, { ...results, P1M1: won('bob', 'ana') })).toEqual(
      [],
    );
  });
});

describe('modifier les phases à venir', () => {
  const d = hand(names);

  it('n’est possible que sans résultat dans la phase précédente ni après', () => {
    expect(canRecomposeFrom(d, 1, [])).toBe(false);
    expect(canRecomposeFrom(d, 2, [])).toBe(true);
    expect(canRecomposeFrom(d, 2, ['P1M2'])).toBe(false);
    expect(canRecomposeFrom(d, 3, ['P1M2'])).toBe(true);
    expect(canRecomposeFrom(d, 3, ['P2M1'])).toBe(false);
    expect(canRecomposeFrom(d, 3, ['P3M1'])).toBe(false);
    expect(canRecomposeFrom(d, 4, [])).toBe(false);
  });

  it('garde les phases précédentes et recalcule les chemins', () => {
    const changed = recompose(d, 2, [[duel, duel], [duel]]);
    expect(changed.phases[0]).toEqual(d.phases[0]);
    expect(changed.draw).toEqual(d.draw);
  });

  it('remplace la suite par une autre forme', () => {
    const changed = recompose(d, 3, [[duel]]);
    expect(changed.phases.slice(0, 2)).toEqual(d.phases.slice(0, 2));
    expect(changed.phases[2]!.map((m) => m.id)).toEqual(['P3M1']);
  });

  it('refuse un mauvais nombre, la phase 1 ou une phase inexistante', () => {
    expect(() => recompose(d, 2, [[trio]])).toThrow(/Phase 2 .*4 joueurs, pas 3/);
    expect(() => recompose(d, 1, seven)).toThrow(EngineError);
    expect(() => recompose(d, 4, [[duel]])).toThrow(EngineError);
  });
});

describe('remplacer un joueur', () => {
  it('fait disparaître la victoire d’office quand un retardataire prend la place du fictif', () => {
    const d = hand(['ana', 'bob', 'cleo', 'dan', 'fictif1', 'fay', 'gus']);
    expect(canReplaceInPhases(d, 'fictif1', 'zoe', {}, isGhost)).toBe(true);
    const changed = replaceInPhases(d, 'fictif1', 'zoe');
    expect(changed.draw).toContain('zoe');
    expect(changed.draw).not.toContain('fictif1');
    expect(seat(changed, {}, 'P1M2')).toMatchObject({ status: 'ready' });
  });

  it('refuse quand un match saisi dépend de la victoire d’office', () => {
    const d = hand(['ana', 'bob', 'cleo', 'dan', 'fictif1', 'fay', 'gus']);
    const results = { P1M1: won('ana', 'bob'), P2M1: won('ana') };
    expect(canReplaceInPhases(d, 'fictif1', 'zoe', results, isGhost)).toBe(false);
    // Un match saisi ailleurs n'empêche rien.
    expect(canReplaceInPhases(d, 'fictif1', 'zoe', { P1M3: won('fay') }, isGhost)).toBe(true);
  });

  it('refuse quand le match du fictif a été joué par les autres', () => {
    expect(canReplaceInPhases(trio3Draw, 'fictif1', 'zoe', { P1M1: won('ana') }, isGhost)).toBe(
      false,
    );
  });

  it('refuse pour une personne qui a déjà joué, accepte sinon', () => {
    const d = hand(names);
    expect(canReplaceInPhases(d, 'dan', 'zoe', { P1M2: won('eve') }, () => false)).toBe(false);
    expect(canReplaceInPhases(d, 'fay', 'zoe', { P1M2: won('eve') }, () => false)).toBe(true);
  });
});

const trio3Draw: PhaseDraw = {
  seed: 's',
  draw: ['ana', 'bob', 'fictif1'],
  phases: [[match('P1M1', 1, player('ana'), player('bob'), player('fictif1'))]],
};
