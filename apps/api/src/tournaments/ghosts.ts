import {
  type Bracket,
  bracketResults,
  type League,
  leagueResults,
  type Podium,
  type Score,
  type Walkovers,
  withThirdPlace,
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
  /** Élimination : le match pour la 3e place est demandé (D43). */
  thirdPlace: boolean;
}

/**
 * Le tableau à jouer : celui du tirage, complété du match `THIRD` si le tournoi le demande. Ce match
 * n'est jamais stocké dans la structure : il se dérive de l'option, donc de ce seul endroit.
 */
export const bracketOf = (t: { structure: unknown; thirdPlace: boolean }): Bracket =>
  withThirdPlace(t.structure as Bracket, t.thirdPlace);

/** Un fictif ne monte jamais sur le podium : sa place reste vide (il n'y a pas de 3e réel). */
export const realPodium = (podium: Podium, ghosts: ReadonlySet<string>): Podium => {
  const real = (id: string | null) => (id !== null && ghosts.has(id) ? null : id);
  return { first: real(podium.first), second: real(podium.second), third: real(podium.third) };
};

/** Les résultats saisis, complétés par les victoires d'office. */
export function effectiveResults(
  t: Played,
  stored: Readonly<Record<string, Score>>,
  ghosts: ReadonlySet<string>,
): Walkovers {
  const isGhost = (id: string) => ghosts.has(id);
  return t.format === TournamentFormat.LEAGUE
    ? leagueResults(t.structure as League, stored, isGhost, t.forfeitScore)
    : bracketResults(bracketOf(t), stored, isGhost);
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
  const bracket = bracketOf(t);
  const first = bracket.rounds[0]?.find((m) =>
    [m.a, m.b].some((slot) => slot.kind === 'player' && slot.playerId === ghostId),
  );
  if (!first) return false;
  const walkovers = new Set(effectiveResults(t, stored, ghosts).walkovers);
  return !winnerAlreadyPlayed(bracket, first.id, stored, walkovers);
}
