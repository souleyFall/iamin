import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { GroupRole } from '@prisma/client';
import { z } from 'zod';
import { requireAuth } from '../auth/auth.controller';
import { parseBody, platoUsernameSchema } from '../auth/schemas';
import { GroupAccess, GroupGuard, type GroupRequest } from '../groups/group.guard';
import { MatchesService } from './matches.service';

const idSchema = z.string().uuid();
// `THIRD` : le match pour la 3e place (D43). Le service refuse ce code si le tournoi n'en a pas.
const codeSchema = z.string().regex(/^(?:[RP]\d{1,3}M\d{1,3}|THIRD)$/, 'Code de match invalide');
// Élimination personnalisée : la forme du parcours. Le moteur vérifie que les nombres tombent juste.
const matchSpec = z
  .object({
    size: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    qualifiers: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  })
  .strict();
const compositionSchema = z.array(z.array(matchSpec).min(1).max(128)).min(1).max(255);
const drawSchema = z.object({
  composition: compositionSchema.optional(),
  legs: z.union([z.literal(1), z.literal(2)]).optional(),
  // Joueurs fictifs à ajouter ; le service borne ce nombre aux places libres.
  fictitious: z.number().int().min(0).max(127).optional(),
});
const phasesSchema = z
  .object({ from: z.number().int().min(2).max(255), composition: compositionSchema })
  .strict();
const score = z.number().int().min(0).max(99);
// version (facultative) : celle du score affiché ; un écran périmé reçoit 409 au lieu d'écraser.
const version = z.number().int().min(0);
const resultSchema = z.union([
  z.object({ a: score, b: score, version: version.optional() }).strict(),
  // Élimination directe : on désigne le vainqueur, sans score.
  z.object({ winner: z.enum(['a', 'b']), version: version.optional() }).strict(),
  z.object({ forfeit: z.enum(['a', 'b']), version: version.optional() }).strict(),
  // Élimination personnalisée : les qualifiés et les forfaits d'un match à 2, 3 ou 4.
  z
    .object({
      qualified: z.array(idSchema).min(1).max(3),
      forfeits: z.array(idSchema).max(3).optional(),
      version: version.optional(),
    })
    .strict(),
]);
// Le remplaçant : un inscrit (`inId`), ou le pseudo d'un retardataire, pour la place d'un fictif.
const replaceSchema = z.union([
  z.object({ outId: idSchema, inId: idSchema }).strict(),
  z.object({ outId: idSchema, name: platoUsernameSchema }).strict(),
]);

const actorOf = (req: GroupRequest): string => requireAuth(req).user.id;

function groupIdOf(req: GroupRequest): string {
  if (!req.group) throw new Error('Contexte de groupe absent : @GroupAccess manquant');
  return req.group.groupId;
}

/** Même protection que `TournamentsController` : membre du groupe uniquement, propriétaire exclu. */
@UseGuards(GroupGuard)
@GroupAccess({ roles: [GroupRole.SUPER_ADMIN, GroupRole.ADMIN] })
@Controller('groups/:groupId/tournaments/:tournamentId')
export class MatchesController {
  constructor(@Inject(MatchesService) private readonly matches: MatchesService) {}

  /** Tirage au sort des joueurs présents (une seule fois). `legs` : 2 pour une ligue aller-retour. */
  @Post('draw')
  draw(@Req() req: GroupRequest, @Param('tournamentId') id: string, @Body() body: unknown) {
    const { legs, fictitious, composition } = parseBody(drawSchema, body ?? {});
    return this.matches.draw(
      groupIdOf(req),
      actorOf(req),
      parseBody(idSchema, id),
      legs,
      fictitious,
      composition,
    );
  }

  /** Tableau ou calendrier, scores, classement. */
  @Get('draw')
  get(@Req() req: GroupRequest, @Param('tournamentId') id: string) {
    return this.matches.get(groupIdOf(req), parseBody(idSchema, id));
  }

  @Put('matches/:code/result')
  setResult(
    @Req() req: GroupRequest,
    @Param('tournamentId') id: string,
    @Param('code') code: string,
    @Body() body: unknown,
  ) {
    return this.matches.setResult(
      groupIdOf(req),
      actorOf(req),
      parseBody(idSchema, id),
      parseBody(codeSchema, code),
      parseBody(resultSchema, body),
    );
  }

  @Delete('matches/:code/result')
  deleteResult(
    @Req() req: GroupRequest,
    @Param('tournamentId') id: string,
    @Param('code') code: string,
  ) {
    return this.matches.deleteResult(
      groupIdOf(req),
      actorOf(req),
      parseBody(idSchema, id),
      parseBody(codeSchema, code),
    );
  }

  /** Élimination personnalisée : remplace la phase `from` et les suivantes. */
  @Put('phases')
  changePhases(@Req() req: GroupRequest, @Param('tournamentId') id: string, @Body() body: unknown) {
    const { from, composition } = parseBody(phasesSchema, body);
    return this.matches.changePhases(
      groupIdOf(req),
      actorOf(req),
      parseBody(idSchema, id),
      from,
      composition,
    );
  }

  @HttpCode(200)
  @Post('replacements')
  replace(@Req() req: GroupRequest, @Param('tournamentId') id: string, @Body() body: unknown) {
    const { outId, ...incoming } = parseBody(replaceSchema, body);
    return this.matches.replacePlayer(
      groupIdOf(req),
      actorOf(req),
      parseBody(idSchema, id),
      outId,
      incoming,
    );
  }
}
