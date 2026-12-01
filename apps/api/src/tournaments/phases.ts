import {
  canRecomposeFrom,
  canReplaceInPhases,
  type PhaseDraw,
  type PhaseResults,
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
