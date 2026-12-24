import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  assertRewards,
  classicAlternatives,
  EngineError,
  maxRewardPlaces,
  type RewardRule,
  THIRD_PLACE_MIN_PLAYERS,
} from '@iamin/engine';
import {
  type Prisma,
  Presence,
  RegistrationStatus,
  type TournamentFormat,
  type TournamentLanguage,
  TournamentStatus,
} from '@prisma/client';
import { newToken, sha256 } from '../auth/crypto';
import { PrismaService } from '../prisma.service';
import { EventsService } from './events.service';
import { newPublicSlug } from './public-slug';
import { winnerNames } from './winners';

/** Inscriptions en attente de validation, par tournoi : borne le gain d'un robot sur le lien public (R8). */
export const MAX_PENDING = 200;

const TOURNAMENT_NOT_FOUND = 'Tournoi introuvable';
const REGISTRATION_NOT_FOUND = 'Inscription introuvable';

type Tx = Prisma.TransactionClient;

export interface RegistrationView {
  id: string;
  platoName: string;
  status: RegistrationStatus;
  presence: Presence;
  createdAt: Date;
}

const registrationSelect = {
  id: true,
  platoName: true,
  status: true,
  presence: true,
  createdAt: true,
} as const;

/** Un pseudo ne s'inscrit qu'une fois par tournoi, sans tenir compte de la casse. */
export const platoKey = (name: string): string => name.normalize('NFKC').toLowerCase();

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';

/**
 * Tournois et inscriptions.
 *
 * Chaque méthode d'administration reçoit le `groupId` vérifié par `GroupGuard` et l'inclut dans
 * TOUTES ses requêtes : un identifiant de tournoi ou d'inscription d'un autre groupe est introuvable
 * (R1). Les écritures qui touchent aux places verrouillent la ligne du tournoi pour que deux
 * validations simultanées ne dépassent jamais la capacité.
 */
@Injectable()
export class TournamentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventsService) private readonly events: EventsService,
  ) {}

  // ---------------------------------------------------------------------------------------------
  // Administration (groupe vérifié par GroupGuard)
  // ---------------------------------------------------------------------------------------------

  /** Le créateur tient la main sur son tournoi (D5). */
  create(
    groupId: string,
    actorId: string,
    input: {
      name: string;
      format: TournamentFormat;
      capacity: number;
      forfeitScore?: number;
      language?: TournamentLanguage;
      /** Ligue : un match peut finir à égalité. Sans effet (toujours faux) en élimination directe. */
      allowDraws?: boolean;
      /** Élimination classique, à partir de 4 places : un match pour la 3e place (D43). */
      thirdPlace?: boolean;
      /** Barème des récompenses (D44) : vide, aucune récompense. */
      rewards?: RewardRule[];
      /** Date et heure prévues (ISO 8601 avec décalage horaire). */
      startsAt?: string;
    },
  ) {
    assertLeagueSize(input.format, input.capacity);
    assertClassicCapacity(input.format, input.capacity);
    assertThirdPlace({ ...input, thirdPlace: input.thirdPlace === true });
    assertRewardsFit({ ...input, thirdPlace: input.thirdPlace === true }, input.rewards ?? []);
    const allowDraws = input.format === 'LEAGUE' && input.allowDraws === true;
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.tournament.create({
        data: {
          ...input,
          rewards: (input.rewards ?? []) as unknown as Prisma.InputJsonValue,
          allowDraws,
          groupId,
          holderId: actorId,
          publicSlug: newPublicSlug(),
        },
        select: tournamentSelect,
      });
      await this.events.record(tx, created.id, actorId, 'TOURNAMENT_CREATED', {
        format: input.format,
        capacity: input.capacity,
        allowDraws,
        thirdPlace: input.thirdPlace === true,
        rewards: (input.rewards ?? []) as unknown as Prisma.InputJsonValue,
      });
      return created;
    });
  }

  async list(groupId: string) {
    const rows = await this.prisma.tournament.findMany({
      where: { groupId },
      orderBy: { createdAt: 'desc' },
      select: {
        ...tournamentSelect,
        registrations: { where: { fictitious: false }, select: { status: true } },
      },
    });
    const winners = await winnerNames(
      this.prisma,
      rows.map((t) => t.id),
    );
    return rows.map(({ registrations, ...t }) => ({
      ...t,
      winner: winners.get(t.id) ?? null,
      counts: countByStatus(registrations.map((r) => r.status)),
    }));
  }

  async get(groupId: string, tournamentId: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: { id: tournamentId, groupId },
      select: {
        ...tournamentSelect,
        registrations: {
          // Les joueurs fictifs ne sont pas des inscrits : ils ne vivent que dans le tirage.
          where: { fictitious: false },
          select: registrationSelect,
          orderBy: [{ validatedAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
        },
      },
    });
    if (!tournament) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    const winners = await winnerNames(this.prisma, [tournament.id]);
    return { ...tournament, winner: winners.get(tournament.id) ?? null };
  }

  async update(
    groupId: string,
    actorId: string,
    tournamentId: string,
    input: {
      name?: string;
      capacity?: number;
      forfeitScore?: number;
      /** Langue de la page des joueurs et du chat : modifiable à tout moment, même après le tirage. */
      language?: TournamentLanguage;
      /** Ligue seulement, et avant le tirage : les scores à égalité sont-ils acceptés ? */
      allowDraws?: boolean;
      /** Élimination classique à partir de 4 places, et avant le tirage (D43). */
      thirdPlace?: boolean;
      /** Barème des récompenses, modifiable avant le tirage (D44). */
      rewards?: RewardRule[];
      format?: typeof TournamentFormat.ELIMINATION | typeof TournamentFormat.CUSTOM;
      status?: typeof TournamentStatus.REGISTRATION | typeof TournamentStatus.CHECK_IN;
      /** Modifiable à tout moment (un tournoi se reporte) ; `null` efface la date. */
      startsAt?: string | null;
    },
  ) {
    await this.prisma.$transaction(async (tx) => {
      const tournament = await this.lockTournament(tx, groupId, tournamentId);
      assertHolder(tournament, actorId);
      const drawn = !isOpen(tournament.status);
      if (drawn && (input.status !== undefined || input.capacity !== undefined)) {
        throw new ConflictException('Le tirage est fait : les places et la phase sont figées');
      }
      if (input.format !== undefined) {
        if (drawn) throw new ConflictException('Le tirage est fait : le format est figé');
        const { format } = await tx.tournament.findUniqueOrThrow({
          where: { id: tournamentId },
          select: { format: true },
        });
        if (format === 'LEAGUE') {
          throw new BadRequestException('Le format d’une ligue ne change pas');
        }
      }
      if (input.allowDraws !== undefined) {
        if (drawn) throw new ConflictException('Le tirage est fait : les matchs nuls sont figés');
        const { format } = await tx.tournament.findUniqueOrThrow({
          where: { id: tournamentId },
          select: { format: true },
        });
        if (format !== 'LEAGUE' && input.allowDraws) {
          throw new BadRequestException('Les matchs nuls n’existent qu’en ligue');
        }
      }
      if (input.capacity !== undefined) {
        const { format } = await tx.tournament.findUniqueOrThrow({
          where: { id: tournamentId },
          select: { format: true },
        });
        assertLeagueSize(format, input.capacity);
        assertClassicCapacity(input.format ?? format, input.capacity);
        const accepted = await tx.registration.count({
          where: { tournamentId, status: RegistrationStatus.ACCEPTED },
        });
        if (input.capacity < accepted) {
          throw new ConflictException(
            `Impossible : ${accepted} joueurs sont déjà acceptés. Retirez-en avant de réduire les places.`,
          );
        }
      }
      if (input.thirdPlace !== undefined && drawn) {
        throw new ConflictException('Le tirage est fait : le match pour la 3e place est figé');
      }
      if (input.rewards !== undefined && drawn) {
        throw new ConflictException('Le tirage est fait : les récompenses sont figées');
      }
      if (
        input.thirdPlace !== undefined ||
        input.capacity !== undefined ||
        input.format !== undefined ||
        input.rewards !== undefined
      ) {
        // Le résultat doit rester valable : on contrôle l'état d'après, pas seulement la saisie.
        const current = await tx.tournament.findUniqueOrThrow({
          where: { id: tournamentId },
          select: { format: true, capacity: true, thirdPlace: true, rewards: true },
        });
        const next = { ...current, ...stripUndefined(input) };
        assertThirdPlace(next);
        assertRewardsFit(next, next.rewards as unknown as RewardRule[]);
      }
      await tx.tournament.update({
        where: { id: tournamentId },
        data: { ...input, rewards: input.rewards as unknown as Prisma.InputJsonValue | undefined },
      });
      await this.events.record(tx, tournamentId, actorId, 'TOURNAMENT_UPDATED', {
        ...input,
        rewards: input.rewards as unknown as Prisma.InputJsonValue | undefined,
      });
      await this.promoteFromWaitlist(tx, tournamentId, actorId);
    });
    return this.get(groupId, tournamentId);
  }

  /** Un admin inscrit directement un joueur : déjà validé, donc accepté ou en liste d'attente. */
  async addPlayer(groupId: string, actorId: string, tournamentId: string, platoName: string) {
    return this.prisma
      .$transaction(async (tx) => {
        const tournament = await this.lockTournament(tx, groupId, tournamentId);
        assertHolder(tournament, actorId);
        assertOpen(tournament.status);
        const status = await this.statusForValidated(tx, tournament);
        const created = await tx.registration.create({
          data: {
            tournamentId,
            platoName,
            platoKey: platoKey(platoName),
            status,
            validatedAt: new Date(),
          },
          select: registrationSelect,
        });
        await this.events.record(tx, tournamentId, actorId, 'PLAYER_ADDED', {
          registrationId: created.id,
          status,
        });
        return created;
      })
      .catch(rethrowDuplicate);
  }

  /** Valide une inscription en attente : acceptée s'il reste de la place, sinon en liste d'attente. */
  async accept(groupId: string, actorId: string, tournamentId: string, registrationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const tournament = await this.lockTournament(tx, groupId, tournamentId);
      assertHolder(tournament, actorId);
      assertOpen(tournament.status);
      const registration = await tx.registration.findFirst({
        where: { id: registrationId, tournamentId },
        select: { status: true },
      });
      if (!registration) throw new NotFoundException(REGISTRATION_NOT_FOUND);
      if (registration.status !== RegistrationStatus.PENDING) {
        throw new ConflictException('Cette inscription est déjà validée');
      }
      const status = await this.statusForValidated(tx, tournament);
      const updated = await tx.registration.update({
        where: { id: registrationId },
        data: { status, validatedAt: new Date() },
        select: registrationSelect,
      });
      await this.events.record(tx, tournamentId, actorId, 'PLAYER_ACCEPTED', {
        registrationId,
        status,
      });
      return updated;
    });
  }

  /** Pointage : seulement pour un joueur accepté, et seulement quand le pointage est ouvert. */
  async setPresence(
    groupId: string,
    actorId: string,
    tournamentId: string,
    registrationId: string,
    presence: Presence,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const tournament = await this.lockTournament(tx, groupId, tournamentId);
      assertHolder(tournament, actorId);
      if (!checkInOpen(tournament)) {
        throw new ConflictException('Le pointage n’est pas ouvert');
      }
      const registration = await tx.registration.findFirst({
        where: { id: registrationId, tournamentId },
        select: { status: true },
      });
      if (!registration) throw new NotFoundException(REGISTRATION_NOT_FOUND);
      // Un joueur en liste d'attente se pointe aussi : s'il monte avant le tirage, la marque suit.
      if (!canCheckIn(registration.status)) {
        throw new ConflictException('Seuls les joueurs acceptés ou en liste d’attente se pointent');
      }
      const updated = await tx.registration.update({
        where: { id: registrationId },
        data: { presence },
        select: registrationSelect,
      });
      await this.events.record(tx, tournamentId, actorId, 'PRESENCE_SET', {
        registrationId,
        presence,
      });
      return updated;
    });
  }

  /** Retire un joueur (la ligne est supprimée) ; le premier de la liste d'attente prend sa place. */
  async removePlayer(
    groupId: string,
    actorId: string,
    tournamentId: string,
    registrationId: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const tournament = await this.lockTournament(tx, groupId, tournamentId);
      assertHolder(tournament, actorId);
      assertOpen(tournament.status, 'Utilisez le remplacement pour changer un joueur');
      const { count } = await tx.registration.deleteMany({
        where: { id: registrationId, tournamentId },
      });
      if (count === 0) throw new NotFoundException(REGISTRATION_NOT_FOUND);
      await this.events.record(tx, tournamentId, actorId, 'PLAYER_REMOVED', { registrationId });
      await this.promoteFromWaitlist(tx, tournamentId, actorId);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Joueurs (sans compte)
  // ---------------------------------------------------------------------------------------------

  async publicInfo(slug: string) {
    const tournament = await this.prisma.tournament.findUnique({
      where: { publicSlug: slug },
      select: { name: true, format: true, status: true, language: true, startsAt: true },
    });
    if (!tournament) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    return { ...tournament, registrationOpen: isOpen(tournament.status) };
  }

  /** Inscription via le lien public : en attente de validation. Le lien personnel n'est montré qu'ici. */
  async register(slug: string, platoName: string) {
    const token = newToken();
    const registration = await this.prisma
      .$transaction(async (tx) => {
        const found = await tx.tournament.findUnique({
          where: { publicSlug: slug },
          select: { id: true },
        });
        if (!found) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
        const tournament = await this.lockTournamentById(tx, found.id);
        // Ouvertes jusqu'au tirage, pointage compris : c'est le démarrage du tournoi qui les ferme.
        if (!isOpen(tournament.status)) {
          throw new ConflictException('Les inscriptions sont closes');
        }
        const pending = await tx.registration.count({
          where: { tournamentId: tournament.id, status: RegistrationStatus.PENDING },
        });
        if (pending >= MAX_PENDING) {
          throw new ConflictException('Trop d’inscriptions en attente, réessayez plus tard');
        }
        const created = await tx.registration.create({
          data: {
            tournamentId: tournament.id,
            platoName,
            platoKey: platoKey(platoName),
            status: RegistrationStatus.PENDING,
            tokenHash: sha256(token),
          },
          select: registrationSelect,
        });
        await this.events.record(tx, tournament.id, null, 'PLAYER_REGISTERED', {
          registrationId: created.id,
        });
        return created;
      })
      .catch(rethrowDuplicate);
    return { registration, token };
  }

  /** Suivi par le joueur : son propre statut, jamais les autres inscrits. */
  async myRegistration(token: string) {
    const row = await this.prisma.registration.findUnique({
      where: { tokenHash: sha256(token) },
      select: {
        ...registrationSelect,
        validatedAt: true,
        tournamentId: true,
        tournament: { select: { name: true, status: true, startsAt: true } },
      },
    });
    if (!row) throw new NotFoundException(REGISTRATION_NOT_FOUND);
    let waitlistPosition: number | null = null;
    if (row.status === RegistrationStatus.WAITLIST && row.validatedAt) {
      const ahead = await this.prisma.registration.count({
        where: {
          tournamentId: row.tournamentId,
          status: RegistrationStatus.WAITLIST,
          OR: [
            { validatedAt: { lt: row.validatedAt } },
            { validatedAt: row.validatedAt, createdAt: { lt: row.createdAt } },
          ],
        },
      });
      waitlistPosition = ahead + 1;
    }
    return {
      id: row.id,
      platoName: row.platoName,
      status: row.status,
      presence: row.presence,
      waitlistPosition,
      /** Le joueur peut se pointer lui-même : le bouton de sa page dépend de ceci (D41). */
      checkInOpen: checkInOpen(row.tournament),
      tournament: { name: row.tournament.name, status: row.tournament.status },
    };
  }

  /**
   * Le joueur se pointe lui-même depuis son lien, sans compte. Sa marque est la même qu'une marque
   * faite par un admin (D41) ; l'admin peut la corriger ensuite.
   */
  async selfCheckIn(token: string) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.registration.findUnique({
        where: { tokenHash: sha256(token) },
        select: { id: true, tournamentId: true, status: true },
      });
      if (!row) throw new NotFoundException(REGISTRATION_NOT_FOUND);
      const tournament = await this.lockTournamentById(tx, row.tournamentId);
      if (!checkInOpen(tournament)) {
        throw new ConflictException('Le pointage n’est pas ouvert');
      }
      // Un joueur en liste d'attente se pointe aussi (D41) : sa place peut se libérer avant le tirage.
      if (!canCheckIn(row.status)) {
        throw new ConflictException('Seuls les joueurs acceptés ou en liste d’attente se pointent');
      }
      const updated = await tx.registration.update({
        where: { id: row.id },
        data: { presence: Presence.PRESENT },
        select: registrationSelect,
      });
      // Même trace qu'une marque par un admin : l'auteur absent signifie « le joueur lui-même ».
      await this.events.record(tx, row.tournamentId, null, 'PRESENCE_SET', {
        registrationId: row.id,
        presence: Presence.PRESENT,
      });
      return updated;
    });
  }

  /** Le joueur annule : sa ligne est supprimée et sa place profite à la liste d'attente. */
  async withdraw(token: string) {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.registration.findUnique({
        where: { tokenHash: sha256(token) },
        select: { id: true, tournamentId: true },
      });
      if (!row) throw new NotFoundException(REGISTRATION_NOT_FOUND);
      const tournament = await this.lockTournamentById(tx, row.tournamentId);
      assertOpen(tournament.status, 'Le tirage est fait : prévenez un admin pour vous retirer');
      await tx.registration.deleteMany({ where: { id: row.id } });
      await this.events.record(tx, row.tournamentId, null, 'PLAYER_WITHDREW', {
        registrationId: row.id,
      });
      await this.promoteFromWaitlist(tx, row.tournamentId, null);
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Outils internes
  // ---------------------------------------------------------------------------------------------

  /** Verrouille le tournoi DU GROUPE (404 sinon) : sérialise les écritures qui touchent aux places. */
  async lockTournament(tx: Tx, groupId: string, tournamentId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Tournament" WHERE id = ${tournamentId}::uuid AND "groupId" = ${groupId}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new NotFoundException(TOURNAMENT_NOT_FOUND);
    return this.lockedTournament(tx, tournamentId);
  }

  private async lockTournamentById(tx: Tx, tournamentId: string) {
    await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${tournamentId}::uuid FOR UPDATE`;
    return this.lockedTournament(tx, tournamentId);
  }

  private async lockedTournament(tx: Tx, tournamentId: string) {
    return tx.tournament.findUniqueOrThrow({
      where: { id: tournamentId },
      select: {
        id: true,
        capacity: true,
        status: true,
        holderId: true,
        handoverToId: true,
        startsAt: true,
      },
    });
  }

  private async statusForValidated(tx: Tx, tournament: { id: string; capacity: number }) {
    const accepted = await tx.registration.count({
      where: { tournamentId: tournament.id, status: RegistrationStatus.ACCEPTED },
    });
    return accepted < tournament.capacity
      ? RegistrationStatus.ACCEPTED
      : RegistrationStatus.WAITLIST;
  }

  /** Fait passer en ACCEPTED les premiers de la liste d'attente tant qu'il reste de la place. */
  private async promoteFromWaitlist(tx: Tx, tournamentId: string, actorId: string | null) {
    const tournament = await tx.tournament.findUniqueOrThrow({
      where: { id: tournamentId },
      select: { capacity: true },
    });
    const accepted = await tx.registration.count({
      where: { tournamentId, status: RegistrationStatus.ACCEPTED },
    });
    const room = tournament.capacity - accepted;
    if (room <= 0) return;
    const next = await tx.registration.findMany({
      where: { tournamentId, status: RegistrationStatus.WAITLIST },
      orderBy: [{ validatedAt: 'asc' }, { createdAt: 'asc' }],
      take: room,
      select: { id: true },
    });
    if (next.length === 0) return;
    await tx.registration.updateMany({
      where: { id: { in: next.map((r) => r.id) } },
      data: { status: RegistrationStatus.ACCEPTED },
    });
    await this.events.record(tx, tournamentId, actorId, 'PLAYER_PROMOTED', {
      registrationIds: next.map((r) => r.id),
    });
  }
}

const tournamentSelect = {
  id: true,
  name: true,
  format: true,
  capacity: true,
  status: true,
  publicSlug: true,
  forfeitScore: true,
  allowDraws: true,
  thirdPlace: true,
  rewards: true,
  language: true,
  startsAt: true,
  createdAt: true,
  drawnAt: true,
  drawSeed: true,
  holder: { select: { id: true, username: true } },
  handoverTo: { select: { id: true, username: true } },
} as const;

/** Écrire sur un tournoi demande d'en tenir la main (D5) ; les autres admins du groupe lisent. */
export function assertHolder(tournament: { holderId: string | null }, actorId: string): void {
  if (tournament.holderId === actorId) return;
  throw new ForbiddenException(
    tournament.holderId === null
      ? 'Personne ne tient la main : prenez-la pour modifier ce tournoi'
      : 'Un autre admin tient la main sur ce tournoi',
  );
}

/** Une ligue de N joueurs a N×(N-1)/2 matchs : on borne pour garder un calendrier lisible. */
export const MAX_LEAGUE_PLAYERS = 32;

/** Élimination classique : le nombre de places se divise par deux jusqu'à la finale. */
function assertClassicCapacity(format: TournamentFormat, capacity: number): void {
  if (format !== 'ELIMINATION') return;
  const other = classicAlternatives(capacity);
  if (other) {
    throw new BadRequestException(
      `En élimination classique, le nombre de places doit être 2, 4, 8, 16… et non ${capacity}. Choisissez ${other.lower} ou ${other.upper}, ou l’élimination personnalisée.`,
    );
  }
}

/**
 * Le match pour la 3e place oppose les perdants des demi-finales : il faut une élimination classique
 * d'au moins 4 places. La ligue a son classement, l'élimination personnalisée ses phases (D43).
 */
function assertThirdPlace(t: {
  format: TournamentFormat;
  capacity: number;
  thirdPlace?: boolean;
}): void {
  if (t.thirdPlace !== true) return;
  if (t.format !== 'ELIMINATION') {
    throw new BadRequestException('Le match pour la 3e place n’existe qu’en élimination classique');
  }
  if (t.capacity < THIRD_PLACE_MIN_PLAYERS) {
    throw new BadRequestException(
      `Le match pour la 3e place demande au moins ${THIRD_PLACE_MIN_PLAYERS} places (il faut des demi-finales)`,
    );
  }
}

/** Le barème doit tenir dans les places du format (D44) : le moteur dit combien, et vérifie les lignes. */
function assertRewardsFit(
  t: { format: TournamentFormat; capacity: number; thirdPlace?: boolean },
  rules: RewardRule[],
): void {
  if (rules.length === 0) return;
  try {
    assertRewards(
      rules,
      maxRewardPlaces({
        format: t.format as 'ELIMINATION' | 'LEAGUE' | 'CUSTOM',
        capacity: t.capacity,
        thirdPlace: t.thirdPlace === true,
      }),
    );
  } catch (error) {
    if (error instanceof EngineError) throw new BadRequestException(error.message);
    throw error;
  }
}

const stripUndefined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

function assertLeagueSize(format: TournamentFormat, capacity: number): void {
  if (format === 'LEAGUE' && capacity > MAX_LEAGUE_PLAYERS) {
    throw new BadRequestException(`Une ligue accepte ${MAX_LEAGUE_PLAYERS} joueurs au plus`);
  }
}

/** Avant le tirage : inscriptions (publiques aussi) et pointage sont ouverts. Après : tout est figé. */
export const isOpen = (status: TournamentStatus): boolean =>
  status === TournamentStatus.REGISTRATION || status === TournamentStatus.CHECK_IN;

/** Un joueur en liste d'attente se pointe aussi : sa marque sert s'il monte avant le tirage (D41). */
const canCheckIn = (status: RegistrationStatus): boolean =>
  status === RegistrationStatus.ACCEPTED || status === RegistrationStatus.WAITLIST;

/** Le pointage s'ouvre 15 minutes avant l'heure prévue, et reste ouvert jusqu'au tirage (D41). */
export const CHECK_IN_LEAD_MS = 15 * 60_000;

export const checkInOpen = (
  t: { status: TournamentStatus; startsAt: Date | null },
  now: Date = new Date(),
): boolean =>
  t.status === TournamentStatus.CHECK_IN ||
  (t.status === TournamentStatus.REGISTRATION &&
    t.startsAt !== null &&
    now.getTime() >= t.startsAt.getTime() - CHECK_IN_LEAD_MS);

function assertOpen(
  status: TournamentStatus,
  message = 'Le tirage est fait : la liste des joueurs est figée',
): void {
  if (!isOpen(status)) throw new ConflictException(message);
}

function countByStatus(statuses: RegistrationStatus[]) {
  return {
    pending: statuses.filter((s) => s === RegistrationStatus.PENDING).length,
    accepted: statuses.filter((s) => s === RegistrationStatus.ACCEPTED).length,
    waitlist: statuses.filter((s) => s === RegistrationStatus.WAITLIST).length,
  };
}

function rethrowDuplicate(error: unknown): never {
  if (isUniqueViolation(error)) {
    throw new ConflictException('Ce pseudo est déjà inscrit à ce tournoi');
  }
  throw error;
}
