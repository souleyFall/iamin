import { createRandom, shuffle } from './prng';

/** Erreur levée quand les données reçues ne permettent pas de construire ou de lire un tableau. */
export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

/**
 * Ce qui occupe une place d'un match : un joueur, un bye, le vainqueur d'un match précédent, ou son
 * perdant (seul le match pour la 3e place en a besoin).
 */
export type Slot =
  | { kind: 'player'; playerId: string }
  | { kind: 'bye' }
  | { kind: 'winner-of'; matchId: string }
  | { kind: 'loser-of'; matchId: string };

/** Code du match pour la 3e place : il suit la finale et se range comme les autres résultats. */
export const THIRD_CODE = 'THIRD';

/** Nombre de places à partir duquel un tableau a des demi-finales, donc une 3e place possible. */
export const THIRD_PLACE_MIN_PLAYERS = 4;

export interface BracketMatch {
  /** Identifiant stable, par exemple `R1M3` (tour 1, match 3). */
  id: string;
  /** Numéro du tour, à partir de 1. Le dernier tour est la finale. */
  round: number;
  /** Position dans le tour, à partir de 1. */
  index: number;
  a: Slot;
  b: Slot;
}

export interface Bracket {
  seed: string;
  /** Joueurs dans l'ordre du tirage : le premier est la tête de série n°1. */
  draw: string[];
  /** Taille du tableau : la plus petite puissance de deux au moins égale au nombre de joueurs. */
  size: number;
  /** Nombre de byes : `size - joueurs`. */
  byes: number;
  rounds: BracketMatch[][];
}

/**
 * Ordre standard des places pour un tableau de `size` places : les têtes de série 1 et 2 ne
 * peuvent se rencontrer qu'en finale, 1-4 et 2-3 en demi-finale, etc.
 * Ex. pour 8 : [1, 8, 4, 5, 2, 7, 3, 6].
 */
export function seedOrder(size: number): number[] {
  if (!Number.isInteger(size) || size < 2 || (size & (size - 1)) !== 0) {
    throw new EngineError('La taille du tableau doit être une puissance de deux, au moins 2.');
  }
  let order = [1, 2];
  while (order.length < size) {
    const total = order.length * 2;
    order = order.flatMap((s) => [s, total + 1 - s]);
  }
  return order;
}

function nextPowerOfTwo(n: number): number {
  let size = 2;
  while (size < n) size *= 2;
  return size;
}

/**
 * Une élimination classique se joue en 1 contre 1 jusqu'à la finale : le nombre de joueurs doit se
 * diviser par deux à chaque tour (2, 4, 8, 16…). Renvoie `null` si `players` convient, sinon le
 * nombre valable juste en dessous et juste au-dessus. L'API et l'interface refusent les autres
 * nombres ; `buildBracket` sait toujours construire des byes, pour relire et vérifier les tirages
 * faits avant cette règle.
 */
export function classicAlternatives(players: number): { lower: number; upper: number } | null {
  const upper = nextPowerOfTwo(players);
  return players === upper ? null : { lower: upper / 2, upper };
}

/**
 * Tire au sort les joueurs et construit le tableau d'élimination directe.
 *
 * - Le tirage est vérifiable : les identifiants sont triés avant le mélange, donc le résultat ne
 *   dépend que de la liste des joueurs et de la graine, jamais de l'ordre d'inscription.
 * - Les byes vont aux têtes de série les mieux placées, c'est-à-dire à des joueurs tirés au sort :
 *   personne n'est avantagé à l'avance.
 * - Il n'y a jamais deux byes dans le même match, et jamais de bye après le premier tour.
 * - Joueurs fictifs : après le mélange, ils passent en fin de liste (sans changer l'ordre des
 *   autres). Quand les joueurs réels occupent au moins la moitié du tableau, deux fictifs ne se
 *   rencontrent donc pas au premier tour, et le hasard décide toujours quels réels tombent sur eux. Le tirage reste
 *   vérifiable avec la graine, la liste et les fictifs, tous publiés.
 */
export function buildBracket(
  playerIds: readonly string[],
  seed: string,
  options: { fictitious?: (playerId: string) => boolean } = {},
): Bracket {
  if (seed.trim() === '') throw new EngineError('La graine du tirage est obligatoire.');
  if (playerIds.length < 2) throw new EngineError('Il faut au moins 2 joueurs.');
  if (new Set(playerIds).size !== playerIds.length) {
    throw new EngineError('Un joueur apparaît plusieurs fois dans la liste.');
  }

  const shuffled = shuffle(
    [...playerIds].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)),
    createRandom(seed),
  );
  const isGhost = options.fictitious ?? (() => false);
  const draw = [...shuffled.filter((id) => !isGhost(id)), ...shuffled.filter(isGhost)];
  const size = nextPowerOfTwo(draw.length);
  const order = seedOrder(size);

  const slotFor = (seedNumber: number): Slot => {
    const playerId = draw[seedNumber - 1];
    return playerId === undefined ? { kind: 'bye' } : { kind: 'player', playerId };
  };

  const rounds: BracketMatch[][] = [];
  const first: BracketMatch[] = [];
  for (let i = 0; i < size; i += 2) {
    const index = i / 2 + 1;
    first.push({
      id: `R1M${index}`,
      round: 1,
      index,
      a: slotFor(order[i] as number),
      b: slotFor(order[i + 1] as number),
    });
  }
  rounds.push(first);

  let previous = first;
  for (let round = 2; previous.length > 1; round++) {
    const current: BracketMatch[] = [];
    for (let i = 0; i < previous.length; i += 2) {
      const index = i / 2 + 1;
      current.push({
        id: `R${round}M${index}`,
        round,
        index,
        a: { kind: 'winner-of', matchId: (previous[i] as BracketMatch).id },
        b: { kind: 'winner-of', matchId: (previous[i + 1] as BracketMatch).id },
      });
    }
    rounds.push(current);
    previous = current;
  }

  return { seed, draw, size, byes: size - draw.length, rounds };
}

/**
 * Ajoute le match pour la 3e place (`THIRD`) au tableau : un dernier tour, après la finale, entre le
 * perdant de la demi-finale 1 et celui de la demi-finale 2. Fonction pure.
 *
 * Le match n'est jamais stocké dans la structure du tirage : il se dérive du tableau et de l'option
 * du tournoi, donc il suffit de cocher ou décocher l'option avant le tirage, et les tournois déjà
 * tirés n'en ont pas. Sans effet (le même tableau est renvoyé) si l'option est absente, si le
 * tableau n'a pas de demi-finales (2 places), si une demi-finale est un bye (ancien tableau de 3
 * joueurs : il n'y aurait pas de perdant, le match ne se jouerait jamais), ou s'il est déjà ajouté.
 */
export function withThirdPlace(bracket: Bracket, enabled: boolean): Bracket {
  if (!enabled || bracket.size < THIRD_PLACE_MIN_PLAYERS) return bracket;
  if (bracket.rounds.flat().some((m) => m.id === THIRD_CODE)) return bracket;
  const semis = bracket.rounds[bracket.rounds.length - 2];
  if (!semis || semis.length !== 2) return bracket;
  const hasBye = semis.some((m) => m.a.kind === 'bye' || m.b.kind === 'bye');
  if (hasBye) return bracket;
  const [first, second] = semis as [BracketMatch, BracketMatch];
  const third: BracketMatch = {
    id: THIRD_CODE,
    round: bracket.rounds.length + 1,
    index: 1,
    a: { kind: 'loser-of', matchId: first.id },
    b: { kind: 'loser-of', matchId: second.id },
  };
  return { ...bracket, rounds: [...bracket.rounds, [third]] };
}

// ---------------------------------------------------------------------------------------------
// Résultats
// ---------------------------------------------------------------------------------------------

/** Score final d'un match, du point de vue de `a` et de `b` (ex. 2-1 dans un match au meilleur de 3). */
export interface Score {
  a: number;
  b: number;
}

export type MatchStatus = 'bye' | 'waiting' | 'ready' | 'done';

export interface ResolvedMatch {
  id: string;
  round: number;
  index: number;
  /** `null` tant que le match précédent n'est pas terminé. */
  a: string | null;
  b: string | null;
  /** `true` si la place est un bye (le joueur de l'autre côté passe sans jouer). */
  aBye: boolean;
  bBye: boolean;
  winner: string | null;
  status: MatchStatus;
  score: Score | null;
}

/** Les trois premières places. `third` reste vide sans match pour la 3e place : pas d'ex æquo inventé. */
export interface Podium {
  first: string | null;
  second: string | null;
  third: string | null;
}

export interface ResolvedBracket {
  rounds: ResolvedMatch[][];
  /** Vainqueur du tournoi, une fois la finale jouée. */
  champion: string | null;
  /** 1er : le champion ; 2e : le finaliste battu ; 3e : le vainqueur du match `THIRD`, s'il existe. */
  podium: Podium;
  /** La finale est jouée, et le match pour la 3e place aussi quand le tableau en a un. */
  complete: boolean;
}

export function assertScore(
  matchId: string,
  score: Score,
  options: { allowDraw?: boolean } = {},
): void {
  const valid = (n: number) => Number.isInteger(n) && n >= 0;
  if (!valid(score.a) || !valid(score.b)) {
    throw new EngineError(`Score invalide pour ${matchId} : des entiers positifs sont attendus.`);
  }
  // Une élimination ne tolère jamais l'égalité ; une ligue seulement si le tournoi l'autorise.
  if (score.a === score.b && options.allowDraw !== true) {
    throw new EngineError(`Score invalide pour ${matchId} : un match ne peut pas finir à égalité.`);
  }
}

/**
 * Applique les scores saisis au tableau et fait avancer les vainqueurs.
 * Fonction pure : le tableau et les résultats ne sont jamais modifiés.
 * Refuse un score pour un match inconnu, un bye, ou un match dont les joueurs ne sont pas connus.
 */
export function resolveBracket(
  bracket: Bracket,
  results: Readonly<Record<string, Score>>,
): ResolvedBracket {
  const known = new Set(bracket.rounds.flat().map((m) => m.id));
  for (const id of Object.keys(results)) {
    if (!known.has(id)) throw new EngineError(`Résultat pour un match inconnu : ${id}.`);
  }

  const winners = new Map<string, string>();
  const losers = new Map<string, string>();
  const rounds: ResolvedMatch[][] = [];

  for (const round of bracket.rounds) {
    const resolvedRound: ResolvedMatch[] = [];
    for (const match of round) {
      const side = (slot: Slot): { id: string | null; bye: boolean } => {
        if (slot.kind === 'player') return { id: slot.playerId, bye: false };
        if (slot.kind === 'bye') return { id: null, bye: true };
        const from = slot.kind === 'winner-of' ? winners : losers;
        return { id: from.get(slot.matchId) ?? null, bye: false };
      };
      const a = side(match.a);
      const b = side(match.b);
      const score = results[match.id] ?? null;

      let status: MatchStatus;
      let winner: string | null = null;

      if (a.bye || b.bye) {
        if (score) throw new EngineError(`${match.id} est un bye : aucun score n'est possible.`);
        status = 'bye';
        winner = a.bye ? b.id : a.id;
      } else if (a.id === null || b.id === null) {
        if (score) {
          throw new EngineError(`${match.id} n'a pas encore ses deux joueurs : score refusé.`);
        }
        status = 'waiting';
      } else if (score) {
        assertScore(match.id, score);
        status = 'done';
        winner = score.a > score.b ? a.id : b.id;
        losers.set(match.id, winner === a.id ? b.id : a.id);
      } else {
        status = 'ready';
      }

      if (winner !== null) winners.set(match.id, winner);
      resolvedRound.push({
        id: match.id,
        round: match.round,
        index: match.index,
        a: a.id,
        b: b.id,
        aBye: a.bye,
        bBye: b.bye,
        winner,
        status,
        score,
      });
    }
    rounds.push(resolvedRound);
  }

  // La finale est le dernier tour, sauf quand le match pour la 3e place la suit.
  const main = rounds.filter((round) => !round.some((m) => m.id === THIRD_CODE));
  const final = main[main.length - 1]?.[0];
  const third = rounds.flat().find((m) => m.id === THIRD_CODE);
  const champion = final?.winner ?? null;
  return {
    rounds,
    champion,
    podium: {
      first: champion,
      second: final ? (losers.get(final.id) ?? null) : null,
      third: third?.winner ?? null,
    },
    complete: champion !== null && (third === undefined || third.winner !== null),
  };
}
