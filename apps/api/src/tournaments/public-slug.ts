import { randomBytes } from 'node:crypto';
import { z } from 'zod';

/**
 * Le lien public d'un tournoi (`/t/<code>`), à coller dans la description d'un salon Plato, où la
 * place est comptée : 8 caractères, soit 48 bits tirés au hasard (environ 280 000 milliards de
 * possibilités). Ce lien ne donne que le droit de s'inscrire et de voir le tournoi, et les routes
 * qui le reçoivent sont limitées en nombre d'essais : on ne peut pas le deviner en pratique.
 *
 * Les tournois créés avant ce changement gardent leur code de 22 caractères (128 bits), qui reste
 * valable : le schéma accepte les deux longueurs.
 */
export const newPublicSlug = (): string => randomBytes(6).toString('base64url');

export const publicSlugSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
