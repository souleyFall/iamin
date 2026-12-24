/**
 * Serveur de la démo : l'API d'i-am-in réduite à ce que le parcours de démonstration utilise, tenue en
 * mémoire dans le navigateur. Les règles reprennent `apps/api/src/tournaments` ; le tirage, les
 * résultats et le classement sont ceux de `@iamin/engine`. Rien ne sort de l'appareil.
 */
import {
  assertComposition,
  assertRewards,
  assertScore,
  awardsFor,
  bracketRanking,
  type Bracket,
  bracketResults,
  buildBracket,
  buildLeague,
  canRecomposeFrom,
  canReplaceInPhases,
  changedPlayedMatches,
  classicAlternatives,
  type Composition,
  computeStandings,
  drawPhases,
  EngineError,
  type League,
  leagueRanking,
  leagueResults,
  maxRewardPlaces,
  type PhaseDraw,
  type PhaseResults,
  recompose,
  type RewardRule,
  resolveBracket,
  THIRD_CODE,
  THIRD_PLACE_MIN_PLAYERS,
  withThirdPlace,
  resolvePhases,
  type Score,
} from '@iamin/engine';
import type {
  JournalEvent,
  Person,
  Presence,
  Registration,
  Tournament,
  TournamentFormat,
} from '../src/api/types';

export const GROUP_ID = '00000000-0000-4000-8000-000000000001';
export const STORAGE_KEY = 'iamin-demo';
const GROUP_NAME = 'Les Ninjas de Plato';
const ME: Person = { id: '00000000-0000-4000-8000-000000000002', username: 'toi' };
const OTHER: Person = { id: '00000000-0000-4000-8000-000000000003', username: 'sakura_admin' };

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem'>;
export interface Reply {
  status: number;
  body: unknown;
}
export type DemoServer = (method: string, path: string, body?: unknown, token?: string) => Reply;

interface Player extends Registration {
  validatedAt: number | null;
  fictitious: boolean;
  token: string | null;
}

interface Result {
  score?: Score;
  forfeitBy?: 'A' | 'B' | null;
  qualified?: string[];
  forfeits?: string[];
  version: number;
}

interface Stored extends Omit<Tournament, 'registrations' | 'winner'> {
  registrations: Player[];
  structure: Bracket | League | PhaseDraw | null;
  drawPlayers: string[];
  results: Record<string, Result>;
  events: JournalEvent[];
}

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function refuse(status: number, message: string): never {
  throw new Refusal(status, message);
}

const NOT_HERE = 'Pas disponible dans la démo.';
const uuid = () => crypto.randomUUID();
const secret = () => uuid().replaceAll('-', '');
const platoKey = (name: string) => name.normalize('NFKC').toLowerCase();
const isOpen = (t: Stored) => t.status === 'REGISTRATION' || t.status === 'CHECK_IN';
/** Comme le serveur : le pointage s'ouvre 15 minutes avant l'heure prévue (D41). */
const checkInOpen = (t: Stored) =>
  t.status === 'CHECK_IN' ||
  (t.status === 'REGISTRATION' &&
    t.startsAt !== null &&
    Date.now() >= new Date(t.startsAt).getTime() - 15 * 60_000);
/** Un joueur en liste d'attente se pointe aussi (D41). */
const canCheckIn = (r: Player) => r.status === 'ACCEPTED' || r.status === 'WAITLIST';

// --- Lecture des résultats ---------------------------------------------------------------------

const ghostsOf = (t: Stored) =>
  new Set(t.registrations.filter((r) => r.fictitious).map((r) => r.id));

const scoresOf = (results: Record<string, Result>): Record<string, Score> =>
  Object.fromEntries(Object.entries(results).flatMap(([c, r]) => (r.score ? [[c, r.score]] : [])));

const phaseResultsOf = (results: Record<string, Result>): PhaseResults =>
  Object.fromEntries(
    Object.entries(results).flatMap(([c, r]) =>
      r.qualified ? [[c, { qualified: r.qualified, forfeits: r.forfeits ?? [] }]] : [],
    ),
  );

/** Le tableau à jouer : celui du tirage, plus le match pour la 3e place si le tournoi le demande. */
const bracketOf = (t: Stored): Bracket => withThirdPlace(t.structure as Bracket, t.thirdPlace);

function effective(t: Stored, stored: Record<string, Score>) {
  const ghosts = ghostsOf(t);
  const isGhost = (id: string) => ghosts.has(id);
  return t.format === 'LEAGUE'
    ? leagueResults(t.structure as League, stored, isGhost, t.forfeitScore)
    : bracketResults(bracketOf(t), stored, isGhost);
}

function championId(t: Stored): string | null {
  const ghosts = ghostsOf(t);
  if (t.format === 'CUSTOM') {
    return resolvePhases(t.structure as PhaseDraw, phaseResultsOf(t.results), (id) =>
      ghosts.has(id),
    ).champion;
  }
  const { results } = effective(t, scoresOf(t.results));
  if (t.format === 'ELIMINATION') return resolveBracket(bracketOf(t), results).champion;
  const standings = computeStandings(t.structure as League, results, { allowDraws: t.allowDraws });
  return standings.complete ? (standings.rows[0]?.playerId ?? null) : null;
}

function syncStatus(t: Stored) {
  // Avec la 3e place, le tournoi n'est terminé que quand la finale ET ce match sont joués.
  const complete =
    t.format === 'ELIMINATION'
      ? resolveBracket(bracketOf(t), effective(t, scoresOf(t.results)).results).complete
      : championId(t) !== null;
  t.status = complete ? 'FINISHED' : 'STARTED';
}

function winnerName(t: Stored): string | null {
  if (t.status !== 'FINISHED') return null;
  const id = championId(t);
  return t.registrations.find((r) => r.id === id)?.platoName ?? null;
}

// --- Formes renvoyées à l'écran ----------------------------------------------------------------

const registrationView = ({ id, platoName, status, presence, createdAt }: Player) => ({
  id,
  platoName,
  status,
  presence,
  createdAt,
});

function head(t: Stored) {
  return {
    id: t.id,
    name: t.name,
    format: t.format,
    capacity: t.capacity,
    status: t.status,
    publicSlug: t.publicSlug,
    forfeitScore: t.forfeitScore,
    allowDraws: t.allowDraws,
    thirdPlace: t.thirdPlace,
    rewards: t.rewards,
    language: t.language,
    startsAt: t.startsAt,
    createdAt: t.createdAt,
    drawnAt: t.drawnAt,
    drawSeed: t.drawSeed,
    holder: t.holder,
    handoverTo: t.handoverTo,
    winner: winnerName(t),
  };
}

const people = (t: Stored) =>
  t.registrations
    .filter((r) => !r.fictitious)
    .sort((a, b) => (a.validatedAt ?? Infinity) - (b.validatedAt ?? Infinity));

const detail = (t: Stored) => ({ ...head(t), registrations: people(t).map(registrationView) });

function summary(t: Stored) {
  const count = (s: string) => people(t).filter((r) => r.status === s).length;
  return {
    ...head(t),
    counts: { pending: count('PENDING'), accepted: count('ACCEPTED'), waitlist: count('WAITLIST') },
  };
}

function drawView(t: Stored) {
  if (!t.structure) refuse(404, 'Le tirage n’est pas fait');
  const ghosts = ghostsOf(t);
  const isGhost = (id: string) => ghosts.has(id);
  const inDraw = new Set((t.structure as Bracket).draw);
  const fictitious = [...ghosts].filter((id) => inDraw.has(id)).sort();
  const running = t.status === 'STARTED';
  const common = {
    format: t.format,
    status: t.status,
    seed: t.drawSeed,
    drawnAt: t.drawnAt,
    initialPlayers: t.drawPlayers,
    forfeitScore: t.forfeitScore,
    allowDraws: t.allowDraws,
    thirdPlace: t.thirdPlace,
    rewards: t.rewards,
    players: t.registrations
      .filter((r) => r.status !== 'PENDING')
      .map(({ id, platoName, status }) => ({ id, platoName, status })),
    fictitious,
    versions: Object.fromEntries(Object.entries(t.results).map(([c, r]) => [c, r.version])),
  };

  if (t.format === 'CUSTOM') {
    const d = t.structure as PhaseDraw;
    const stored = phaseResultsOf(t.results);
    const resolved = resolvePhases(d, stored, isGhost);
    const played = Object.keys(t.results);
    let recomposableFrom: number | null = null;
    for (let from = 2; running && from <= d.phases.length; from++) {
      if (canRecomposeFrom(d, from, played)) {
        recomposableFrom = from;
        break;
      }
    }
    return {
      ...common,
      replaceable: running
        ? fictitious.filter((id) => canReplaceInPhases(d, id, 'nouveau', stored, isGhost))
        : [],
      walkovers: resolved.walkovers,
      forfeits: {},
      phases: resolved.phases,
      champion: resolved.champion,
      recomposableFrom,
      awards: [],
    };
  }

  const stored = scoresOf(t.results);
  const { results, walkovers } = effective(t, stored);
  const shared = {
    ...common,
    walkovers,
    replaceable: running ? fictitious.filter((id) => canReplaceGhost(t, id, stored)) : [],
    forfeits: Object.fromEntries(
      Object.entries(t.results).flatMap(([c, r]) => (r.forfeitBy ? [[c, r.forfeitBy]] : [])),
    ),
  };
  if (t.format === 'LEAGUE') {
    const league = t.structure as League;
    const standings = computeStandings(league, results, { allowDraws: t.allowDraws });
    return {
      ...shared,
      schedule: { legs: league.legs, rounds: league.rounds, rests: league.rests },
      scores: results,
      standings,
      awards: awardsDue(t, leagueRanking(standings), ghosts),
    };
  }
  const bracket = bracketOf(t);
  const resolved = resolveBracket(bracket, results);
  const realOnly = (id: string | null) => (id !== null && ghosts.has(id) ? null : id);
  return {
    ...shared,
    bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
    champion: resolved.champion,
    // Un fictif ne monte jamais sur le podium.
    podium: {
      first: realOnly(resolved.podium.first),
      second: realOnly(resolved.podium.second),
      third: realOnly(resolved.podium.third),
    },
    awards: awardsDue(t, bracketRanking(resolved), ghosts),
  };
}

/** Comme l'API (D44) : dues seulement à la fin du tournoi, jamais à un fictif, sans décalage. */
function awardsDue(t: Stored, ranking: readonly (string | null)[], ghosts: ReadonlySet<string>) {
  if (t.status !== 'FINISHED') return [];
  return awardsFor(
    t.rewards,
    ranking.map((id) => (id !== null && ghosts.has(id) ? null : id)),
  );
}

// --- Écritures ---------------------------------------------------------------------------------

function record(
  t: Stored,
  actor: Person | null,
  type: string,
  payload: Record<string, unknown> = {},
) {
  t.events.unshift({ id: uuid(), type, payload, createdAt: new Date().toISOString(), actor });
}

function assertHolder(t: Stored) {
  if (t.holder?.id !== ME.id) refuse(403, 'Prenez la main pour modifier ce tournoi');
}

function assertOpen(t: Stored, message = 'Le tirage est fait : la liste des joueurs est figée') {
  if (!isOpen(t)) refuse(409, message);
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (name.length < 2 || name.length > 32 || /[\p{Cc}\p{Cf}]/u.test(name)) {
    refuse(400, 'Pseudo : de 2 à 32 caractères');
  }
  return name;
}

function assertCapacity(format: TournamentFormat, capacity: number) {
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > 256) {
    refuse(400, 'Entre 2 et 256 places');
  }
  if (format === 'LEAGUE' && capacity > 32) refuse(400, 'Une ligue accepte 32 joueurs au plus');
  const other = format === 'ELIMINATION' ? classicAlternatives(capacity) : null;
  if (other) {
    refuse(
      400,
      `En élimination classique, le nombre de places doit être 2, 4, 8, 16… et non ${capacity}. Choisissez ${other.lower} ou ${other.upper}, ou l’élimination personnalisée.`,
    );
  }
}

const accepted = (t: Stored) => t.registrations.filter((r) => r.status === 'ACCEPTED').length;
const validatedStatus = (t: Stored) => (accepted(t) < t.capacity ? 'ACCEPTED' : 'WAITLIST');

const waitlist = (t: Stored) =>
  t.registrations
    .filter((r) => r.status === 'WAITLIST')
    .sort((a, b) => (a.validatedAt ?? 0) - (b.validatedAt ?? 0));

function promote(t: Stored, actor: Person | null) {
  const next = waitlist(t).slice(0, Math.max(0, t.capacity - accepted(t)));
  if (next.length === 0) return;
  for (const r of next) r.status = 'ACCEPTED';
  record(t, actor, 'PLAYER_PROMOTED', { registrationIds: next.map((r) => r.id) });
}

function newPlayer(t: Stored, name: string, extra: Partial<Player> = {}): Player {
  const platoName = name;
  if (t.registrations.some((r) => platoKey(r.platoName) === platoKey(platoName))) {
    refuse(409, 'Ce pseudo est déjà inscrit à ce tournoi');
  }
  const player: Player = {
    id: uuid(),
    platoName,
    status: 'PENDING',
    presence: 'UNKNOWN',
    createdAt: new Date().toISOString(),
    validatedAt: null,
    fictitious: false,
    token: null,
    ...extra,
  };
  t.registrations.push(player);
  return player;
}

const findPlayer = (t: Stored, id: string | undefined) =>
  t.registrations.find((r) => r.id === id) ?? refuse(404, 'Inscription introuvable');

interface Body {
  name?: string;
  format?: TournamentFormat;
  capacity?: number;
  forfeitScore?: number;
  language?: Tournament['language'];
  allowDraws?: boolean;
  thirdPlace?: boolean;
  rewards?: RewardRule[];
  startsAt?: string | null;
  status?: 'REGISTRATION' | 'CHECK_IN';
  presence?: Presence;
  legs?: 1 | 2;
  fictitious?: number;
  composition?: Composition;
  from?: number;
  a?: number;
  b?: number;
  winner?: 'a' | 'b';
  forfeit?: 'a' | 'b';
  qualified?: string[];
  forfeits?: string[];
  version?: number;
  outId?: string;
  inId?: string;
  toUserId?: string;
}

/** Même règle que l'API : élimination classique, 4 places au moins. */
function assertThirdPlace(format: TournamentFormat, capacity: number, thirdPlace: boolean) {
  if (!thirdPlace) return;
  if (format !== 'ELIMINATION') {
    refuse(400, 'Le match pour la 3e place n’existe qu’en élimination classique');
  }
  if (capacity < THIRD_PLACE_MIN_PLAYERS) {
    refuse(400, 'Le match pour la 3e place demande au moins 4 places (il faut des demi-finales)');
  }
}

/** Même règle que l'API : le barème tient dans les places du format (messages identiques). */
function assertRewardsFit(
  t: { format: TournamentFormat; capacity: number; thirdPlace: boolean },
  rules: RewardRule[],
) {
  if (rules.length === 0) return;
  try {
    assertRewards(rules, maxRewardPlaces(t));
  } catch (error) {
    if (error instanceof EngineError) refuse(400, error.message);
    throw error;
  }
}

function create(input: Body): Stored {
  const name = input.name?.trim() ?? '';
  if (name.length < 2 || name.length > 80) refuse(400, 'Nom : de 2 à 80 caractères');
  const format = input.format ?? 'ELIMINATION';
  const capacity = input.capacity ?? 0;
  assertCapacity(format, capacity);
  assertThirdPlace(format, capacity, input.thirdPlace === true);
  assertRewardsFit(
    { format, capacity, thirdPlace: input.thirdPlace === true },
    input.rewards ?? [],
  );
  const t: Stored = {
    id: uuid(),
    name,
    format,
    capacity,
    status: 'REGISTRATION',
    publicSlug: secret(),
    forfeitScore: input.forfeitScore ?? 3,
    allowDraws: format === 'LEAGUE' && input.allowDraws === true,
    thirdPlace: input.thirdPlace === true,
    rewards: input.rewards ?? [],
    language: input.language ?? 'fr',
    startsAt: input.startsAt ?? null,
    createdAt: new Date().toISOString(),
    drawnAt: null,
    drawSeed: null,
    holder: ME,
    handoverTo: null,
    registrations: [],
    structure: null,
    drawPlayers: [],
    results: {},
    events: [],
  };
  record(t, ME, 'TOURNAMENT_CREATED', {
    format,
    capacity,
    allowDraws: t.allowDraws,
    thirdPlace: t.thirdPlace,
    rewards: t.rewards,
  });
  return t;
}

function update(t: Stored, input: Body) {
  assertHolder(t);
  if (!isOpen(t) && input.thirdPlace !== undefined) {
    refuse(409, 'Le tirage est fait : le match pour la 3e place est figé');
  }
  if (!isOpen(t) && input.rewards !== undefined) {
    refuse(409, 'Le tirage est fait : les récompenses sont figées');
  }
  if (!isOpen(t) && (input.status || input.capacity !== undefined || input.format)) {
    refuse(409, 'Le tirage est fait : les places et la phase sont figées');
  }
  if (input.format && t.format === 'LEAGUE') refuse(400, 'Le format d’une ligue ne change pas');
  if (input.capacity !== undefined || input.format) {
    const capacity = input.capacity ?? t.capacity;
    assertCapacity(input.format ?? t.format, capacity);
    if (capacity < accepted(t)) refuse(409, 'Trop de joueurs déjà acceptés pour ce nombre');
  }
  if (
    input.thirdPlace !== undefined ||
    input.capacity !== undefined ||
    input.format ||
    input.rewards !== undefined
  ) {
    const next = {
      format: input.format ?? t.format,
      capacity: input.capacity ?? t.capacity,
      thirdPlace: input.thirdPlace ?? t.thirdPlace,
    };
    assertThirdPlace(next.format, next.capacity, next.thirdPlace);
    assertRewardsFit(next, input.rewards ?? t.rewards);
  }
  const {
    name,
    capacity,
    format,
    forfeitScore,
    language,
    allowDraws,
    thirdPlace,
    rewards,
    startsAt,
    status,
  } = input;
  const changes = Object.fromEntries(
    Object.entries({
      name,
      capacity,
      format,
      forfeitScore,
      language,
      allowDraws,
      thirdPlace,
      rewards,
      startsAt,
      status,
    }).filter(([, v]) => v !== undefined),
  );
  Object.assign(t, changes);
  record(t, ME, 'TOURNAMENT_UPDATED', changes);
  promote(t, ME);
}

function draw(t: Stored, { legs = 1, fictitious = 0, composition }: Body) {
  assertHolder(t);
  if (t.status !== 'CHECK_IN') {
    refuse(
      409,
      t.status === 'REGISTRATION'
        ? 'Ouvrez le pointage avant le tirage'
        : 'Le tirage est déjà fait',
    );
  }
  const present = t.registrations.filter(
    (r) => r.status === 'ACCEPTED' && r.presence === 'PRESENT',
  );
  if (present.length < 2) refuse(409, 'Il faut au moins 2 joueurs présents pour tirer au sort');
  if (fictitious > Math.max(0, t.capacity - present.length)) {
    refuse(400, 'Les joueurs fictifs ne peuvent pas dépasser les places libres');
  }
  const total = present.length + fictitious;
  if (t.format === 'ELIMINATION' && classicAlternatives(total)) {
    refuse(400, `En élimination classique, il faut 2, 4, 8, 16… joueurs, et non ${total}.`);
  }
  if (t.thirdPlace && total < THIRD_PLACE_MIN_PLAYERS) {
    refuse(
      400,
      'Le match pour la 3e place demande au moins 4 joueurs au tirage : ajoutez des joueurs fictifs, ou retirez cette option',
    );
  }
  if (t.format === 'CUSTOM') {
    if (!composition) refuse(400, 'Composez les phases avant le tirage');
    try {
      assertComposition(composition, total);
    } catch (error) {
      if (error instanceof EngineError) refuse(400, error.message);
      throw error;
    }
  }
  const bots = Array.from({ length: fictitious }, (_, i) =>
    newPlayer(t, `Fictif ${i + 1}`, {
      status: 'ACCEPTED',
      presence: 'PRESENT',
      fictitious: true,
    }),
  );
  const ids = [...present, ...bots].map((r) => r.id).sort();
  const seed = secret();
  const options = { fictitious: (id: string) => bots.some((b) => b.id === id) };
  t.structure =
    t.format === 'LEAGUE'
      ? buildLeague(ids, seed, { legs })
      : t.format === 'CUSTOM'
        ? drawPhases(ids, seed, composition!, options)
        : buildBracket(ids, seed, options);
  Object.assign(t, {
    status: 'STARTED',
    drawSeed: seed,
    drawPlayers: ids,
    drawnAt: new Date().toISOString(),
  });
  record(t, ME, 'DRAW_DONE', {
    seed,
    players: ids.length,
    fictitious,
    legs: t.format === 'LEAGUE' ? legs : null,
  });
}

/** Les joueurs d'un tableau ou d'une ligue, match par match. */
function matchPlayers(t: Stored, results: Record<string, Score>): Map<string, string[]> {
  if (t.format === 'LEAGUE') {
    return new Map((t.structure as League).rounds.flat().map((m) => [m.id, [m.a, m.b]]));
  }
  return new Map(
    resolveBracket(bracketOf(t), results)
      .rounds.flat()
      .map((m) => [m.id, [m.a, m.b].filter((x): x is string => x !== null)]),
  );
}

/** Le vainqueur de `code` va-t-il jusqu'à un match déjà saisi (à travers les victoires d'office) ? */
function winnerAlreadyPlayed(t: Stored, code: string, stored: Record<string, Score>): boolean {
  const matches = bracketOf(t).rounds.flat();
  const walkovers = new Set(effective(t, stored).walkovers);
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

function canReplaceGhost(t: Stored, ghostId: string, stored: Record<string, Score>): boolean {
  if (t.format === 'LEAGUE') return true;
  const first = bracketOf(t).rounds[0]?.find((m) =>
    [m.a, m.b].some((slot) => slot.kind === 'player' && slot.playerId === ghostId),
  );
  return first !== undefined && !winnerAlreadyPlayed(t, first.id, stored);
}

/** `THIRD` a un score et dépend du perdant de `code` : le corriger changerait ses joueurs. */
function thirdDependsOn(t: Stored, code: string, stored: Record<string, Score>): boolean {
  if (!(THIRD_CODE in stored)) return false;
  const third = bracketOf(t)
    .rounds.flat()
    .find((m) => m.id === THIRD_CODE);
  return [third?.a, third?.b].some((s) => s?.kind === 'loser-of' && s.matchId === code);
}

const DOWNSTREAM = 'Un match suivant a déjà un résultat : corrigez-le d’abord';

function setResult(t: Stored, code: string, input: Body) {
  assertHolder(t);
  if (!t.structure) refuse(409, 'Le tirage n’est pas fait');
  const ghosts = ghostsOf(t);
  const seen = t.results[code]?.version ?? 0;
  if (input.version !== undefined && input.version !== seen) {
    refuse(409, 'Ce score a changé depuis : rechargez la page');
  }

  if (t.format === 'CUSTOM') {
    const d = t.structure as PhaseDraw;
    if (!d.phases.flat().some((m) => m.id === code)) refuse(404, 'Match introuvable');
    if (!input.qualified) refuse(400, 'Désignez les qualifiés de ce match');
    const isGhost = (id: string) => ghosts.has(id);
    const before = phaseResultsOf(t.results);
    const target = resolvePhases(d, before, isGhost)
      .phases.flat()
      .find((m) => m.id === code);
    if (target?.status === 'walkover') refuse(409, 'Ce match est gagné d’office');
    const result = { qualified: input.qualified, forfeits: input.forfeits ?? [] };
    const next = { ...before, [code]: result };
    if (changedPlayedMatches(d, before, next, isGhost).length > 0) refuse(409, DOWNSTREAM);
    resolvePhases(d, next, isGhost);
    t.results[code] = { ...result, version: seen + 1 };
    record(t, ME, 'RESULT_SET', { code, ...result, version: seen + 1 });
    syncStatus(t);
    return;
  }

  const isBracket = t.format === 'ELIMINATION';
  const score: Score = input.forfeit
    ? input.forfeit === 'a'
      ? { a: 0, b: t.forfeitScore }
      : { a: t.forfeitScore, b: 0 }
    : input.winner
      ? { a: input.winner === 'a' ? 1 : 0, b: input.winner === 'b' ? 1 : 0 }
      : { a: input.a ?? -1, b: input.b ?? -1 };
  assertScore(code, score, { allowDraw: !isBracket && t.allowDraws });
  const current = scoresOf(t.results);
  const players = matchPlayers(t, effective(t, current).results).get(code);
  if (!players) refuse(404, 'Match introuvable');
  if (players.some((id) => ghosts.has(id))) refuse(409, 'Ce match est gagné d’office');
  if (isBracket) {
    const winnerOf = (stored: Record<string, Score>) =>
      resolveBracket(bracketOf(t), effective(t, stored).results)
        .rounds.flat()
        .find((m) => m.id === code)?.winner;
    const next = { ...current, [code]: score };
    if (current[code] && winnerOf(current) !== winnerOf(next)) {
      if (winnerAlreadyPlayed(t, code, current)) refuse(409, DOWNSTREAM);
      if (thirdDependsOn(t, code, current)) refuse(409, DOWNSTREAM);
    }
  }
  const forfeitBy = input.forfeit ? (input.forfeit === 'a' ? 'A' : 'B') : null;
  t.results[code] = { score, forfeitBy, version: seen + 1 };
  record(
    t,
    ME,
    'RESULT_SET',
    isBracket
      ? { code, winner: score.a > score.b ? 'a' : 'b', forfeitBy, version: seen + 1 }
      : { code, ...score, forfeitBy, version: seen + 1 },
  );
  syncStatus(t);
}

function deleteResult(t: Stored, code: string) {
  assertHolder(t);
  if (!t.results[code]) refuse(404, 'Aucun score à annuler');
  const rest = Object.fromEntries(Object.entries(t.results).filter(([c]) => c !== code));
  if (t.format === 'CUSTOM') {
    const ghosts = ghostsOf(t);
    const changed = changedPlayedMatches(
      t.structure as PhaseDraw,
      phaseResultsOf(t.results),
      phaseResultsOf(rest),
      (id) => ghosts.has(id),
    );
    if (changed.length > 0) refuse(409, DOWNSTREAM);
  } else if (
    t.format === 'ELIMINATION' &&
    (winnerAlreadyPlayed(t, code, scoresOf(t.results)) ||
      thirdDependsOn(t, code, scoresOf(t.results)))
  ) {
    refuse(409, DOWNSTREAM);
  }
  t.results = rest;
  record(t, ME, 'RESULT_DELETED', { code });
  syncStatus(t);
}

function replaceId(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value)) return value.map((v) => replaceId(v, from, to));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceId(v, from, to)]));
  }
  return value;
}

function replacePlayer(t: Stored, { outId = '', inId, name }: Body) {
  assertHolder(t);
  if (t.status !== 'STARTED') refuse(409, 'Le tournoi est terminé');
  const inDraw = new Set((t.structure as Bracket).draw);
  if (!inDraw.has(outId)) refuse(404, 'Joueur à remplacer introuvable');
  const out = findPlayer(t, outId);
  if (!out.fictitious && name !== undefined) {
    refuse(400, 'Seul un joueur fictif peut être remplacé par un nouveau joueur');
  }
  const view = drawView(t);
  if (out.fictitious) {
    if (!view.replaceable.includes(outId))
      refuse(409, 'Ce joueur fictif ne peut plus être remplacé');
  } else if (t.format === 'CUSTOM') {
    const ghosts = ghostsOf(t);
    const free = canReplaceInPhases(
      t.structure as PhaseDraw,
      outId,
      'nouveau',
      phaseResultsOf(t.results),
      (id) => ghosts.has(id),
    );
    if (!free) refuse(409, 'Ce joueur a déjà joué : impossible de le remplacer');
  } else {
    const current = scoresOf(t.results);
    for (const [code, who] of matchPlayers(t, effective(t, current).results)) {
      if (code in current && who.includes(outId)) {
        refuse(409, 'Ce joueur a déjà joué : impossible de le remplacer');
      }
    }
  }
  let incoming: Player;
  if (name !== undefined) {
    const clean = cleanName(name);
    incoming =
      t.registrations.find((r) => platoKey(r.platoName) === platoKey(clean)) ??
      newPlayer(t, clean, { validatedAt: Date.now() });
  } else {
    incoming = findPlayer(t, inId);
  }
  if (inDraw.has(incoming.id)) refuse(409, 'Ce joueur est déjà dans le tirage');
  t.structure = replaceId(t.structure, outId, incoming.id) as Stored['structure'];
  out.status = 'REPLACED';
  Object.assign(incoming, { status: 'ACCEPTED', presence: 'PRESENT' });
  record(t, ME, 'PLAYER_REPLACED', { outId, inId: incoming.id });
}

function relay(t: Stored, method: string, action: string, body: Body) {
  if (action === 'take') {
    if (t.holder?.id === ME.id) refuse(409, 'Vous tenez déjà la main');
    const type = t.holder ? 'RELAY_RECLAIMED' : 'RELAY_TAKEN';
    t.holder = ME;
    t.handoverTo = null;
    record(t, ME, type);
    return;
  }
  assertHolder(t);
  if (action === 'release') {
    t.holder = null;
    t.handoverTo = null;
    record(t, ME, 'RELAY_RELEASED');
  } else if (action === 'offer' && method === 'POST') {
    if (body.toUserId !== OTHER.id) refuse(404, 'Admin introuvable dans ce groupe');
    t.handoverTo = OTHER;
    record(t, ME, 'RELAY_OFFERED', { toUserId: OTHER.id });
  } else if (action === 'offer') {
    t.handoverTo = null;
    record(t, ME, 'RELAY_CANCELED', { toUserId: OTHER.id });
  } else {
    refuse(403, NOT_HERE);
  }
}

function journal(t: Stored, query: URLSearchParams) {
  const limit = Math.min(Number(query.get('limit') ?? 50), 100);
  const before = query.get('before');
  const start = before ? t.events.findIndex((e) => e.id === before) + 1 : 0;
  const events = t.events.slice(start, start + limit);
  return {
    events,
    nextBefore: t.events.length > start + limit ? (events.at(-1)?.id ?? null) : null,
    refs: {
      players: Object.fromEntries(t.registrations.map((r) => [r.id, r.platoName])),
      users: { [ME.id]: ME.username, [OTHER.id]: OTHER.username },
    },
  };
}

// --- Routes ------------------------------------------------------------------------------------

const SESSION = {
  user: {
    id: ME.id,
    username: ME.username,
    platoUsername: 'toi',
    role: 'MEMBER',
    mfaEnabled: false,
  },
  csrfToken: 'demo',
};

const GROUP = {
  id: GROUP_ID,
  name: GROUP_NAME,
  myRole: 'ADMIN',
  members: [ME, OTHER].map((p) => ({
    userId: p.id,
    username: p.username,
    platoUsername: p.username,
    role: 'ADMIN',
  })),
};

function publicRoute(
  all: Stored[],
  method: string,
  parts: string[],
  body: Body,
  token: string | undefined,
): Reply {
  if (parts[0] === 'tournaments') {
    const t = all.find((x) => x.publicSlug === parts[1]) ?? refuse(404, 'Tournoi introuvable');
    const open = { registrationOpen: isOpen(t) };
    const { name, format, status, language, startsAt } = t;
    const info = { name, format, status, language, startsAt, ...open };
    if (method === 'POST' && parts[2] === 'registrations') {
      assertOpen(t, 'Les inscriptions sont closes');
      const key = secret();
      const player = newPlayer(t, cleanName(body.name), { token: key });
      record(t, null, 'PLAYER_REGISTERED', { registrationId: player.id });
      return { status: 201, body: { registration: registrationView(player), token: key } };
    }
    if (parts[2] !== 'view') return { status: 200, body: info };
    const shared = { ...info, revision: t.events.length };
    if (!t.structure) {
      const players = t.registrations
        .filter((r) => r.status !== 'PENDING')
        .map((r) => ({ id: r.id, platoName: r.platoName, status: r.status }));
      return { status: 200, body: { ...shared, drawn: false, players } };
    }
    const view = Object.fromEntries(
      Object.entries(drawView(t)).filter(([k]) => k !== 'versions' && k !== 'recomposableFrom'),
    );
    return { status: 200, body: { ...shared, ...view, drawn: true } };
  }

  if (parts[0] === 'registration') {
    for (const t of all) {
      const player = t.registrations.find((r) => token && r.token === token);
      if (!player) continue;
      if (method === 'POST' && parts[1] === 'check-in') {
        if (!checkInOpen(t)) refuse(409, 'Le pointage n’est pas ouvert');
        if (!canCheckIn(player))
          refuse(409, 'Seuls les joueurs acceptés ou en liste d’attente se pointent');
        player.presence = 'PRESENT';
        record(t, null, 'PRESENCE_SET', { registrationId: player.id, presence: 'PRESENT' });
        return { status: 200, body: registrationView(player) };
      }
      if (method === 'DELETE') {
        assertOpen(t, 'Le tirage est fait : prévenez un admin pour vous retirer');
        t.registrations = t.registrations.filter((r) => r !== player);
        record(t, null, 'PLAYER_WITHDREW', { registrationId: player.id });
        promote(t, null);
        return { status: 204, body: undefined };
      }
      const position = waitlist(t).indexOf(player);
      return {
        status: 200,
        body: {
          ...registrationView(player),
          waitlistPosition: position < 0 ? null : position + 1,
          checkInOpen: checkInOpen(t),
          tournament: { name: t.name, status: t.status },
        },
      };
    }
    refuse(404, 'Inscription introuvable');
  }
  return refuse(403, NOT_HERE);
}

function tournamentRoute(
  all: Stored[],
  method: string,
  parts: string[],
  query: URLSearchParams,
  body: Body,
): Reply {
  const ok = (value: unknown, status = 200): Reply => ({ status, body: value });
  const [id, section, key, action] = parts;
  if (!id) {
    if (method === 'GET') return ok([...all].reverse().map(summary));
    const created = create(body);
    all.push(created);
    return ok(head(created), 201);
  }
  const t = all.find((x) => x.id === id) ?? refuse(404, 'Tournoi introuvable');
  if (!section) {
    if (method === 'PATCH') update(t, body);
    return ok(detail(t));
  }
  if (section === 'registrations') {
    if (method === 'GET') refuse(403, NOT_HERE);
    assertHolder(t);
    if (!key) {
      assertOpen(t);
      const player = newPlayer(t, cleanName(body.name), {
        status: validatedStatus(t),
        validatedAt: Date.now(),
      });
      record(t, ME, 'PLAYER_ADDED', { registrationId: player.id, status: player.status });
      return ok(registrationView(player), 201);
    }
    const player = findPlayer(t, key);
    if (action === 'accept') {
      assertOpen(t);
      if (player.status !== 'PENDING') refuse(409, 'Cette inscription est déjà validée');
      player.status = validatedStatus(t);
      player.validatedAt = Date.now();
      record(t, ME, 'PLAYER_ACCEPTED', { registrationId: player.id, status: player.status });
    } else if (method === 'DELETE') {
      assertOpen(t, 'Utilisez le remplacement pour changer un joueur');
      t.registrations = t.registrations.filter((r) => r !== player);
      record(t, ME, 'PLAYER_REMOVED', { registrationId: player.id });
      promote(t, ME);
      return ok(undefined, 204);
    } else {
      if (t.status !== 'CHECK_IN') refuse(409, 'Le pointage n’est pas ouvert');
      if (!canCheckIn(player))
        refuse(409, 'Seuls les joueurs acceptés ou en liste d’attente se pointent');
      player.presence = body.presence ?? 'UNKNOWN';
      record(t, ME, 'PRESENCE_SET', { registrationId: player.id, presence: player.presence });
    }
    return ok(registrationView(player));
  }
  if (section === 'draw') {
    if (method === 'POST') draw(t, body);
    return ok(drawView(t), method === 'POST' ? 201 : 200);
  }
  if (section === 'matches' && key) {
    if (method === 'DELETE') deleteResult(t, key);
    else setResult(t, key, body);
    return ok(drawView(t));
  }
  if (section === 'phases') {
    assertHolder(t);
    if (t.format !== 'CUSTOM' || t.status !== 'STARTED') refuse(409, 'Phases non modifiables');
    const d = t.structure as PhaseDraw;
    const from = body.from ?? 0;
    if (from <= d.phases.length && !canRecomposeFrom(d, from, Object.keys(t.results))) {
      refuse(409, 'Cette phase ne peut plus être modifiée : des résultats sont déjà saisis');
    }
    t.structure = recompose(d, from, body.composition ?? []);
    record(t, ME, 'PHASES_CHANGED', { from, composition: body.composition });
    return ok(drawView(t));
  }
  if (section === 'replacements') {
    replacePlayer(t, body);
    return ok(drawView(t));
  }
  if (section === 'relay' && key) {
    relay(t, method, key, body);
    return ok(detail(t));
  }
  if (section === 'events') return ok(journal(t, query));
  return refuse(403, NOT_HERE);
}

export function createDemoServer(storage: DemoStorage): DemoServer {
  return (method, path, body, token) => {
    // Relu à chaque appel : « Recommencer » et le rechargement d'une page repartent du bon état.
    const all = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]') as Stored[];
    const url = new URL(path, 'https://demo.invalid');
    const parts = url.pathname.split('/').filter(Boolean);
    const input = (body ?? {}) as Body;
    try {
      let reply: Reply;
      if (url.pathname === '/auth/me') reply = { status: 200, body: SESSION };
      else if (url.pathname === '/groups' && method === 'GET') {
        const entry = { id: GROUP_ID, name: GROUP_NAME, myRole: 'ADMIN', memberCount: 2 };
        reply = { status: 200, body: [entry] };
      } else if (parts[0] === 'groups' && parts[1] === GROUP_ID && method === 'GET' && !parts[2]) {
        reply = { status: 200, body: GROUP };
      } else if (parts[0] === 'groups' && parts[1] === GROUP_ID && parts[2] === 'tournaments') {
        reply = tournamentRoute(all, method, parts.slice(3), url.searchParams, input);
      } else if (parts[0] === 'public') {
        reply = publicRoute(all, method, parts.slice(1), input, token);
      } else {
        refuse(403, NOT_HERE);
      }
      // Une écriture refusée n'arrive pas jusqu'ici : rien d'à moitié fait n'est gardé.
      if (method !== 'GET') storage.setItem(STORAGE_KEY, JSON.stringify(all));
      return reply;
    } catch (error) {
      if (error instanceof Refusal) {
        return { status: error.status, body: { message: error.message } };
      }
      if (error instanceof EngineError) return { status: 409, body: { message: error.message } };
      throw error;
    }
  };
}
