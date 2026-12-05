/** Les refus du serveur de la démo : ses propres formules d'abord, puis le catalogue de l'API. */
import { type Locale, translateMessage } from '../../api/src/i18n/translate';

type Entry = readonly [fr: string, en: string, es: string];

const OWN: readonly Entry[] = [
  ['Pas disponible dans la démo.', 'Not available in the demo.', 'No disponible en la demo.'],
  [
    'Prenez la main pour modifier ce tournoi',
    'Take control to edit this tournament',
    'Toma el control para modificar este torneo',
  ],
  ['Pseudo : de 2 à 32 caractères', 'Username: 2 to 32 characters', 'Apodo: de 2 a 32 caracteres'],
  ['Entre 2 et 256 places', 'Between 2 and 256 spots', 'Entre 2 y 256 plazas'],
  ['Nom : de 2 à 80 caractères', 'Name: 2 to 80 characters', 'Nombre: de 2 a 80 caracteres'],
  [
    'Trop de joueurs déjà acceptés pour ce nombre',
    'Too many players already accepted for this number',
    'Ya hay demasiados jugadores aceptados para este número',
  ],
  [
    'Les joueurs fictifs ne peuvent pas dépasser les places libres',
    'Placeholder players cannot exceed the free spots',
    'Los jugadores ficticios no pueden superar las plazas libres',
  ],
  ['Ce match est gagné d’office', 'This match is a walkover', 'Este partido se gana de oficio'],
  ['Le tournoi est terminé', 'The tournament is over', 'El torneo ha terminado'],
  [
    'Ce joueur fictif ne peut plus être remplacé',
    'This placeholder player can no longer be replaced',
    'Este jugador ficticio ya no se puede sustituir',
  ],
  ['Phases non modifiables', 'Phases cannot be changed', 'Las fases no se pueden modificar'],
];

const KNOCKOUT = /^En élimination classique, il faut 2, 4, 8, 16… joueurs, et non (\d+)\.$/;

export function translateDemo(message: string, locale: Locale): string {
  const column = { fr: 0, en: 1, es: 2 }[locale] as 0 | 1 | 2;
  const own = OWN.find((entry) => entry[0] === message);
  if (own) return own[column];
  const size = KNOCKOUT.exec(message)?.[1];
  if (size && locale !== 'fr') {
    return locale === 'en'
      ? `Single elimination needs 2, 4, 8, 16… players, not ${size}.`
      : `La eliminación directa necesita 2, 4, 8, 16… jugadores, no ${size}.`;
  }
  return translateMessage(message, locale);
}
