import { THIRD_CODE, type ResolvedBracket, type ResolvedMatch, type Score } from './bracket';
import type { League, Standings } from './league';
import { bracketRanking, CURRENCY_SYMBOL, type RewardRule } from './rewards';
import type { ResolvedPhaseDraw, ResolvedPhaseSlot } from './phases';

/**
 * Générateurs de texte à copier-coller dans le chat Plato.
 *
 * Texte brut uniquement (pas de Markdown, pas d'HTML). Le chat Plato n'accepte que deux retours
 * à la ligne : chaque message tient en trois lignes au plus (tournoi, titre, puis tout le reste sur
 * une ligne, séparé par SEPARATOR). Les pseudos viennent d'inscriptions publiques : ils sont
 * nettoyés (retours à la ligne, caractères de contrôle et symboles du message) pour qu'un pseudo ne
 * puisse pas fausser le message copié.
 *
 * Langue : français par défaut ; anglais et espagnol avec le paramètre `locale`. Le texte est
 * celui que les JOUEURS lisent dans le chat de leur serveur Plato : il suit la langue du tournoi,
 * pas celle de l'écran de l'admin.
 */

export type Locale = 'fr' | 'en' | 'es';
export const LOCALES: readonly Locale[] = ['fr', 'en', 'es'];

/** Les phrases du chat dans chaque langue. Les nombres et les noms sont insérés par les fonctions. */
interface Phrases {
  toBeDetermined: string;
  registered: (n: number) => string;
  places: (n: number, capacity: number) => string;
  registrationsHeading: (places: string) => string;
  noRegistered: string;
  announcement: string;
  /** Le mot qui ouvre la description du salon : « Tournoi », pour qu'on sache de quoi il s'agit. */
  tournamentWord: string;
  waitlist: (players: string) => string;
  final: string;
  semiFinals: string;
  quarterFinals: string;
  round: (n: number) => string;
  bye: (player: string) => string;
  phase: (n: number) => string;
  /** Place pas encore connue d'une élimination personnalisée. */
  qualifierOf: (rank: number, match: number) => string;
  /** Combien se qualifient, annoncé pour les matchs à trois. */
  qualifying: (n: number) => string;
  qualifiedFrom: (match: number, n: number, players: string) => string;
  matchday: (n: number, total: number) => string;
  rest: (player: string) => string;
  wins: (player: string) => string;
  /** Match nul : le score est à égalité. */
  drawn: string;
  /** Élimination : pas de score, seulement le vainqueur. */
  beats: (winner: string, loser: string) => string;
  resultsRound: (round: string) => string;
  resultsMatchday: (n: number, total: number) => string;
  noResults: string;
  champion: (player: string) => string;
  /** Podium : le finaliste battu, puis le vainqueur du match pour la 3e place. */
  second: (player: string) => string;
  third: (player: string) => string;
  /** Une place au-delà du podium (la 4e, récompensée mais sans médaille). */
  place: (n: number, player: string) => string;
  /** Titre du tour du match pour la 3e place. */
  thirdPlace: string;
  standings: (state: string) => string;
  standingsFinal: string;
  standingsProgress: (played: number, total: number) => string;
  standingsRow: (rank: number, player: string, points: number) => string;
}

const PHRASES: Record<Locale, Phrases> = {
  fr: {
    toBeDetermined: 'à déterminer',
    registered: (n) => `${n} inscrit${n > 1 ? 's' : ''}`,
    places: (n, capacity) => `${n}/${capacity} places`,
    registrationsHeading: (places) => `Inscrits : ${places}`,
    announcement: 'Inscriptions ouvertes ! Inscris-toi ici 👇',
    tournamentWord: 'Tournoi',
    noRegistered: 'Aucun inscrit pour le moment.',
    waitlist: (players) => `⏳ Attente : ${players}`,
    final: 'Finale',
    semiFinals: 'Demi-finales',
    quarterFinals: 'Quarts de finale',
    round: (n) => `Tour ${n}`,
    bye: (player) => `${player} : exempt (bye)`,
    phase: (n) => `Phase ${n}`,
    qualifierOf: (rank, match) => `Qualifié ${rank} du match ${match}`,
    qualifying: (n) => `${n} qualifié${n > 1 ? 's' : ''}`,
    qualifiedFrom: (match, n, players) =>
      `Match ${match}, qualifié${n > 1 ? 's' : ''} : ${players}`,
    matchday: (n, total) => `Journée ${n}/${total}`,
    rest: (player) => `Repos : ${player}`,
    wins: (player) => `victoire de ${player}`,
    drawn: 'match nul',
    beats: (winner, loser) => `${winner} bat ${loser}`,
    resultsRound: (round) => `Résultats : ${round}`,
    resultsMatchday: (n, total) => `Résultats : journée ${n}/${total}`,
    noResults: 'Aucun résultat pour le moment.',
    champion: (player) => `Vainqueur du tournoi : ${player}`,
    second: (player) => `2e : ${player}`,
    third: (player) => `3e : ${player}`,
    place: (n, player) => `${n}e : ${player}`,
    thirdPlace: 'Match pour la 3e place',
    standings: (state) => `Classement (${state})`,
    standingsFinal: 'classement final',
    standingsProgress: (played, total) => `${played}/${total} matchs joués`,
    standingsRow: (rank, player, points) =>
      `${rank}. ${player} ${points} ${points > 1 ? 'pts' : 'pt'}`,
  },
  en: {
    toBeDetermined: 'to be determined',
    registered: (n) => `${n} registered`,
    places: (n, capacity) => `${n}/${capacity} spots`,
    registrationsHeading: (places) => `Registered: ${places}`,
    announcement: 'Sign-ups are open! Register here 👇',
    tournamentWord: 'Tournament',
    noRegistered: 'No one registered yet.',
    waitlist: (players) => `⏳ Waiting list: ${players}`,
    final: 'Final',
    semiFinals: 'Semi-finals',
    quarterFinals: 'Quarter-finals',
    round: (n) => `Round ${n}`,
    bye: (player) => `${player}: bye`,
    phase: (n) => `Phase ${n}`,
    qualifierOf: (rank, match) => `Qualifier ${rank} of match ${match}`,
    qualifying: (n) => `${n} qualif${n > 1 ? 'y' : 'ies'}`,
    qualifiedFrom: (match, _n, players) => `Match ${match}, qualified: ${players}`,
    matchday: (n, total) => `Matchday ${n}/${total}`,
    rest: (player) => `Rest: ${player}`,
    wins: (player) => `${player} wins`,
    drawn: 'draw',
    beats: (winner, loser) => `${winner} beat ${loser}`,
    resultsRound: (round) => `Results: ${round}`,
    resultsMatchday: (n, total) => `Results: matchday ${n}/${total}`,
    noResults: 'No results yet.',
    champion: (player) => `Tournament winner: ${player}`,
    second: (player) => `2nd: ${player}`,
    third: (player) => `3rd: ${player}`,
    place: (n, player) => `${n}th: ${player}`,
    thirdPlace: 'Third-place match',
    standings: (state) => `Standings (${state})`,
    standingsFinal: 'final standings',
    standingsProgress: (played, total) => `${played}/${total} matches played`,
    standingsRow: (rank, player, points) =>
      `${rank}. ${player} ${points} ${points === 1 ? 'pt' : 'pts'}`,
  },
  es: {
    toBeDetermined: 'por determinar',
    registered: (n) => `${n} inscrito${n > 1 ? 's' : ''}`,
    places: (n, capacity) => `${n}/${capacity} plazas`,
    registrationsHeading: (places) => `Inscritos: ${places}`,
    announcement: '¡Inscripciones abiertas! Apúntate aquí 👇',
    tournamentWord: 'Torneo',
    noRegistered: 'Nadie inscrito por ahora.',
    waitlist: (players) => `⏳ En espera: ${players}`,
    final: 'Final',
    semiFinals: 'Semifinales',
    quarterFinals: 'Cuartos de final',
    round: (n) => `Ronda ${n}`,
    bye: (player) => `${player}: pase directo (bye)`,
    phase: (n) => `Fase ${n}`,
    qualifierOf: (rank, match) => `Clasificado ${rank} del partido ${match}`,
    qualifying: (n) => `${n} clasificado${n > 1 ? 's' : ''}`,
    qualifiedFrom: (match, n, players) =>
      `Partido ${match}, clasificado${n > 1 ? 's' : ''}: ${players}`,
    matchday: (n, total) => `Jornada ${n}/${total}`,
    rest: (player) => `Descansa: ${player}`,
    wins: (player) => `gana ${player}`,
    drawn: 'empate',
    beats: (winner, loser) => `${winner} vence a ${loser}`,
    resultsRound: (round) => `Resultados: ${round}`,
    resultsMatchday: (n, total) => `Resultados: jornada ${n}/${total}`,
    noResults: 'Sin resultados por ahora.',
    champion: (player) => `Ganador del torneo: ${player}`,
    second: (player) => `2.º: ${player}`,
    third: (player) => `3.º: ${player}`,
    place: (n, player) => `${n}.º: ${player}`,
    thirdPlace: 'Partido por el tercer puesto',
    standings: (state) => `Clasificación (${state})`,
    standingsFinal: 'clasificación final',
    standingsProgress: (played, total) => `${played}/${total} partidos jugados`,
    standingsRow: (rank, player, points) =>
      `${rank}. ${player} ${points} ${points === 1 ? 'pt' : 'pts'}`,
  },
};

/** Table identifiant du joueur → pseudo affiché. */
export type Names = Readonly<Record<string, string>>;

/** Nettoie un pseudo pour l'affichage dans une ligne de chat. */
export function cleanName(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sépare les éléments de la dernière ligne, comme le font les admins dans Plato. */
const SEPARATOR = ' 🕹️ ';

/** Les symboles qui structurent le message sont retirés des pseudos. */
function playerName(raw: string): string {
  return cleanName(raw.replace(/[\u{1F579}\u{1F3C6}\u{23F3}\u{1F947}-\u{1F949}]\u{FE0F}?/gu, ' '));
}

function nameOf(names: Names, id: string | null, p: Phrases): string {
  if (id === null) return p.toBeDetermined;
  const raw = names[id];
  const cleaned = raw === undefined ? '' : playerName(raw);
  return cleaned === '' ? id : cleaned;
}

/** Le message complet : le tournoi, le titre, puis tous les éléments sur une seule ligne. */
function message(title: string | undefined, subtitle: string, items: readonly string[]): string {
  const t = title === undefined ? '' : cleanName(title);
  return [t, subtitle, items.join(SEPARATOR)].filter((line) => line !== '').join('\n');
}

// ---------------------------------------------------------------------------------------------
// Annonce
// ---------------------------------------------------------------------------------------------

/** Annonce d'un tournoi, avec son lien d'inscription seul sur sa ligne pour rester cliquable. */
export function formatAnnouncement(input: {
  title?: string;
  url: string;
  locale?: Locale;
}): string {
  return message(input.title, PHRASES[input.locale ?? 'fr'].announcement, [input.url]);
}

// ---------------------------------------------------------------------------------------------
// Description du salon
// ---------------------------------------------------------------------------------------------

/** Longueur maximale de la description d'un salon Plato (retours à la ligne compris). */
export const DESCRIPTION_MAX = 80;

/**
 * Description du salon, courte pour rester sous la limite de Plato : « Tournoi » et le nom du jeu,
 * la date et l'heure, puis le lien seul sur sa ligne. Si la place manque, seul le nom est raccourci
 * (avec « … ») : le lien et la date restent entiers. `when` est la date déjà écrite dans le fuseau
 * de l'admin, avec son nom, comme sur les autres écrans ; sans elle (anciens tournois), la ligne
 * disparaît.
 */
export function formatDescription(input: {
  title: string;
  when?: string;
  url: string;
  locale?: Locale;
}): string {
  const word = PHRASES[input.locale ?? 'fr'].tournamentWord;
  const rest = [input.when === undefined ? '' : cleanName(input.when), input.url]
    .filter((line) => line !== '')
    .join('\n');
  const budget = DESCRIPTION_MAX - rest.length - 1; // 1 : le retour à la ligne après le nom
  const title = cleanName(input.title);
  // Un nom qui commence déjà par le mot (« Tournoi Mille Bornes ») n'est pas précédé d'un second.
  const hasWord =
    title.toLowerCase().startsWith(word.toLowerCase()) && !/^\p{L}/u.test(title.slice(word.length));
  const lead = hasWord ? '' : `${word} `;
  const letters = Array.from(title);
  const first = (): string => (letters.length > 0 ? `${lead}${letters.join('')}` : word);
  if (first().length > budget) {
    // Le « … » prend sa place : on retire des lettres entières (jamais la moitié d'un emoji).
    while (letters.length > 0 && `${first()}…`.length > budget) letters.pop();
    return `${letters.length > 0 ? `${first()}…` : word}\n${rest}`;
  }
  return `${first()}\n${rest}`;
}

// ---------------------------------------------------------------------------------------------
// Inscrits
// ---------------------------------------------------------------------------------------------

export interface RegistrationsInput {
  title?: string;
  /** Joueurs acceptés, dans l'ordre d'inscription. */
  accepted: readonly string[];
  /** Liste d'attente, dans l'ordre d'arrivée. */
  waitlist?: readonly string[];
  /** Nombre de places, si le tournoi en limite le nombre. */
  capacity?: number;
  /** Langue du texte (français par défaut). */
  locale?: Locale;
}

/** Liste des inscrits (et de la liste d'attente) à publier dans le chat. */
export function formatRegistrations(input: RegistrationsInput): string {
  const p = PHRASES[input.locale ?? 'fr'];
  const accepted = input.accepted.map((n) => playerName(n) || '?');
  const waitlist = (input.waitlist ?? []).map((n) => playerName(n) || '?');
  const places =
    input.capacity === undefined
      ? p.registered(accepted.length)
      : p.places(accepted.length, input.capacity);

  const items = accepted.length === 0 ? [p.noRegistered] : accepted;
  if (waitlist.length > 0) items.push(p.waitlist(waitlist.join(', ')));
  return message(input.title, p.registrationsHeading(places), items);
}

// ---------------------------------------------------------------------------------------------
// Matchs (VS)
// ---------------------------------------------------------------------------------------------

/** Nom d'un tour d'élimination : finale, demi-finales, quarts, sinon « Tour N ». */
export function bracketRoundName(
  round: number,
  totalRounds: number,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return p.final;
  if (fromEnd === 1) return p.semiFinals;
  if (fromEnd === 2) return p.quarterFinals;
  return p.round(round);
}

/** Le match pour la 3e place est un tour à part, après la finale : il ne compte pas dans les noms. */
function hasThirdRound(bracket: ResolvedBracket): boolean {
  return bracket.rounds[bracket.rounds.length - 1]?.[0]?.id === THIRD_CODE;
}

function roundTitle(bracket: ResolvedBracket, round: number, locale: Locale): string {
  if (hasThirdRound(bracket)) {
    if (round === bracket.rounds.length) return PHRASES[locale].thirdPlace;
    return bracketRoundName(round, bracket.rounds.length - 1, locale);
  }
  return bracketRoundName(round, bracket.rounds.length, locale);
}

/**
 * Le podium connu, une entrée par place : le 1er, le 2e dès que la finale est jouée, le 3e quand le
 * match pour la 3e place l'est. Il sert de dernière ligne aux résultats de la finale et du match pour
 * la 3e place. Tout tient sur la ligne des éléments : le message garde ses trois lignes.
 */
function podiumItems(
  bracket: ResolvedBracket,
  names: Names,
  p: Phrases,
  rewards: readonly RewardRule[],
): string[] {
  const { first, second, third } = bracket.podium;
  const items: string[] = [];
  const prize = (place: number) => rewardSuffix(rewards, place);
  if (first !== null) items.push(`🏆 ${p.champion(nameOf(names, first, p))}${prize(1)}`);
  if (second !== null) items.push(`🥈 ${p.second(nameOf(names, second, p))}${prize(2)}`);
  if (third !== null) items.push(`🥉 ${p.third(nameOf(names, third, p))}${prize(3)}`);
  // La 4e place (perdant du match pour la 3e place) n'est annoncée que si elle est récompensée.
  const fourth = bracketRanking(bracket)[3];
  if (fourth && rewards.some((r) => r.place === 4)) {
    items.push(p.place(4, nameOf(names, fourth, p)) + prize(4));
  }
  return items;
}

/** « (💎 100) » : ce que remporte la place, ou rien si elle n'est pas récompensée. */
function rewardSuffix(rewards: readonly RewardRule[], place: number): string {
  const rule = rewards.find((r) => r.place === place);
  return rule ? ` (${CURRENCY_SYMBOL[rule.currency]} ${rule.amount})` : '';
}

function bracketLine(m: ResolvedMatch, names: Names, p: Phrases): string {
  if (m.aBye || m.bBye) {
    const player = m.aBye ? m.b : m.a;
    return p.bye(nameOf(names, player, p));
  }
  return `${nameOf(names, m.a, p)} vs ${nameOf(names, m.b, p)}`;
}

/** Les matchs d'un tour d'élimination directe, sous la forme « A vs B ». */
export function formatBracketRound(
  bracket: ResolvedBracket,
  round: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const matches = bracket.rounds[round - 1];
  if (!matches) throw new RangeError(`Tour inconnu : ${round}.`);
  return message(
    title,
    roundTitle(bracket, round, locale),
    matches.map((m) => bracketLine(m, names, p)),
  );
}

/** Les matchs d'une journée de ligue, avec le joueur qui se repose. */
export function formatLeagueRound(
  league: League,
  round: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const matches = league.rounds[round - 1];
  if (!matches) throw new RangeError(`Journée inconnue : ${round}.`);
  const items = matches.map((m) => `${nameOf(names, m.a, p)} vs ${nameOf(names, m.b, p)}`);
  const rest = league.rests[round - 1];
  if (rest) items.push(p.rest(nameOf(names, rest, p)));
  return message(title, p.matchday(round, league.rounds.length), items);
}

// ---------------------------------------------------------------------------------------------
// Résultats
// ---------------------------------------------------------------------------------------------

function scoreLine(a: string, b: string, score: Score, p: Phrases): string {
  if (score.a === score.b) return `${a} ${score.a}-${score.b} ${b} (${p.drawn})`;
  const aWins = score.a > score.b;
  return `${a} ${score.a}-${score.b} ${b} (${p.wins(aWins ? a : b)})`;
}

/** Élimination directe : on ne note pas de score, seulement qui a gagné. */
function winnerLine(a: string, b: string, score: Score, p: Phrases): string {
  return score.a > score.b ? p.beats(a, b) : p.beats(b, a);
}

/** Résultats saisis pour un tour d'élimination directe. Rien si aucun match n'est terminé. */
export function formatBracketResults(
  bracket: ResolvedBracket,
  round: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
  /** Barème du tournoi : annoncé à côté de chaque place du podium. */
  rewards: readonly RewardRule[] = [],
): string {
  const p = PHRASES[locale];
  const matches = bracket.rounds[round - 1];
  if (!matches) throw new RangeError(`Tour inconnu : ${round}.`);
  const done = matches.filter((m) => m.status === 'done' && m.score !== null);
  const items = done.map((m) =>
    winnerLine(nameOf(names, m.a, p), nameOf(names, m.b, p), m.score as Score, p),
  );
  if (items.length === 0) items.push(p.noResults);
  // La finale, et le match pour la 3e place qui la suit, annoncent le podium connu.
  const finalRound = bracket.rounds.length - (hasThirdRound(bracket) ? 1 : 0);
  if (round >= finalRound) items.push(...podiumItems(bracket, names, p, rewards));
  const subtitle = p.resultsRound(roundTitle(bracket, round, locale));
  return message(title, subtitle, items);
}

/** Résultats saisis pour une journée de ligue. */
export function formatLeagueResults(
  league: League,
  results: Readonly<Record<string, Score>>,
  round: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const matches = league.rounds[round - 1];
  if (!matches) throw new RangeError(`Journée inconnue : ${round}.`);
  const played = matches.filter((m) => results[m.id] !== undefined);
  const items = played.map((m) =>
    scoreLine(nameOf(names, m.a, p), nameOf(names, m.b, p), results[m.id] as Score, p),
  );
  if (items.length === 0) items.push(p.noResults);
  return message(title, p.resultsMatchday(round, league.rounds.length), items);
}

// ---------------------------------------------------------------------------------------------
// Élimination personnalisée
// ---------------------------------------------------------------------------------------------

/** « Phase N », et « Finale » pour la dernière. */
export function phaseName(phase: number, total: number, locale: Locale = 'fr'): string {
  const p = PHRASES[locale];
  return phase === total ? p.final : p.phase(phase);
}

/** `P2M3` → 3. */
const matchNumber = (id: string): number => Number(id.slice(id.indexOf('M') + 1));

function slotName(slot: ResolvedPhaseSlot, names: Names, p: Phrases): string {
  if (slot.playerId === null && slot.from !== null) {
    return p.qualifierOf(slot.from.rank, matchNumber(slot.from.matchId));
  }
  return nameOf(names, slot.playerId, p);
}

/** Les matchs d'une phase : « A vs B », ou « A vs B vs C (2 qualifiés) ». */
export function formatPhaseRound(
  draw: ResolvedPhaseDraw,
  phase: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const matches = draw.phases[phase - 1];
  if (!matches) throw new RangeError(`Phase inconnue : ${phase}.`);
  const items = matches.map((m) => {
    const versus = m.slots.map((s) => slotName(s, names, p)).join(' vs ');
    return m.slots.length > 2 ? `${versus} (${p.qualifying(m.qualifiers)})` : versus;
  });
  return message(title, phaseName(phase, draw.phases.length, locale), items);
}

/** Les qualifiés des matchs décidés d'une phase, et le vainqueur après la finale. */
export function formatPhaseResults(
  draw: ResolvedPhaseDraw,
  phase: number,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
): string {
  const p = PHRASES[locale];
  const matches = draw.phases[phase - 1];
  if (!matches) throw new RangeError(`Phase inconnue : ${phase}.`);
  const decided = matches.filter((m) => m.qualified.length > 0);
  const items = decided.map((m) => {
    const who = m.qualified.map((id) => nameOf(names, id, p)).join(', ');
    return p.qualifiedFrom(m.index, m.qualified.length, who);
  });
  if (items.length === 0) items.push(p.noResults);
  if (phase === draw.phases.length && draw.champion !== null) {
    items.push(`🏆 ${p.champion(nameOf(names, draw.champion, p))}`);
  }
  return message(title, p.resultsRound(phaseName(phase, draw.phases.length, locale)), items);
}

// ---------------------------------------------------------------------------------------------
// Classement
// ---------------------------------------------------------------------------------------------

/** Classement de la ligue : rang, pseudo et points. */
export function formatStandings(
  standings: Standings,
  names: Names,
  title?: string,
  locale: Locale = 'fr',
  /** Barème du tournoi : annoncé à côté de chaque place, une fois le classement final. */
  rewards: readonly RewardRule[] = [],
): string {
  const p = PHRASES[locale];
  const state = standings.complete
    ? p.standingsFinal
    : p.standingsProgress(standings.played, standings.total);
  const rows = standings.rows.map(
    (r, i) =>
      p.standingsRow(r.rank, nameOf(names, r.playerId, p), r.points) +
      (standings.complete ? rewardSuffix(rewards, i + 1) : ''),
  );
  return message(title, p.standings(state), rows);
}
