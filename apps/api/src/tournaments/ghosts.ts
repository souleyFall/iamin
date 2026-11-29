import {
  type Bracket,
  bracketResults,
  type League,
  leagueResults,
  type Score,
  type Walkovers,
} from '@iamin/engine';
import { TournamentFormat, type TournamentLanguage } from '@prisma/client';

/**
 * Joueurs fictifs (D35). Ils n'existent qu'à partir du tirage, qui les crée pour compléter les places
 * libres. On gagne d'office contre eux ; ces victoires se recalculent à chaque lecture et ne sont
 * jamais enregistrées comme des résultats.
 */

const NAMES: Record<TournamentLanguage, string> = { fr: 'Fictif', en: 'Bot', es: 'Ficticio' };

export const ghostName = (language: TournamentLanguage, n: number): string =>
  `${NAMES[language]} ${n}`;

/** Clé de pseudo d'un fictif : le caractère de contrôle est refusé à la saisie, donc sans doublon. */
export const ghostKey = (n: number): string => `\u0001${n}`;

interface Played {
  format: TournamentFormat;
  structure: unknown;
  forfeitScore: number;
}

/** Les résultats saisis, complétés par les victoires d'office. */
export function effectiveResults(
  t: Played,
  stored: Readonly<Record<string, Score>>,
  ghosts: ReadonlySet<string>,
): Walkovers {
  const isGhost = (id: string) => ghosts.has(id);
  return t.format === TournamentFormat.LEAGUE
    ? leagueResults(t.structure as League, stored, isGhost, t.forfeitScore)
    : bracketResults(t.structure as Bracket, stored, isGhost);
}

/**
 * Élimination : le vainqueur de `code` va-t-il jusqu'à un match déjà saisi ? Les matchs gagnés
 * d'office ne l'arrêtent pas : il les traverse.
 */
export function winnerAlreadyPlayed(
  bracket: Bracket,
  code: string,
  stored: Readonly<Record<string, Score>>,
  walkovers: ReadonlySet<string>,
): boolean {
  const matches = bracket.rounds.flat();
  let from = code;
  for (;;) {
    const next = matches.find((m) =>
      [m.a, m.b].some((slot) => slot.kind === 'winner-of' && slot.matchId === from),
    );
    if (!next) return false;
    if (next.id in stored) return true;
    if (!walkovers.has(next.id)) return false;
    from = next.id;
  }
}

/**
 * Un retardataire peut-il prendre la place de ce fictif ? En ligue, toujours (aucun résultat saisi ne
 * le concerne). En élimination, seulement si personne n'a joué un match qui découle de sa place.
 */
export function canReplaceGhost(
  t: Played,
  ghostId: string,
  stored: Readonly<Record<string, Score>>,
  ghosts: ReadonlySet<string>,
): boolean {
  if (t.format === TournamentFormat.LEAGUE) return true;
  const bracket = t.structure as Bracket;
  const first = bracket.rounds[0]?.find((m) =>
    [m.a, m.b].some((slot) => slot.kind === 'player' && slot.playerId === ghostId),
  );
  if (!first) return false;
  const walkovers = new Set(effectiveResults(t, stored, ghosts).walkovers);
  return !winnerAlreadyPlayed(bracket, first.id, stored, walkovers);
}
