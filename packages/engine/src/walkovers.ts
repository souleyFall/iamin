import { resolveBracket, type Bracket, type Score } from './bracket';
import type { League } from './league';

/**
 * Joueurs fictifs : ils complètent un tableau ou une ligue, et tout joueur réel qui tombe sur l'un
 * d'eux gagne d'office. Ces victoires ne sont jamais enregistrées : on les recalcule à partir du
 * tirage et des résultats saisis. Quand un retardataire prend la place d'un fictif, elles
 * disparaissent donc d'elles-mêmes.
 *
 * Entre deux fictifs, celui de gauche passe : il perdra contre le premier joueur réel rencontré.
 */
export interface Walkovers {
  /** Les résultats saisis, complétés par les victoires d'office. */
  results: Record<string, Score>;
  /** Codes des matchs gagnés d'office, dans l'ordre du tirage. */
  walkovers: string[];
}

type IsGhost = (playerId: string) => boolean;

export function bracketResults(
  bracket: Bracket,
  stored: Readonly<Record<string, Score>>,
  isGhost: IsGhost,
): Walkovers {
  const results: Record<string, Score> = {};
  const walkovers: string[] = [];
  // Tour par tour : un résultat saisi au tour 2 n'est lisible qu'une fois le tour 1 complété.
  for (const round of bracket.rounds) {
    for (const match of round) {
      const score = stored[match.id];
      if (score) results[match.id] = score;
    }
    const resolved = resolveBracket(bracket, results);
    const ids = new Set(round.map((m) => m.id));
    for (const m of resolved.rounds.flat()) {
      if (!ids.has(m.id) || m.status !== 'ready' || m.a === null || m.b === null) continue;
      if (!isGhost(m.a) && !isGhost(m.b)) continue;
      results[m.id] = isGhost(m.a) && !isGhost(m.b) ? { a: 0, b: 1 } : { a: 1, b: 0 };
      walkovers.push(m.id);
    }
  }
  // Un résultat saisi pour un match inconnu reste une erreur : `resolveBracket` la signalera.
  for (const [code, score] of Object.entries(stored)) results[code] = score;
  return { results, walkovers };
}

export function leagueResults(
  league: League,
  stored: Readonly<Record<string, Score>>,
  isGhost: IsGhost,
  /** Score du vainqueur d'office (celui des forfaits du tournoi). */
  winScore: number,
): Walkovers {
  const results: Record<string, Score> = { ...stored };
  const walkovers: string[] = [];
  const points = Math.max(1, winScore);
  for (const m of league.rounds.flat()) {
    if (stored[m.id] || (!isGhost(m.a) && !isGhost(m.b))) continue;
    results[m.id] = isGhost(m.a) && !isGhost(m.b) ? { a: 0, b: points } : { a: points, b: 0 };
    walkovers.push(m.id);
  }
  return { results, walkovers };
}
