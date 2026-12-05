import { EngineError } from './bracket';
import { createRandom, shuffle } from './prng';

/**
 * Élimination directe personnalisée (D36, D38) : l'organisation compose les phases au tirage. Les
 * matchs réunissent 2, 3 ou 4 joueurs, tous identiques dans une phase. Elle choisit la FORME du parcours, jamais qui
 * affronte qui : la phase 1 est tirée au hasard, et les chemins suivants découlent de la forme.
 * Le tableau classique (`bracket.ts`) ne change pas.
 */

export type MatchSize = 2 | 3 | 4;
export type Qualifiers = 1 | 2 | 3;

export interface MatchSpec {
  size: MatchSize;
  qualifiers: Qualifiers;
}

/** Une liste de matchs par phase, la dernière étant la finale. */
export type Composition = MatchSpec[][];

export type PhaseSlot =
  | { kind: 'player'; playerId: string }
  /** `rank` : 1 pour le qualifié placé le plus haut dans le match, puis 2 et 3. */
  | { kind: 'qualifier'; matchId: string; rank: Qualifiers };

export interface PhaseMatch {
  /** Identifiant stable, par exemple `P1M3` (phase 1, match 3). */
  id: string;
  phase: number;
  index: number;
  qualifiers: Qualifiers;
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
  [2, 3, 4].includes(m.size) && [1, 2, 3].includes(m.qualifiers) && m.qualifiers < m.size;

/**
 * La forme tient-elle debout : `players` joueurs jusqu'à un seul vainqueur. Les phases mélangées des
 * tirages d'avant D38 passent ici, pour qu'ils se rejouent et se vérifient toujours.
 */
function assertShape(composition: Composition, players: number, firstPhase: number): void {
  if (composition.length === 0) throw new EngineError('Composez au moins une phase.');
  let entrants = players;
  composition.forEach((matches, i) => {
    const phase = firstPhase + i;
    if (entrants < 2) {
      throw new EngineError(
        `Phase ${phase} : il ne reste qu’un joueur, la phase précédente était la finale.`,
      );
    }
    if (matches.length === 0 || !matches.every(validSpec)) {
      throw new EngineError(
        `Phase ${phase} : un match réunit 2, 3 ou 4 joueurs, avec moins de qualifiés que de joueurs.`,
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

/**
 * Ce qu'on accepte pour de NOUVELLES phases (D38) : la forme tient, et tous les matchs d'une phase
 * sont identiques. `firstPhase` : numéro de la première phase composée, quand on recompose.
 */
export function assertComposition(composition: Composition, players: number, firstPhase = 1): void {
  assertShape(composition, players, firstPhase);
  composition.forEach((matches, i) => {
    const head = matches[0] as MatchSpec;
    if (matches.some((m) => m.size !== head.size || m.qualifiers !== head.qualifiers)) {
      throw new EngineError(`Phase ${firstPhase + i} : tous les matchs doivent être identiques.`);
    }
  });
}

/** Tous les réglages, du plus courant au moins courant : l'ordre de préférence du préremplissage. */
const SPECS: readonly MatchSpec[] = [
  { size: 2, qualifiers: 1 },
  { size: 3, qualifiers: 1 },
  { size: 4, qualifiers: 1 },
  { size: 3, qualifiers: 2 },
  { size: 4, qualifiers: 2 },
  { size: 4, qualifiers: 3 },
];

const known = new Map<number, boolean>([[1, true]]);

const leadsOn = (entrants: number, spec: MatchSpec): boolean =>
  entrants % spec.size === 0 && finishes((entrants / spec.size) * spec.qualifiers);

// Il y a toujours moins de qualifiés que de joueurs : la récursion se termine.
function finishes(entrants: number): boolean {
  let answer = known.get(entrants);
  if (answer === undefined) {
    answer = SPECS.some((spec) => leadsOn(entrants, spec));
    known.set(entrants, answer);
  }
  return answer;
}

/** Peut-on mener `players` joueurs à un seul vainqueur avec des phases uniformes ? */
export const canFinish = (players: number): boolean => players >= 2 && finishes(players);

/** Les réglages possibles pour une phase de `entrants` joueurs : aucun ne mène à une impasse. */
export const phaseOptions = (entrants: number): MatchSpec[] =>
  SPECS.filter((spec) => entrants >= 2 && leadsOn(entrants, spec))
    .map((spec) => ({ ...spec }))
    .sort((a, b) => a.size - b.size || a.qualifiers - b.qualifiers);

/** Les nombres de joueurs jouables les plus proches, en dessous et au-dessus. */
export function playableAround(players: number): { lower: number; upper: number } {
  let lower = Math.max(2, players);
  while (!canFinish(lower)) lower--;
  let upper = Math.max(2, players);
  while (!canFinish(upper)) upper++;
  return { lower, upper };
}

/** Le préremplissage : des duels tant que ça tombe juste, sinon le réglage suivant. */
export function defaultComposition(players: number): Composition {
  if (!canFinish(players)) {
    throw new EngineError(`Aucune composition ne tombe juste avec ${players} joueurs.`);
  }
  const composition: Composition = [];
  let entrants = players;
  while (entrants > 1) {
    const spec = SPECS.find((candidate) => leadsOn(entrants, candidate)) as MatchSpec;
    composition.push(Array.from({ length: entrants / spec.size }, () => ({ ...spec })));
    entrants = (entrants / spec.size) * spec.qualifiers;
  }
  return composition;
}

const matchId = (phase: number, index: number) => `P${phase}M${index}`;

/**
 * Les places d'une phase, remplies par les qualifiés de la précédente. Les matchs qui qualifient le
 * plus de joueurs sont placés d'abord, et chaque qualifié va dans le match qui a le plus de places libres, hors celui de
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
  // Tri stable : à nombre égal, l'ordre des matchs est gardé (les tirages publiés se rejouent).
  const sources = [...previous].sort((a, b) => b.qualifiers - a.qualifiers);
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
        rank: rank as Qualifiers,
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
  // La forme seulement : rejouer un tirage publié doit marcher, même mélangé (avant D38).
  assertShape(composition, playerIds.length, 1);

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

// ---------------------------------------------------------------------------------------------
// Résultats
// ---------------------------------------------------------------------------------------------

/** Ce qu'on enregistre pour un match : qui se qualifie, et qui a déclaré forfait. Pas de score. */
export interface PhaseResult {
  qualified: string[];
  forfeits: string[];
}

export type PhaseResults = Readonly<Record<string, PhaseResult>>;

export interface ResolvedPhaseSlot {
  /** `null` tant que le match qui fournit cette place n'est pas terminé. */
  playerId: string | null;
  /** D'où vient la place ; `null` en phase 1. */
  from: { matchId: string; rank: Qualifiers } | null;
}

export interface ResolvedPhaseMatch {
  id: string;
  phase: number;
  index: number;
  qualifiers: Qualifiers;
  slots: ResolvedPhaseSlot[];
  /** `walkover` : gagné d'office contre des fictifs, jamais enregistré. */
  status: 'waiting' | 'ready' | 'done' | 'walkover';
  /** Dans l'ordre des positions du match ; vide tant qu'il n'est pas décidé. */
  qualified: string[];
  forfeits: string[];
}

export interface ResolvedPhaseDraw {
  phases: ResolvedPhaseMatch[][];
  champion: string | null;
  walkovers: string[];
}

type IsGhost = (playerId: string) => boolean;
const noGhost: IsGhost = () => false;

const playersOf = (m: ResolvedPhaseMatch): string[] =>
  m.slots.flatMap((s) => (s.playerId === null ? [] : [s.playerId]));

const distinct = (ids: string[]) => new Set(ids).size === ids.length;

function assertResult(
  match: PhaseMatch,
  players: string[],
  result: PhaseResult,
  isGhost: IsGhost,
): void {
  const { qualified, forfeits } = result;
  if ([...qualified, ...forfeits].some((id) => !players.includes(id))) {
    throw new EngineError(`${match.id} : une personne désignée ne joue pas ce match.`);
  }
  if (forfeits.some(isGhost)) {
    throw new EngineError(`${match.id} : un joueur fictif ne déclare pas forfait.`);
  }
  if (!distinct(forfeits) || forfeits.length > players.length - match.qualifiers) {
    throw new EngineError(`${match.id} : trop de forfaits pour ce match.`);
  }
  if (qualified.length !== match.qualifiers || !distinct(qualified)) {
    throw new EngineError(`${match.id} : nombre de qualifiés attendu : ${match.qualifiers}.`);
  }
  if (qualified.some((id) => forfeits.includes(id))) {
    throw new EngineError(`${match.id} : un forfait ne peut pas se qualifier.`);
  }
  if (qualified.some(isGhost)) {
    throw new EngineError(`${match.id} : un joueur fictif ne passe pas devant un joueur réel.`);
  }
}

/**
 * Avec `lenient`, un résultat devenu illisible est ignoré au lieu d'être refusé : cela sert à voir ce
 * qu'une correction changerait dans les matchs suivants.
 */
function resolve(
  d: PhaseDraw,
  stored: PhaseResults,
  isGhost: IsGhost,
  lenient: boolean,
): ResolvedPhaseDraw {
  if (!lenient) {
    const known = new Set(d.phases.flat().map((m) => m.id));
    for (const id of Object.keys(stored)) {
      if (!known.has(id)) throw new EngineError(`Résultat pour un match inconnu : ${id}.`);
    }
  }
  const done = new Map<string, string[]>();
  const walkovers: string[] = [];

  const phases = d.phases.map((phase) =>
    phase.map((match): ResolvedPhaseMatch => {
      const slots = match.slots.map((slot): ResolvedPhaseSlot =>
        slot.kind === 'player'
          ? { playerId: slot.playerId, from: null }
          : {
              playerId: done.get(slot.matchId)?.[slot.rank - 1] ?? null,
              from: { matchId: slot.matchId, rank: slot.rank },
            },
      );
      const out: ResolvedPhaseMatch = {
        id: match.id,
        phase: match.phase,
        index: match.index,
        qualifiers: match.qualifiers,
        slots,
        status: 'waiting',
        qualified: [],
        forfeits: [],
      };
      const result = stored[match.id];
      const players = playersOf(out);
      if (players.length < slots.length) {
        if (result && !lenient) {
          throw new EngineError(`${match.id} n’a pas encore ses joueurs : résultat refusé.`);
        }
        return out;
      }
      const inOrder = (ids: string[]) => players.filter((id) => ids.includes(id));
      const reals = players.filter((id) => !isGhost(id));
      if (reals.length < players.length && reals.length <= match.qualifiers) {
        if (result && !lenient) {
          throw new EngineError(`${match.id} est gagné d’office : il n’y a rien à saisir.`);
        }
        const fillers = players.filter(isGhost).slice(0, match.qualifiers - reals.length);
        out.status = 'walkover';
        out.qualified = inOrder([...reals, ...fillers]);
        walkovers.push(match.id);
      } else if (result) {
        try {
          assertResult(match, players, result, isGhost);
        } catch (error) {
          if (!lenient) throw error;
          out.status = 'ready';
          return out;
        }
        out.status = 'done';
        out.qualified = inOrder(result.qualified);
        out.forfeits = inOrder(result.forfeits);
      } else {
        out.status = 'ready';
        return out;
      }
      done.set(match.id, out.qualified);
      return out;
    }),
  );

  const final = phases[phases.length - 1]?.[0];
  return { phases, champion: final?.qualified[0] ?? null, walkovers };
}

/** Applique les résultats saisis et les victoires d'office. Fonction pure. */
export function resolvePhases(
  d: PhaseDraw,
  stored: PhaseResults,
  isGhost: IsGhost = noGhost,
): ResolvedPhaseDraw {
  return resolve(d, stored, isGhost, false);
}

/**
 * Les qualifiés quand les forfaits suffisent à décider le match : il reste juste assez de joueurs
 * réels. `null` tant qu'il reste quelque chose à jouer, ou si les forfaits sont trop nombreux.
 */
export function decidedByForfeits(
  match: ResolvedPhaseMatch,
  forfeits: string[],
  isGhost: IsGhost = noGhost,
): string[] | null {
  const players = playersOf(match);
  if (players.length < match.slots.length || forfeits.length === 0) return null;
  if (forfeits.length > players.length - match.qualifiers) return null;
  const left = players.filter((id) => !forfeits.includes(id) && !isGhost(id));
  return left.length === match.qualifiers ? left : null;
}

const key = (ids: (string | null)[]) => ids.map(String).sort().join('|');

/**
 * Les matchs saisis (présents avant ET après) dont les joueurs changeraient en passant des résultats
 * `before` aux résultats `after`. Seul compte qui joue, pas la position dans le match.
 */
export function changedPlayedMatches(
  d: PhaseDraw,
  before: PhaseResults,
  after: PhaseResults,
  isGhost: IsGhost = noGhost,
): string[] {
  const old = resolve(d, before, isGhost, false).phases.flat();
  const next = resolve(d, after, isGhost, true).phases.flat();
  const seated = (list: ResolvedPhaseMatch[], id: string) =>
    key(list.find((m) => m.id === id)?.slots.map((s) => s.playerId) ?? []);
  return Object.keys(after).filter((id) => id in before && seated(old, id) !== seated(next, id));
}

// ---------------------------------------------------------------------------------------------
// Après le tirage
// ---------------------------------------------------------------------------------------------

const phaseOf = (code: string): number => Number(/^P(\d+)M/.exec(code)?.[1]);

/**
 * La phase `from` et les suivantes sont modifiables tant qu'aucun résultat n'est saisi dans la phase
 * `from − 1` ni après : personne ne sait encore qui y jouera. La phase 1 est figée au tirage.
 */
export function canRecomposeFrom(d: PhaseDraw, from: number, played: Iterable<string>): boolean {
  if (!Number.isInteger(from) || from < 2 || from > d.phases.length) return false;
  return [...played].every((code) => phaseOf(code) < from - 1);
}

/** Remplace la phase `from` et les suivantes, sans toucher au tirage ni aux phases précédentes. */
export function recompose(d: PhaseDraw, from: number, composition: Composition): PhaseDraw {
  if (!Number.isInteger(from) || from < 2 || from > d.phases.length) {
    throw new EngineError('Seules les phases à partir de la deuxième se modifient.');
  }
  const previous = d.phases[from - 2] as PhaseMatch[];
  assertComposition(composition, sum(previous.map((m) => m.qualifiers)), from);
  return {
    ...d,
    phases: [...d.phases.slice(0, from - 1), ...laterPhases(previous, composition, from)],
  };
}

export function replaceInPhases(d: PhaseDraw, outId: string, inId: string): PhaseDraw {
  const swap = (id: string) => (id === outId ? inId : id);
  return {
    ...d,
    draw: d.draw.map(swap),
    phases: d.phases.map((phase) =>
      phase.map((m) => ({
        ...m,
        slots: m.slots.map((s): PhaseSlot =>
          s.kind === 'player' ? { ...s, playerId: swap(s.playerId) } : s,
        ),
      })),
    ),
  };
}

/**
 * `inId` peut-il prendre la place de `outId` ? Non si `outId` figure dans un match saisi, ou si le
 * remplacement changeait les joueurs d'un match saisi (un fictif qui perd sa victoire d'office).
 */
export function canReplaceInPhases(
  d: PhaseDraw,
  outId: string,
  inId: string,
  stored: PhaseResults,
  isGhost: IsGhost = noGhost,
): boolean {
  const seatedBefore = resolve(d, stored, isGhost, false).phases.flat();
  const played = seatedBefore.filter((m) => m.id in stored);
  if (played.some((m) => playersOf(m).includes(outId))) return false;
  const next = resolve(
    replaceInPhases(d, outId, inId),
    stored,
    (id) => id !== inId && isGhost(id),
    true,
  ).phases.flat();
  return played.every((m) => {
    const after = next.find((n) => n.id === m.id);
    return after?.status === 'done' && key(playersOf(after)) === key(playersOf(m));
  });
}
