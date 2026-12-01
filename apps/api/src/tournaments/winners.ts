import {
  type Bracket,
  computeStandings,
  type League,
  type PhaseDraw,
  resolveBracket,
  type Score,
} from '@iamin/engine';
import { type Prisma, TournamentFormat, TournamentStatus } from '@prisma/client';
import { effectiveResults } from './ghosts';
import { phaseChampion, toPhaseResults } from './phases';

/**
 * Le gagnant des tournois TERMINÉS parmi ceux demandés (D33) : le champion du tableau, ou le premier
 * du classement d'une ligue. Rien n'est enregistré en plus : il se recalcule à partir des résultats,
 * donc une correction ou une annulation le change aussitôt. Un tournoi qui n'est pas fini est absent
 * de la réponse. Deux requêtes pour toute une liste, pas une par tournoi.
 *
 * L'appelant a déjà vérifié le droit de lire ces tournois.
 */
export async function winnerNames(
  db: Prisma.TransactionClient,
  tournamentIds: string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (tournamentIds.length === 0) return names;
  const finished = await db.tournament.findMany({
    where: { id: { in: tournamentIds }, status: TournamentStatus.FINISHED },
    select: {
      id: true,
      format: true,
      structure: true,
      allowDraws: true,
      forfeitScore: true,
      results: { select: { code: true, scoreA: true, scoreB: true } },
      phaseResults: { select: { code: true, qualifiedIds: true, forfeitIds: true } },
      registrations: { where: { fictitious: true }, select: { id: true } },
    },
  });
  const winners = new Map<string, string>();
  for (const t of finished) {
    if (!t.structure) continue;
    const ghosts = new Set(t.registrations.map((r) => r.id));
    if (t.format === TournamentFormat.CUSTOM) {
      const champion = phaseChampion(
        t.structure as unknown as PhaseDraw,
        toPhaseResults(t.phaseResults),
        ghosts,
      );
      if (champion) winners.set(champion, t.id);
      continue;
    }
    const stored: Record<string, Score> = Object.fromEntries(
      t.results.map((r) => [r.code, { a: r.scoreA, b: r.scoreB }]),
    );
    const { results: scores } = effectiveResults(t, stored, ghosts);
    const id =
      t.format === TournamentFormat.ELIMINATION
        ? resolveBracket(t.structure as unknown as Bracket, scores).champion
        : computeStandings(t.structure as unknown as League, scores, {
            allowDraws: t.allowDraws,
          }).rows[0]?.playerId;
    if (id) winners.set(id, t.id);
  }
  if (winners.size === 0) return names;
  const players = await db.registration.findMany({
    where: { id: { in: [...winners.keys()] } },
    select: { id: true, platoName: true },
  });
  for (const p of players) {
    const tournamentId = winners.get(p.id);
    if (tournamentId) names.set(tournamentId, p.platoName);
  }
  return names;
}
