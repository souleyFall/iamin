import { randomBytes } from 'node:crypto';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { type Prisma, RegistrationStatus, ResetTicketStatus } from '@prisma/client';
import { describeError, logger } from '../logging/app-logger';
import { PrismaService } from '../prisma.service';

/** Les pseudos d'un tournoi sont effacés 12 mois après sa dernière activité (registre, traitement 2). */
export const PLAYERS_KEPT_MONTHS = 12;
/** Une demande de nouveau mot de passe close est supprimée 30 jours après (registre, traitement 3). */
export const CLOSED_TICKET_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Premier passage peu après le démarrage, puis une fois par jour. */
const FIRST_RUN_MS = 60_000;
const RUN_EVERY_MS = 24 * 60 * 60 * 1000;
const BATCH = 100;

/** `months` mois de calendrier avant `now`. */
export function monthsBefore(now: Date, months: number): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}

/**
 * Un tournoi est « ancien » quand rien ne s'y est passé depuis le seuil : créé avant, prévu avant (ou
 * sans date), et aucune ligne du journal depuis. Cela couvre les tournois terminés comme les tournois
 * abandonnés en cours de route ; un tournoi reporté dans le futur ou encore actif ne l'est pas.
 */
function inactiveSince(cutoff: Date): Prisma.TournamentWhereInput {
  return {
    createdAt: { lt: cutoff },
    OR: [{ startsAt: null }, { startsAt: { lt: cutoff } }],
    // L'action d'un inconnu (inscription ou retrait par le lien public, et la montée de la liste
    // d'attente qui en découle) ne compte pas : sinon n'importe qui repousserait l'effacement.
    events: {
      none: {
        createdAt: { gte: cutoff },
        NOT: {
          actorId: null,
          type: { in: ['PLAYER_REGISTERED', 'PLAYER_WITHDREW', 'PLAYER_PROMOTED'] },
        },
      },
    },
  };
}

export interface RetentionReport {
  /** Pseudos remplacés par un code anonyme. */
  anonymized: number;
  /** Inscriptions jamais retenues (en attente, liste d'attente), supprimées. */
  removed: number;
  /** Demandes de nouveau mot de passe closes, supprimées. */
  tickets: number;
}

/**
 * Les suppressions automatiques annoncées par le registre RGPD et la page de confidentialité (D32).
 * Elles sont définitives (les sauvegardes les gardent encore 30 jours au plus).
 *
 * - **Joueurs** : pour un tournoi ancien, le pseudo de chaque participant du tirage (retenu ou
 *   remplacé) est remplacé par un code (`anon-1a2b3c4d`) et son lien personnel est détruit : le
 *   tableau, les résultats et le classement restent lisibles, sans désigner personne. Les inscriptions
 *   jamais retenues (en attente, liste d'attente) sont supprimées. Le journal ne contient aucun
 *   pseudo (D17) : rien à y changer.
 * - **Tickets** de réinitialisation clos (utilisés ou classés) depuis plus de 30 jours : supprimés.
 */
@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private first: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.first = setTimeout(() => void this.runSafely(), FIRST_RUN_MS);
    this.first.unref();
    this.timer = setInterval(() => void this.runSafely(), RUN_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.first) clearTimeout(this.first);
    if (this.timer) clearInterval(this.timer);
  }

  /** Le passage automatique : un échec est journalisé, et sera retenté au passage suivant. */
  private async runSafely(): Promise<void> {
    try {
      await this.run();
    } catch (error) {
      logger.write('error', 'Retention', 'Suppressions automatiques en échec', {
        event: 'retention.failed',
        ...describeError(error),
      });
    }
  }

  async run(now = new Date()): Promise<RetentionReport> {
    const players = await this.erasePlayers(now);
    const tickets = await this.purgeTickets(now);
    const report = { ...players, tickets };
    if (report.anonymized + report.removed + report.tickets > 0) {
      logger.event('retention.purge', { ...report }, 'info', 'Retention');
    }
    return report;
  }

  async purgeTickets(now = new Date()): Promise<number> {
    const { count } = await this.prisma.resetTicket.deleteMany({
      where: {
        status: { in: [ResetTicketStatus.USED, ResetTicketStatus.CLOSED] },
        closedAt: { lt: new Date(now.getTime() - CLOSED_TICKET_TTL_MS) },
      },
    });
    return count;
  }

  async erasePlayers(now = new Date()): Promise<{ anonymized: number; removed: number }> {
    const cutoff = monthsBefore(now, PLAYERS_KEPT_MONTHS);
    const total = { anonymized: 0, removed: 0 };
    // Par lots, en avançant par identifiant : chaque tournoi n'est examiné qu'une fois par passage.
    let after: string | undefined;
    for (;;) {
      const found = await this.prisma.tournament.findMany({
        where: {
          ...inactiveSince(cutoff),
          registrations: { some: { anonymizedAt: null, fictitious: false } },
          ...(after === undefined ? {} : { id: { gt: after } }),
        },
        orderBy: { id: 'asc' },
        take: BATCH,
        select: { id: true },
      });
      for (const { id } of found) {
        const done = await this.eraseTournament(id, cutoff, now);
        total.anonymized += done.anonymized;
        total.removed += done.removed;
      }
      if (found.length < BATCH) return total;
      after = found[found.length - 1]?.id;
    }
  }

  /** Un tournoi à la fois, sous verrou : une activité arrivée entre-temps annule l'effacement. */
  private eraseTournament(id: string, cutoff: Date, now: Date) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tournament" WHERE id = ${id}::uuid FOR UPDATE`;
      const still = await tx.tournament.findFirst({
        where: { id, ...inactiveSince(cutoff) },
        select: { id: true },
      });
      if (!still) return { anonymized: 0, removed: 0 };

      const { count: removed } = await tx.registration.deleteMany({
        where: {
          tournamentId: id,
          status: { in: [RegistrationStatus.PENDING, RegistrationStatus.WAITLIST] },
        },
      });
      const kept = await tx.registration.findMany({
        // Un joueur fictif ne désigne personne : son nom n'a pas à être effacé.
        where: { tournamentId: id, anonymizedAt: null, fictitious: false },
        select: { id: true },
      });
      for (const registration of kept) {
        const code = `anon-${randomBytes(4).toString('hex')}`;
        await tx.registration.update({
          where: { id: registration.id },
          data: { platoName: code, platoKey: code, tokenHash: null, anonymizedAt: now },
        });
      }
      return { anonymized: kept.length, removed };
    });
  }
}
