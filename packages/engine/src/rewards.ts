import type { ResolvedBracket } from './bracket';
import { EngineError, THIRD_CODE } from './bracket';
import type { Standings } from './league';

/**
 * Récompenses d'un tournoi (D44) : l'admin règle, avant le tirage, combien de places sont
 * récompensées, dans quelle monnaie et pour combien. L'application affiche et annonce le barème ;
 * c'est l'admin qui remet les récompenses dans Plato (rien n'est suivi ici).
 */
export type Currency = 'PIPS' | 'COINS';
export const CURRENCIES: readonly Currency[] = ['PIPS', 'COINS'];
export const CURRENCY_SYMBOL: Readonly<Record<Currency, string>> = { PIPS: '💎', COINS: '🪙' };

/** Une ligne du barème : la place (1 = vainqueur), la monnaie et le montant remis à ce joueur. */
export interface RewardRule {
  place: number;
  currency: Currency;
  amount: number;
}

/** Un montant raisonnable : refuse les fautes de frappe (un zéro de trop) avant qu'elles soient annoncées. */
export const MAX_REWARD_AMOUNT = 1_000_000;

/** Une récompense attribuée : le joueur, sa place, la monnaie et le montant. */
export interface Award extends RewardRule {
  playerId: string;
}

/**
 * Nombre de places qu'on peut récompenser. Élimination classique : 1er et 2e ; avec le match pour la
 * 3e place, 3e et 4e aussi (sans lui, les deux perdants des demi-finales seraient ex æquo : on ne
 * l'invente pas). Ligue : tout le classement. Élimination personnalisée : aucune pour l'instant.
 */
export function maxRewardPlaces(t: {
  format: 'ELIMINATION' | 'LEAGUE' | 'CUSTOM';
  capacity: number;
  thirdPlace: boolean;
}): number {
  if (t.format === 'LEAGUE') return t.capacity;
  if (t.format === 'CUSTOM') return 0;
  return t.thirdPlace && t.capacity >= 4 ? 4 : 2;
}

/** Vérifie le barème : places 1, 2, 3… sans trou ni doublon, montants entiers, monnaies connues. */
export function assertRewards(rules: readonly RewardRule[], maxPlaces: number): void {
  if (rules.length > maxPlaces) {
    throw new EngineError(`Au plus ${maxPlaces} place(s) peuvent être récompensées.`);
  }
  const sorted = [...rules].sort((a, b) => a.place - b.place);
  sorted.forEach((rule, i) => {
    if (rule.place !== i + 1) {
      throw new EngineError('Les places récompensées doivent se suivre à partir de la 1re.');
    }
    if (!CURRENCIES.includes(rule.currency)) {
      throw new EngineError(`Monnaie inconnue : ${String(rule.currency)}.`);
    }
    if (!Number.isInteger(rule.amount) || rule.amount < 1 || rule.amount > MAX_REWARD_AMOUNT) {
      throw new EngineError(`Montant invalide : de 1 à ${MAX_REWARD_AMOUNT}.`);
    }
  });
}

/**
 * Classement d'une élimination, place par place (index 0 = 1er) : le 1er et le 2e viennent de la
 * finale, le 3e et le 4e du match pour la 3e place. Une place inconnue est `null`.
 */
export function bracketRanking(resolved: ResolvedBracket): (string | null)[] {
  const third = resolved.rounds.flat().find((m) => m.id === THIRD_CODE);
  const fourth =
    third && third.winner !== null ? (third.winner === third.a ? third.b : third.a) : null;
  return [resolved.podium.first, resolved.podium.second, resolved.podium.third, fourth];
}

/** Classement final d'une ligue ; vide tant que tous les matchs ne sont pas joués. */
export function leagueRanking(standings: Standings): string[] {
  return standings.complete ? standings.rows.map((r) => r.playerId) : [];
}

/**
 * Les récompenses dues : une par place récompensée dont le joueur est connu. Une place sans joueur
 * (3e pas encore jouée, fictif) ne donne rien et ne décale personne.
 */
export function awardsFor(
  rules: readonly RewardRule[],
  ranking: readonly (string | null)[],
): Award[] {
  return [...rules]
    .sort((a, b) => a.place - b.place)
    .flatMap((rule) => {
      const playerId = ranking[rule.place - 1];
      return playerId ? [{ ...rule, playerId }] : [];
    });
}
