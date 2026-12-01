import { EngineError } from './bracket';
import { createRandom, shuffle } from './prng';

/**
 * Élimination directe personnalisée (D36) : l'organisation compose les phases au tirage, avec des
 * matchs à 2 ou à 3 qui qualifient 1 ou 2 joueurs. Elle choisit la FORME du parcours, jamais qui
 * affronte qui : la phase 1 est tirée au hasard, et les chemins suivants découlent de la forme.
 * Le tableau classique (`bracket.ts`) ne change pas.
 */

export interface MatchSpec {
  size: 2 | 3;
  qualifiers: 1 | 2;
}

/** Une liste de matchs par phase, la dernière étant la finale. */
export type Composition = MatchSpec[][];

export type PhaseSlot =
  | { kind: 'player'; playerId: string }
  /** `rank` : 1 pour le qualifié placé le plus haut dans le match, 2 pour l'autre. */
  | { kind: 'qualifier'; matchId: string; rank: 1 | 2 };

export interface PhaseMatch {
  /** Identifiant stable, par exemple `P1M3` (phase 1, match 3). */
  id: string;
  phase: number;
  index: number;
  qualifiers: 1 | 2;
  slots: PhaseSlot[];
}

export interface PhaseDraw {
  seed: string;
  /** Les joueurs dans l'ordre des places de la phase 1. */
  draw: string[];
  phases: PhaseMatch[][];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const validSpec = (m: MatchSpec) =>
  (m.size === 2 || m.size === 3) &&
  (m.qualifiers === 1 || m.qualifiers === 2) &&
  m.qualifiers < m.size;

/** Lève une `EngineError` si la composition ne mène pas `players` joueurs à un seul vainqueur. */
export function assertComposition(composition: Composition, players: number): void {
  if (composition.length === 0) throw new EngineError('Composez au moins une phase.');
  let entrants = players;
  composition.forEach((matches, i) => {
    const phase = i + 1;
    if (entrants < 2) {
      throw new EngineError(
        `Phase ${phase} : il ne reste qu’un joueur, la phase précédente était la finale.`,
      );
    }
    if (matches.length === 0 || !matches.every(validSpec)) {
      throw new EngineError(
        `Phase ${phase} : un match se joue à 2 avec 1 qualifié, ou à 3 avec 1 ou 2 qualifiés.`,
      );
    }
    const places = sum(matches.map((m) => m.size));
    if (places !== entrants) {
      throw new EngineError(
        `Phase ${phase} : les matchs doivent réunir ${entrants} joueurs, pas ${places}.`,
      );
    }
    entrants = sum(matches.map((m) => m.qualifiers));
  });
  const last = composition[composition.length - 1] as MatchSpec[];
  if (last.length !== 1 || last[0]?.qualifiers !== 1) {
    throw new EngineError('La dernière phase doit être un seul match avec 1 qualifié.');
  }
}

/** Des matchs à 2, un match à 3 si le nombre est impair, un qualifié par match. */
export function defaultComposition(players: number): Composition {
  const duel: MatchSpec = { size: 2, qualifiers: 1 };
  const composition: Composition = [];
  let entrants = players;
  while (entrants > 3) {
    const odd = entrants % 2 === 1;
    const matches = Array.from({ length: (entrants - (odd ? 3 : 0)) / 2 }, () => ({ ...duel }));
    if (odd) matches.push({ size: 3, qualifiers: 1 });
    composition.push(matches);
    entrants = matches.length;
  }
  composition.push([{ size: entrants === 3 ? 3 : 2, qualifiers: 1 }]);
  return composition;
}

const matchId = (phase: number, index: number) => `P${phase}M${index}`;

/**
 * Les places d'une phase, remplies par les qualifiés de la précédente. Les matchs à 2 qualifiés sont
 * placés d'abord, et chaque qualifié va dans le match qui a le plus de places libres, hors celui de
 * l'autre qualifié de son match : deux qualifiés d'un même match sont séparés chaque fois que la forme
 * le permet.
 */
function wire(previous: PhaseMatch[], specs: MatchSpec[], phase: number): PhaseMatch[] {
  const matches: PhaseMatch[] = specs.map((spec, i) => ({
    id: matchId(phase, i + 1),
    phase,
    index: i + 1,
    qualifiers: spec.qualifiers,
    slots: [],
  }));
  const free = specs.map((spec) => spec.size as number);
  const sources = [
    ...previous.filter((m) => m.qualifiers === 2),
    ...previous.filter((m) => m.qualifiers === 1),
  ];
  for (const source of sources) {
    const taken = new Set<number>();
    for (let rank = 1; rank <= source.qualifiers; rank++) {
      const open = free.map((_, i) => i).filter((i) => (free[i] as number) > 0);
      const apart = open.filter((i) => !taken.has(i));
      const target = (apart.length > 0 ? apart : open).reduce((best, i) =>
        (free[i] as number) > (free[best] as number) ? i : best,
      );
      taken.add(target);
      free[target] = (free[target] as number) - 1;
      (matches[target] as PhaseMatch).slots.push({
        kind: 'qualifier',
        matchId: source.id,
        rank: rank as 1 | 2,
      });
    }
  }
  return matches;
}

function laterPhases(first: PhaseMatch[], specs: Composition, firstNumber: number): PhaseMatch[][] {
  const phases: PhaseMatch[][] = [];
  let previous = first;
  specs.forEach((matches, i) => {
    previous = wire(previous, matches, firstNumber + i);
    phases.push(previous);
  });
  return phases;
}

/**
 * Tire au sort les places de la phase 1. Vérifiable comme le tableau classique : les identifiants
 * sont triés avant le mélange, donc seuls la graine, la liste, la composition et les fictifs
 * comptent. Les fictifs sont répartis un par match (dans un ordre de matchs tiré au sort) avant
 * qu'un match en reçoive un deuxième, et occupent les dernières places de leur match.
 */
export function drawPhases(
  playerIds: readonly string[],
  seed: string,
  composition: Composition,
  options: { fictitious?: (playerId: string) => boolean } = {},
): PhaseDraw {
  if (seed.trim() === '') throw new EngineError('La graine du tirage est obligatoire.');
  if (playerIds.length < 2) throw new EngineError('Il faut au moins 2 joueurs.');
  if (new Set(playerIds).size !== playerIds.length) {
    throw new EngineError('Un joueur apparaît plusieurs fois dans la liste.');
  }
  assertComposition(composition, playerIds.length);

  const random = createRandom(seed);
  const shuffled = shuffle(
    [...playerIds].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)),
    random,
  );
  const isGhost = options.fictitious ?? (() => false);
  const reals = shuffled.filter((id) => !isGhost(id));
  const ghosts = shuffled.filter(isGhost);

  const [head, ...rest] = composition as [MatchSpec[], ...MatchSpec[][]];
  const order = shuffle(
    head.map((_, i) => i),
    random,
  );
  const ghostsOf = head.map(() => [] as string[]);
  let turn = 0;
  for (const ghost of ghosts) {
    const full = (i: number) => (ghostsOf[i] as string[]).length >= (head[i] as MatchSpec).size;
    while (full(order[turn % order.length] as number)) turn++;
    (ghostsOf[order[turn % order.length] as number] as string[]).push(ghost);
    turn++;
  }

  let next = 0;
  const first: PhaseMatch[] = head.map((spec, i) => {
    const bots = ghostsOf[i] as string[];
    const seated = reals.slice(next, next + spec.size - bots.length);
    next += seated.length;
    return {
      id: matchId(1, i + 1),
      phase: 1,
      index: i + 1,
      qualifiers: spec.qualifiers,
      slots: [...seated, ...bots].map((playerId) => ({ kind: 'player' as const, playerId })),
    };
  });

  return {
    seed,
    draw: first.flatMap((m) => m.slots.map((s) => (s.kind === 'player' ? s.playerId : ''))),
    phases: [first, ...laterPhases(first, rest, 2)],
  };
}
