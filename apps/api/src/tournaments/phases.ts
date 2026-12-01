import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  canRecomposeFrom,
  canReplaceInPhases,
  changedPlayedMatches,
  type Composition,
  EngineError,
  type PhaseDraw,
  type PhaseResult,
  type PhaseResults,
  recompose,
  resolvePhases,
} from '@iamin/engine';
import type { Prisma } from '@prisma/client';

/**
 * Élimination directe personnalisée (D36), côté base : on lit les résultats propres à ce format et on
 * les confie au moteur. Les règles sont dans `@iamin/engine` (`phases.ts`).
 */

export interface StoredPhaseResult {
  code: string;
  qualifiedIds: string[];
  forfeitIds: string[];
}

export const toPhaseResults = (rows: readonly StoredPhaseResult[]): PhaseResults =>
  Object.fromEntries(
    rows.map((r) => [r.code, { qualified: r.qualifiedIds, forfeits: r.forfeitIds }]),
  );

export const isGhostIn = (ghosts: ReadonlySet<string>) => (id: string) => ghosts.has(id);

/** La première phase encore modifiable, ou `null`. */
export function recomposableFrom(d: PhaseDraw, played: readonly string[]): number | null {
  for (let from = 2; from <= d.phases.length; from++) {
    if (canRecomposeFrom(d, from, played)) return from;
  }
  return null;
}

/** Les fictifs dont un retardataire peut encore prendre la place. */
export function replaceableGhosts(
  d: PhaseDraw,
  ghostsInDraw: readonly string[],
  stored: PhaseResults,
  ghosts: ReadonlySet<string>,
): string[] {
  // Un identifiant qui n'est celui de personne : le retardataire n'est pas encore connu.
  return ghostsInDraw.filter((id) =>
    canReplaceInPhases(d, id, 'nouveau', stored, isGhostIn(ghosts)),
  );
}

export const phaseChampion = (
  d: PhaseDraw,
  stored: PhaseResults,
  ghosts: ReadonlySet<string>,
): string | null => resolvePhases(d, stored, isGhostIn(ghosts)).champion;

export async function phaseRows(db: Prisma.TransactionClient, tournamentId: string) {
  return db.phaseMatchResult.findMany({ where: { tournamentId } });
}

const DOWNSTREAM = 'Un match suivant a déjà un résultat : corrigez-le d’abord';

/**
 * Vérifie un nouveau résultat avant de l'enregistrer : il doit être valable, et ne changer les joueurs
 * d'aucun match déjà saisi. Le moteur juge la validité sur le match et les phases précédentes.
 */
export function assertNewResult(
  d: PhaseDraw,
  stored: PhaseResults,
  code: string,
  result: PhaseResult,
  ghosts: ReadonlySet<string>,
): PhaseResults {
  const isGhost = isGhostIn(ghosts);
  const target = resolvePhases(d, stored, isGhost)
    .phases.flat()
    .find((m) => m.id === code);
  if (target?.status === 'walkover') {
    throw new ConflictException('Ce match est gagné d’office : il n’y a rien à saisir');
  }
  const next = { ...stored, [code]: result };
  const upTo = Object.fromEntries(
    Object.entries(next).filter(([other]) => other === code || phaseOf(other) < phaseOf(code)),
  );
  try {
    resolvePhases(d, upTo, isGhost);
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    if (target?.status === 'waiting') throw new ConflictException(error.message);
    throw new BadRequestException(error.message);
  }
  assertUntouched(d, stored, next, isGhost);
  return next;
}

export function assertUntouched(
  d: PhaseDraw,
  before: PhaseResults,
  after: PhaseResults,
  isGhost: (id: string) => boolean,
): void {
  if (changedPlayedMatches(d, before, after, isGhost).length > 0) {
    throw new ConflictException(DOWNSTREAM);
  }
}

const phaseOf = (code: string): number => Number(/^P(\d+)M/.exec(code)?.[1]);

/** La nouvelle structure, ou la raison pour laquelle ces phases ne se modifient plus. */
export function changedPhases(
  d: PhaseDraw,
  from: number,
  composition: Composition,
  played: readonly string[],
): PhaseDraw {
  // Une phase inexistante est une demande invalide (400) ; une phase fermée est un conflit (409).
  if (from <= d.phases.length && !canRecomposeFrom(d, from, played)) {
    throw new ConflictException(
      'Cette phase ne peut plus être modifiée : des résultats sont déjà saisis',
    );
  }
  try {
    return recompose(d, from, composition);
  } catch (error) {
    if (error instanceof EngineError) throw new BadRequestException(error.message);
    throw error;
  }
}
