import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type Prisma,
  Presence,
  RegistrationStatus,
  Side,
  TournamentFormat,
  TournamentStatus,
} from '@prisma/client';
import {
  assertComposition,
  assertScore,
  type Bracket,
  buildBracket,
  buildLeague,
  canReplaceInPhases,
  classicAlternatives,
  type Composition,
  computeStandings,
  drawPhases,
  EngineError,
  type League,
  type PhaseDraw,
  type PhaseResults,
  resolveBracket,
  resolvePhases,
  awardsFor,
  bracketRanking,
  leagueRanking,
  type RewardRule,
  type Score,
  THIRD_CODE,
  THIRD_PLACE_MIN_PLAYERS,
} from '@iamin/engine';
import { PrismaService } from '../prisma.service';
import { EventsService } from './events.service';
import {
  bracketOf,
  canReplaceGhost,
  effectiveResults,
  ghostKey,
  ghostName,
  realPodium,
  winnerAlreadyPlayed,
} from './ghosts';
import {
  assertNewResult,
  assertUntouched,
  changedPhases,
  isGhostIn,
  phaseChampion,
  phaseRows,
  recomposableFrom,
  replaceableGhosts,
  toPhaseResults,
} from './phases';
import { assertHolder, isOpen, platoKey, TournamentsService } from './tournaments.service';

type Tx = Prisma.TransactionClient;

const NOT_DRAWN = 'Le tirage n’est pas fait';
const MATCH_NOT_FOUND = 'Match introuvable';

/**
 * Ligue : un score `{ a, b }`. Élimination directe : le vainqueur `{ winner }`, sans score (on ne
 * garde en interne que 1-0 ou 0-1 pour faire avancer le tableau). Dans les deux : un forfait.
 * version : celle du résultat que l'écran affichait (0 s'il n'y en avait pas) ; voir setResult.
 */
export type ResultInput = (
  | { a: number; b: number }
  | { winner: 'a' | 'b' }
  | { forfeit: 'a' | 'b' }
  | { qualified: string[]; forfeits?: string[] }
) & {
  version?: number;
};

interface Drawn {
  id: string;
  format: TournamentFormat;
  status: TournamentStatus;
  forfeitScore: number;
  allowDraws: boolean;
  thirdPlace: boolean;
  rewards: unknown;
  drawSeed: string | null;
  drawPlayers: string[];
  drawLegs: number | null;
  drawnAt: Date | null;
  structure: unknown;
}

const drawnSelect = {
  id: true,
  format: true,
  status: true,
  forfeitScore: true,
  allowDraws: true,
  thirdPlace: true,
  rewards: true,
  drawSeed: true,
  drawPlayers: true,
  drawLegs: true,
  drawnAt: true,
  structure: true,
} as const;

/** Le moteur lève `EngineError` pour une donnée invalide ou un état impossible : on le traduit. */
function engineConflict<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof EngineError) throw new ConflictException(error.message);
    throw error;
  }
}

/** Ce que seuls les admins reçoivent : un spectateur n'en a pas l'usage. */
const ADMIN_ONLY = new Set(['versions', 'recomposableFrom']);

function withoutAdminFields<T extends object>(view: T): Omit<T, 'versions' | 'recomposableFrom'> {
  return Object.fromEntries(Object.entries(view).filter(([key]) => !ADMIN_ONLY.has(key))) as Omit<
    T,
    'versions' | 'recomposableFrom'
  >;
}

/** Version optimiste : un écran périmé (le résultat a changé depuis) ne peut pas l'écraser. */
function nextVersion(seen: number | undefined, stored: number | undefined): number {
  if (seen !== undefined && seen !== (stored ?? 0)) {
    throw new ConflictException('Ce score a changé depuis : rechargez la page');
  }
  return (stored ?? 0) + 1;
}

/** Remplace un identifiant partout dans la structure JSON (les codes de match ne sont pas des uuid). */
function replaceId(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value)) return value.map((v) => replaceId(v, from, to));
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, replaceId(v, from, to)]));
  }
  return value;
}

/**
 * Tirage, scores, forfaits et remplacements.
 *
 * Comme `TournamentsService`, chaque méthode reçoit le `groupId` vérifié par `GroupGuard` et ne
 * lit un tournoi qu'avec lui (R1). Toute écriture verrouille la ligne du tournoi : deux scores
 * saisis en même temps sont appliqués l'un après l'autre, jamais mélangés.
 */
@Injectable()
export class MatchesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TournamentsService) private readonly tournaments: TournamentsService,
    @Inject(EventsService) private readonly events: EventsService,
  ) {}

  /**
   * Tire au sort les joueurs ACCEPTÉS et PRÉSENTS, plus les joueurs fictifs demandés. La graine est choisie par le serveur : l'admin
   * ne peut pas « essayer » des graines jusqu'à obtenir le tirage qu'il veut. Elle est publiée
   * avec la liste triée des joueurs, donc n'importe qui peut refaire le tirage et comparer.
   */
  async draw(
    groupId: string,
    actorId: string,
    tournamentId: string,
    legs: 1 | 2 = 1,
    fictitious = 0,
    composition?: Composition,
  ) {
    await this.prisma.$transaction(async (tx) => {
      assertHolder(await this.tournaments.lockTournament(tx, groupId, tournamentId), actorId);
      const tournament = await tx.tournament.findUniqueOrThrow({
        where: { id: tournamentId },
        select: {
          format: true,
          status: true,
          capacity: true,
          language: true,
          thirdPlace: true,
        },
      });
      if (tournament.status !== TournamentStatus.CHECK_IN) {
        throw new ConflictException(
          tournament.status === TournamentStatus.REGISTRATION
            ? 'Ouvrez le pointage avant le tirage'
            : 'Le tirage est déjà fait',
        );
      }
      const present = await tx.registration.findMany({
        where: {
          tournamentId,
          status: RegistrationStatus.ACCEPTED,
          presence: Presence.PRESENT,
        },
        select: { id: true },
      });
      if (present.length < 2) {
        throw new ConflictException('Il faut au moins 2 joueurs présents pour tirer au sort');
      }
      // Les fictifs n'occupent que les places que les joueurs présents laissent libres.
      const free = Math.max(0, tournament.capacity - present.length);
      if (fictitious > free) {
        throw new BadRequestException(
          `Les joueurs fictifs ne peuvent pas dépasser les places libres : ${free} au plus`,
        );
      }
      // Élimination classique : 1 contre 1 jusqu'à la finale, donc aucun bye.
      const other =
        tournament.format === TournamentFormat.ELIMINATION
          ? classicAlternatives(present.length + fictitious)
          : null;
      if (other) {
        throw new BadRequestException(
          `En élimination classique, il faut 2, 4, 8, 16… joueurs au tirage, et non ${present.length + fictitious}. Passez à ${other.lower} ou à ${other.upper} joueurs, ou en élimination personnalisée.`,
        );
      }
      // Le match pour la 3e place demande des demi-finales : au moins 4 joueurs au tirage.
      if (tournament.thirdPlace && present.length + fictitious < THIRD_PLACE_MIN_PLAYERS) {
        throw new BadRequestException(
          `Le match pour la 3e place demande au moins ${THIRD_PLACE_MIN_PLAYERS} joueurs au tirage : ajoutez des joueurs fictifs, ou retirez cette option`,
        );
      }
      const isCustom = tournament.format === TournamentFormat.CUSTOM;
      if (!isCustom && composition) {
        throw new BadRequestException(
          'La composition des phases ne concerne que l’élimination personnalisée',
        );
      }
      if (isCustom) {
        if (!composition) throw new BadRequestException('Composez les phases avant le tirage');
        // Vérifiée avant de créer les fictifs : elle porte sur tout le monde, fictifs compris.
        try {
          assertComposition(composition, present.length + fictitious);
        } catch (error) {
          if (error instanceof EngineError) throw new BadRequestException(error.message);
          throw error;
        }
      }
      const ids = present.map((p) => p.id);
      const bots = new Set<string>();
      for (let n = 1; n <= fictitious; n++) {
        const ghost = await tx.registration.create({
          data: {
            tournamentId,
            platoName: ghostName(tournament.language, n),
            platoKey: ghostKey(n),
            status: RegistrationStatus.ACCEPTED,
            presence: Presence.PRESENT,
            fictitious: true,
          },
          select: { id: true },
        });
        ids.push(ghost.id);
        bots.add(ghost.id);
      }
      ids.sort();
      const seed = randomBytes(16).toString('hex');
      const isLeague = tournament.format === TournamentFormat.LEAGUE;
      const options = { fictitious: (id: string) => bots.has(id) };
      const structure = isLeague
        ? buildLeague(ids, seed, { legs })
        : composition
          ? drawPhases(ids, seed, composition, options)
          : buildBracket(ids, seed, options);
      await tx.tournament.update({
        where: { id: tournamentId },
        data: {
          status: TournamentStatus.STARTED,
          drawSeed: seed,
          drawPlayers: ids,
          drawLegs: isLeague ? legs : null,
          structure: structure as unknown as Prisma.InputJsonValue,
          drawnAt: new Date(),
        },
      });
      await this.events.record(tx, tournamentId, actorId, 'DRAW_DONE', {
        seed,
        players: ids.length,
        fictitious,
        legs: isLeague ? legs : null,
      });
    });
    return this.get(groupId, tournamentId);
  }

  /** État complet : tableau ou calendrier, scores, classement, noms des joueurs. */
  async get(groupId: string, tournamentId: string) {
    return this.buildView(this.prisma, groupId, tournamentId);
  }

  /** Saisit ou corrige un score, ou un forfait (le vainqueur reçoit le score par défaut du tournoi). */
  async setResult(
    groupId: string,
    actorId: string,
    tournamentId: string,
    code: string,
    input: ResultInput,
  ) {
    await this.prisma.$transaction(async (tx) => {
      assertHolder(await this.tournaments.lockTournament(tx, groupId, tournamentId), actorId);
      const t = await this.drawnTournament(tx, tournamentId);
      const matchIds = this.matchCodes(t);
      if (!matchIds.has(code)) throw new NotFoundException(MATCH_NOT_FOUND);

      if (t.format === TournamentFormat.CUSTOM) {
        await this.setPhaseResult(tx, t, actorId, code, input);
        return;
      }
      if ('qualified' in input) {
        throw new BadRequestException(
          'Les qualifiés ne se désignent qu’en élimination personnalisée',
        );
      }

      const isBracket = t.format === TournamentFormat.ELIMINATION;
      if ('winner' in input && !isBracket) {
        throw new BadRequestException('Une ligue demande le score du match');
      }
      if ('a' in input && isBracket) {
        throw new BadRequestException(
          'En élimination directe, désignez le vainqueur : pas de score',
        );
      }
      const score: Score =
        'forfeit' in input
          ? input.forfeit === 'a'
            ? { a: 0, b: t.forfeitScore }
            : { a: t.forfeitScore, b: 0 }
          : 'winner' in input
            ? input.winner === 'a'
              ? { a: 1, b: 0 }
              : { a: 0, b: 1 }
            : { a: input.a, b: input.b };
      try {
        assertScore(code, score, { allowDraw: !isBracket && t.allowDraws });
      } catch (error) {
        if (error instanceof EngineError) throw new BadRequestException(error.message);
        throw error;
      }

      const current = await this.scores(tx, tournamentId);
      const ghosts = await this.ghosts(tx, tournamentId);
      const played = effectiveResults(t, current, ghosts);
      if (
        this.playersByMatch(t, played.results)
          .get(code)
          ?.some((id) => ghosts.has(id))
      ) {
        throw new ConflictException('Ce match est gagné d’office : il n’y a rien à saisir');
      }
      const next = { ...current, [code]: score };
      if (t.format === TournamentFormat.ELIMINATION) {
        const bracket = bracketOf(t);
        const before = resolveBracket(bracket, played.results);
        const after = engineConflict(() =>
          resolveBracket(bracket, effectiveResults(t, next, ghosts).results),
        );
        this.assertDownstreamFree(bracket, before, after, code, current, played.walkovers);
      } else {
        // Valide les scores contre le calendrier.
        this.leagueView(t, effectiveResults(t, next, ghosts).results);
      }

      const forfeitBy = 'forfeit' in input ? (input.forfeit === 'a' ? Side.A : Side.B) : null;
      const existing = await tx.matchResult.findUnique({
        where: { tournamentId_code: { tournamentId, code } },
        select: { version: true },
      });
      const version = nextVersion(input.version, existing?.version);
      await tx.matchResult.upsert({
        where: { tournamentId_code: { tournamentId, code } },
        create: { tournamentId, code, scoreA: score.a, scoreB: score.b, forfeitBy, version },
        update: { scoreA: score.a, scoreB: score.b, forfeitBy, version },
      });
      // Élimination : on note le vainqueur, pas le 1-0 interne. Ligue : le score réel.
      await this.events.record(
        tx,
        tournamentId,
        actorId,
        'RESULT_SET',
        isBracket
          ? { code, winner: score.a > score.b ? 'a' : 'b', forfeitBy, version }
          : { code, a: score.a, b: score.b, forfeitBy, version },
      );
      await this.syncStatus(tx, t, next, ghosts);
    });
    return this.get(groupId, tournamentId);
  }

  /** Annule un score saisi par erreur, tant que le match suivant n'a pas de résultat. */
  async deleteResult(groupId: string, actorId: string, tournamentId: string, code: string) {
    await this.prisma.$transaction(async (tx) => {
      assertHolder(await this.tournaments.lockTournament(tx, groupId, tournamentId), actorId);
      const t = await this.drawnTournament(tx, tournamentId);
      if (!this.matchCodes(t).has(code)) throw new NotFoundException(MATCH_NOT_FOUND);
      if (t.format === TournamentFormat.CUSTOM) {
        await this.deletePhaseResult(tx, t, actorId, code);
        return;
      }
      const current = await this.scores(tx, tournamentId);
      if (!(code in current)) throw new NotFoundException('Aucun score à annuler');

      const rest = Object.fromEntries(Object.entries(current).filter(([key]) => key !== code));
      const ghosts = await this.ghosts(tx, tournamentId);
      if (t.format === TournamentFormat.ELIMINATION) {
        const bracket = bracketOf(t);
        // Retirer un score retire le vainqueur du match : le match suivant ne doit pas être joué.
        const { walkovers } = effectiveResults(t, current, ghosts);
        this.assertNextNotPlayed(bracket, code, current, walkovers);
        this.assertThirdUntouched(bracket, code, current);
      }
      await tx.matchResult.delete({ where: { tournamentId_code: { tournamentId, code } } });
      await this.events.record(tx, tournamentId, actorId, 'RESULT_DELETED', { code });
      await this.syncStatus(tx, t, rest, ghosts);
    });
    return this.get(groupId, tournamentId);
  }

  /**
   * Élimination personnalisée : remplace la phase `from` et les suivantes, tant que personne ne sait
   * encore qui y jouera. Le verrou du tournoi empêche qu'un résultat arrive entre le contrôle et
   * l'écriture.
   */
  async changePhases(
    groupId: string,
    actorId: string,
    tournamentId: string,
    from: number,
    composition: Composition,
  ) {
    await this.prisma.$transaction(async (tx) => {
      assertHolder(await this.tournaments.lockTournament(tx, groupId, tournamentId), actorId);
      const t = await this.drawnTournament(tx, tournamentId);
      if (t.format !== TournamentFormat.CUSTOM) {
        throw new ConflictException('Seule une élimination personnalisée a des phases à modifier');
      }
      if (t.status !== TournamentStatus.STARTED) {
        throw new ConflictException('Le tournoi est terminé : plus de modification possible');
      }
      const d = t.structure as PhaseDraw;
      const rows = await phaseRows(tx, tournamentId);
      const structure = changedPhases(
        d,
        from,
        composition,
        rows.map((r) => r.code),
      );
      await tx.tournament.update({
        where: { id: tournamentId },
        data: { structure: structure as unknown as Prisma.InputJsonValue },
      });
      await this.events.record(tx, tournamentId, actorId, 'PHASES_CHANGED', {
        from,
        composition: composition as unknown as Prisma.InputJsonValue,
      });
    });
    return this.get(groupId, tournamentId);
  }

  /**
   * Remplace un joueur du tirage par un joueur de la liste d'attente (ou arrivé en retard), tant
   * que le joueur remplacé n'a joué aucun match. La graine et la liste d'origine ne changent pas :
   * le tirage reste vérifiable, et le remplacement est visible (le joueur remplacé reste listé).
   *
   * Un retardataire peut aussi être ajouté par son pseudo, à la place d'un joueur fictif (D35) : les
   * inscriptions restent fermées, c'est un admin qui le saisit.
   */
  async replacePlayer(
    groupId: string,
    actorId: string,
    tournamentId: string,
    outId: string,
    incoming: { inId: string } | { name: string },
  ) {
    await this.prisma.$transaction(async (tx) => {
      assertHolder(await this.tournaments.lockTournament(tx, groupId, tournamentId), actorId);
      const t = await this.drawnTournament(tx, tournamentId);
      if (t.status !== TournamentStatus.STARTED) {
        throw new ConflictException('Le tournoi est terminé : plus de remplacement possible');
      }
      const players = this.playersIn(t);
      if (!players.has(outId)) throw new NotFoundException('Joueur à remplacer introuvable');

      const current = await this.scores(tx, tournamentId);
      const ghosts = await this.ghosts(tx, tournamentId);
      if (t.format === TournamentFormat.CUSTOM) {
        await this.assertPhaseReplacement(tx, t, outId, 'name' in incoming, ghosts);
      } else if (ghosts.has(outId)) {
        if (!canReplaceGhost(t, outId, current, ghosts)) {
          throw new ConflictException(
            'Ce joueur fictif ne peut plus être remplacé : le tableau a avancé',
          );
        }
      } else {
        if ('name' in incoming) {
          throw new BadRequestException(
            'Seul un joueur fictif peut être remplacé par un nouveau joueur',
          );
        }
        const { results } = effectiveResults(t, current, ghosts);
        for (const [code, who] of this.playersByMatch(t, results)) {
          if (code in current && who.includes(outId)) {
            throw new ConflictException('Ce joueur a déjà joué : impossible de le remplacer');
          }
        }
      }

      const inId =
        'name' in incoming
          ? await this.lateComer(tx, tournamentId, incoming.name, players)
          : incoming.inId;
      if (outId === inId) throw new BadRequestException('Choisissez un autre joueur');
      if (players.has(inId)) throw new ConflictException('Ce joueur est déjà dans le tirage');
      if ('inId' in incoming) {
        const found = await tx.registration.findFirst({
          where: {
            id: inId,
            tournamentId,
            fictitious: false,
            status: { in: [RegistrationStatus.ACCEPTED, RegistrationStatus.WAITLIST] },
          },
          select: { id: true },
        });
        if (!found) throw new NotFoundException('Joueur remplaçant introuvable');
      }

      await tx.tournament.update({
        where: { id: tournamentId },
        data: { structure: replaceId(t.structure, outId, inId) as Prisma.InputJsonValue },
      });
      await tx.registration.update({
        where: { id: outId },
        data: { status: RegistrationStatus.REPLACED },
      });
      await tx.registration.update({
        where: { id: inId },
        data: { status: RegistrationStatus.ACCEPTED, presence: Presence.PRESENT },
      });
      await this.events.record(tx, tournamentId, actorId, 'PLAYER_REPLACED', { outId, inId });
    });
    return this.get(groupId, tournamentId);
  }

  /** Mêmes conditions qu'ailleurs, jugées sur le parcours par phases. */
  private async assertPhaseReplacement(
    tx: Tx,
    t: Drawn,
    outId: string,
    byName: boolean,
    ghosts: ReadonlySet<string>,
  ) {
    const isGhost = ghosts.has(outId);
    if (!isGhost && byName) {
      throw new BadRequestException(
        'Seul un joueur fictif peut être remplacé par un nouveau joueur',
      );
    }
    const stored = toPhaseResults(await phaseRows(tx, t.id));
    const allowed = canReplaceInPhases(
      t.structure as PhaseDraw,
      outId,
      'nouveau',
      stored,
      isGhostIn(ghosts),
    );
    if (!allowed) {
      throw new ConflictException(
        isGhost
          ? 'Ce joueur fictif ne peut plus être remplacé : le tableau a avancé'
          : 'Ce joueur a déjà joué : impossible de le remplacer',
      );
    }
  }

  /**
   * L'inscription du retardataire : celle qu'il avait déjà (restée à valider ou en attente), sinon
   * une nouvelle. La transaction entière est annulée si le remplacement est refusé ensuite.
   */
  private async lateComer(
    tx: Tx,
    tournamentId: string,
    name: string,
    players: ReadonlySet<string>,
  ): Promise<string> {
    const key = platoKey(name);
    const known = await tx.registration.findUnique({
      where: { tournamentId_platoKey: { tournamentId, platoKey: key } },
      select: { id: true },
    });
    if (known) {
      if (players.has(known.id)) throw new ConflictException('Ce joueur est déjà dans le tirage');
      return known.id;
    }
    const created = await tx.registration.create({
      data: {
        tournamentId,
        platoName: name,
        platoKey: key,
        status: RegistrationStatus.ACCEPTED,
        validatedAt: new Date(),
      },
      select: { id: true },
    });
    return created.id;
  }

  // ---------------------------------------------------------------------------------------------

  private async setPhaseResult(
    tx: Tx,
    t: Drawn,
    actorId: string,
    code: string,
    input: ResultInput,
  ) {
    if (!('qualified' in input)) {
      throw new BadRequestException('Désignez les qualifiés de ce match');
    }
    const rows = await phaseRows(tx, t.id);
    const ghosts = await this.ghosts(tx, t.id);
    const result = { qualified: input.qualified, forfeits: input.forfeits ?? [] };
    const next = assertNewResult(
      t.structure as PhaseDraw,
      toPhaseResults(rows),
      code,
      result,
      ghosts,
    );
    const version = nextVersion(input.version, rows.find((r) => r.code === code)?.version);
    const data = { qualifiedIds: result.qualified, forfeitIds: result.forfeits, version };
    await tx.phaseMatchResult.upsert({
      where: { tournamentId_code: { tournamentId: t.id, code } },
      create: { tournamentId: t.id, code, ...data },
      update: data,
    });
    await this.events.record(tx, t.id, actorId, 'RESULT_SET', { code, ...result, version });
    await this.syncPhaseStatus(tx, t, next, ghosts);
  }

  private async deletePhaseResult(tx: Tx, t: Drawn, actorId: string, code: string) {
    const stored = toPhaseResults(await phaseRows(tx, t.id));
    if (!(code in stored)) throw new NotFoundException('Aucun score à annuler');
    const ghosts = await this.ghosts(tx, t.id);
    const rest = Object.fromEntries(Object.entries(stored).filter(([key]) => key !== code));
    assertUntouched(t.structure as PhaseDraw, stored, rest, isGhostIn(ghosts));
    await tx.phaseMatchResult.delete({
      where: { tournamentId_code: { tournamentId: t.id, code } },
    });
    await this.events.record(tx, t.id, actorId, 'RESULT_DELETED', { code });
    await this.syncPhaseStatus(tx, t, rest, ghosts);
  }

  private async syncPhaseStatus(
    tx: Tx,
    t: Drawn,
    stored: PhaseResults,
    ghosts: ReadonlySet<string>,
  ) {
    const champion = phaseChampion(t.structure as PhaseDraw, stored, ghosts);
    await this.setFinished(tx, t.id, champion !== null);
  }

  private async setFinished(tx: Tx, tournamentId: string, finished: boolean) {
    await tx.tournament.update({
      where: { id: tournamentId },
      data: { status: finished ? TournamentStatus.FINISHED : TournamentStatus.STARTED },
    });
  }

  private async drawnTournament(tx: Tx, tournamentId: string): Promise<Drawn> {
    const t = await tx.tournament.findUniqueOrThrow({
      where: { id: tournamentId },
      select: drawnSelect,
    });
    if (!t.structure) throw new ConflictException(NOT_DRAWN);
    return t;
  }

  private async scores(tx: Tx, tournamentId: string): Promise<Record<string, Score>> {
    const rows = await tx.matchResult.findMany({ where: { tournamentId } });
    return Object.fromEntries(rows.map((r) => [r.code, { a: r.scoreA, b: r.scoreB }]));
  }

  /** Les joueurs fictifs du tournoi (vide pour presque tous). */
  private async ghosts(tx: Tx, tournamentId: string): Promise<Set<string>> {
    const rows = await tx.registration.findMany({
      where: { tournamentId, fictitious: true },
      select: { id: true },
    });
    return new Set(rows.map((r) => r.id));
  }

  private matchCodes(t: Drawn): Set<string> {
    if (t.format === TournamentFormat.CUSTOM) {
      return new Set((t.structure as PhaseDraw).phases.flat().map((m) => m.id));
    }
    return new Set(this.playersByMatch(t).keys());
  }

  /**
   * Pour chaque match, les joueurs connus. En élimination, les joueurs d'un tour suivant dépendent
   * des scores déjà saisis : on les résout avec `results`.
   */
  private playersByMatch(t: Drawn, results: Record<string, Score> = {}): Map<string, string[]> {
    const out = new Map<string, string[]>();
    if (t.format === TournamentFormat.LEAGUE) {
      for (const m of (t.structure as League).rounds.flat()) out.set(m.id, [m.a, m.b]);
      return out;
    }
    const resolved = resolveBracket(bracketOf(t), results);
    for (const m of resolved.rounds.flat()) {
      out.set(
        m.id,
        [m.a, m.b].filter((x): x is string => x !== null),
      );
    }
    return out;
  }

  /** Tous les joueurs du tirage actuel. */
  private playersIn(t: Drawn): Set<string> {
    return new Set(
      t.format === TournamentFormat.LEAGUE
        ? (t.structure as League).draw
        : (t.structure as Bracket).draw,
    );
  }

  /**
   * Changer le vainqueur d'un match (ou retirer son score) change l'adversaire du match suivant :
   * c'est refusé si ce match suivant a déjà un résultat.
   */
  private assertDownstreamFree(
    bracket: Bracket,
    before: ReturnType<typeof resolveBracket>,
    after: ReturnType<typeof resolveBracket>,
    code: string,
    results: Record<string, Score>,
    walkovers: string[],
  ) {
    const winner = (r: typeof before) => r.rounds.flat().find((m) => m.id === code)?.winner ?? null;
    if (winner(before) === winner(after)) return;
    this.assertNextNotPlayed(bracket, code, results, walkovers);
    this.assertThirdUntouched(bracket, code, results);
  }

  /**
   * Le perdant d'une demi-finale joue le match pour la 3e place : changer ou retirer son résultat
   * change les joueurs de `THIRD`, ce qui est refusé tant que `THIRD` a un score.
   */
  private assertThirdUntouched(bracket: Bracket, code: string, results: Record<string, Score>) {
    if (!(THIRD_CODE in results)) return;
    const third = bracket.rounds.flat().find((m) => m.id === THIRD_CODE);
    if (!third || ![third.a, third.b].some((s) => s.kind === 'loser-of' && s.matchId === code)) {
      return;
    }
    throw new ConflictException(
      'Le match pour la 3e place a déjà un score : corrigez-le d’abord (le perdant de ce match change)',
    );
  }

  private assertNextNotPlayed(
    bracket: Bracket,
    code: string,
    results: Record<string, Score>,
    walkovers: string[],
  ) {
    if (winnerAlreadyPlayed(bracket, code, results, new Set(walkovers))) {
      throw new ConflictException(
        'Le match suivant a déjà un score : corrigez-le d’abord (le vainqueur de ce match change)',
      );
    }
  }

  private async syncStatus(
    tx: Tx,
    t: Drawn,
    stored: Record<string, Score>,
    ghosts: ReadonlySet<string>,
  ) {
    const { results } = effectiveResults(t, stored, ghosts);
    // Avec la 3e place, le tournoi n'est terminé que quand la finale ET ce match sont joués.
    const finished =
      t.format === TournamentFormat.ELIMINATION
        ? resolveBracket(bracketOf(t), results).complete
        : computeStandings(t.structure as League, results, { allowDraws: t.allowDraws }).complete;
    await this.setFinished(tx, t.id, finished);
  }

  private leagueView(t: Drawn, results: Record<string, Score>) {
    return engineConflict(() =>
      computeStandings(t.structure as League, results, { allowDraws: t.allowDraws }),
    );
  }

  /**
   * Vue publique en lecture seule, trouvée par le lien du tournoi. Elle ne montre ni les inscriptions
   * en attente, ni les versions de score, ni qui tient la main : seulement ce qu'un spectateur voit.
   * Le nombre d'événements du journal (`revision`) est lu AVANT la vue : la vue est au moins aussi
   * récente que lui, ce qui permet au client de savoir s'il a raté un changement.
   */
  async publicView(slug: string) {
    const t = await this.prisma.tournament.findUnique({
      where: { publicSlug: slug },
      select: {
        id: true,
        groupId: true,
        name: true,
        format: true,
        status: true,
        language: true,
        startsAt: true,
        structure: true,
      },
    });
    if (!t) throw new NotFoundException('Tournoi introuvable');
    const revision = await this.prisma.tournamentEvent.count({ where: { tournamentId: t.id } });
    const head = {
      name: t.name,
      format: t.format,
      status: t.status,
      language: t.language,
      startsAt: t.startsAt,
      registrationOpen: isOpen(t.status),
      revision,
    };
    if (!t.structure) {
      const players = await this.prisma.registration.findMany({
        where: { tournamentId: t.id, status: { not: RegistrationStatus.PENDING } },
        select: { id: true, platoName: true, status: true },
        orderBy: { createdAt: 'asc' },
      });
      return { ...head, drawn: false as const, players };
    }
    const view = await this.buildView(this.prisma, t.groupId, t.id);
    // Les versions servent aux admins (anti-écrasement) : un spectateur n'en a pas besoin.
    return { ...head, ...withoutAdminFields(view), drawn: true as const };
  }

  private viewHead(t: Drawn) {
    return {
      format: t.format,
      status: t.status,
      seed: t.drawSeed,
      drawnAt: t.drawnAt,
      /** Liste triée utilisée pour le tirage : avec la graine, elle permet de le refaire. */
      initialPlayers: t.drawPlayers,
      forfeitScore: t.forfeitScore,
      /** Ligue : les scores à égalité sont acceptés (choisi à la création du tournoi). */
      allowDraws: t.allowDraws,
      /** Élimination : un match pour la 3e place suit la finale (D43). */
      thirdPlace: t.thirdPlace,
      /** Barème des récompenses (D44) et récompenses dues, une fois le tournoi terminé. */
      rewards: t.rewards as RewardRule[],
    };
  }

  /**
   * Les récompenses dues : seulement quand le tournoi est terminé, jamais à un joueur fictif, et une
   * place sans joueur ne décale personne. Recalculé à chaque lecture : une correction les change.
   */
  private awards(t: Drawn, ranking: readonly (string | null)[], ghosts: ReadonlySet<string>) {
    if (t.status !== TournamentStatus.FINISHED) return [];
    const real = ranking.map((id) => (id !== null && ghosts.has(id) ? null : id));
    return awardsFor(t.rewards as RewardRule[], real);
  }

  private async phasesView(
    db: Tx,
    t: Drawn,
    players: { id: string; platoName: string; status: RegistrationStatus }[],
    ghosts: ReadonlySet<string>,
    fictitious: string[],
  ) {
    const d = t.structure as PhaseDraw;
    const rows = await phaseRows(db, t.id);
    const stored = toPhaseResults(rows);
    const resolved = resolvePhases(d, stored, isGhostIn(ghosts));
    const running = t.status === TournamentStatus.STARTED;
    const played = rows.map((r) => r.code);
    return {
      ...this.viewHead(t),
      players,
      fictitious,
      replaceable: running ? replaceableGhosts(d, fictitious, stored, ghosts) : [],
      walkovers: resolved.walkovers,
      versions: Object.fromEntries(rows.map((r) => [r.code, r.version])),
      // Les forfaits de ce format sont portés par chaque match.
      forfeits: {},
      phases: resolved.phases,
      champion: resolved.champion,
      /** Première phase encore modifiable (admins seulement). */
      recomposableFrom: running ? recomposableFrom(d, played) : null,
      awards: [],
    };
  }

  private async buildView(db: Tx, groupId: string, tournamentId: string) {
    // `groupId` dans la requête : un tournoi d'un autre groupe est introuvable (R1).
    const t = await db.tournament.findFirst({
      where: { id: tournamentId, groupId },
      select: drawnSelect,
    });
    if (!t) throw new NotFoundException('Tournoi introuvable');
    if (!t.structure) throw new NotFoundException(NOT_DRAWN);

    const rows = await db.matchResult.findMany({ where: { tournamentId } });
    const stored: Record<string, Score> = Object.fromEntries(
      rows.map((r) => [r.code, { a: r.scoreA, b: r.scoreB }]),
    );
    const players = await db.registration.findMany({
      where: { tournamentId, status: { not: RegistrationStatus.PENDING } },
      select: { id: true, platoName: true, status: true },
      orderBy: { createdAt: 'asc' },
    });
    const ghosts = await this.ghosts(db, tournamentId);
    // Les fictifs encore dans le tirage, et ceux dont un retardataire peut prendre la place.
    const inDraw = this.playersIn(t);
    const fictitious = [...ghosts].filter((id) => inDraw.has(id)).sort();
    if (t.format === TournamentFormat.CUSTOM) {
      return this.phasesView(db, t, players, ghosts, fictitious);
    }
    const { results: scores, walkovers } = effectiveResults(t, stored, ghosts);
    const replaceable =
      t.status === TournamentStatus.STARTED
        ? fictitious.filter((id) => canReplaceGhost(t, id, stored, ghosts))
        : [];
    const common = {
      ...this.viewHead(t),
      players,
      fictitious,
      replaceable,
      /** Codes des matchs gagnés d'office contre un fictif. */
      walkovers,
      /** Version de chaque score : à renvoyer en le corrigeant (voir setResult). */
      versions: Object.fromEntries(rows.map((r) => [r.code, r.version])),
      forfeits: Object.fromEntries(
        rows.filter((r) => r.forfeitBy).map((r) => [r.code, r.forfeitBy]),
      ),
    };

    if (t.format === TournamentFormat.LEAGUE) {
      const league = t.structure as unknown as League;
      const standings = computeStandings(league, scores, { allowDraws: t.allowDraws });
      return {
        ...common,
        schedule: { legs: league.legs, rounds: league.rounds, rests: league.rests },
        scores,
        standings,
        awards: this.awards(t, leagueRanking(standings), ghosts),
      };
    }
    const bracket = bracketOf(t);
    const resolved = resolveBracket(bracket, scores);
    return {
      ...common,
      bracket: { size: bracket.size, byes: bracket.byes, rounds: resolved.rounds },
      champion: resolved.champion,
      // Un fictif ne monte jamais sur le podium : sa place reste vide.
      podium: realPodium(resolved.podium, ghosts),
      awards: this.awards(t, bracketRanking(resolved), ghosts),
    };
  }
}
