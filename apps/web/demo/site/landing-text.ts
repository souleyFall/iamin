/** Les textes de la page de présentation. Le français est aussi écrit dans `index.html`. */
import { detectLocale, isLocale, type Locale } from '../../src/lib/i18n';

const fr = {
  title: 'i-am-in : vos tournois Plato, gratuitement',
  headline: 'Vos tournois Plato, sans prise de tête',
  free: '100 % gratuit',
  freeNote: '0 €, sans abonnement ni option payante',
  lead: 'Pour les proprios de groupe : inscriptions, tirage au sort et résultats au même endroit. Fait par quelqu’un qui aime Plato.',
  createAccount: 'Créer un compte',
  signIn: 'Se connecter',
  privacy: 'Confidentialité',
  tryDemo: 'Essayer la démo',
  noAccount: 'Sans compte. Rien n’est enregistré.',
  videoTitle: 'En 30 secondes',
  stepsTitle: 'Comment ça se passe',
  step1: 'Partagez un lien',
  step1Text: 'Les joueurs s’inscrivent avec leur pseudo. La liste d’attente se gère seule.',
  step2: 'Pointez, puis tirez au sort',
  step2Text: 'Élimination directe, matchs à 2, 3 ou 4, ou ligue. Le tirage est vérifiable.',
  step3: 'Notez les résultats',
  step3Text: 'Le tableau avance jusqu’au vainqueur, et le texte pour le chat est prêt à coller.',
  contactTitle: 'Vous voulez l’utiliser dans votre groupe ?',
  contactText: 'Écrivez-moi, c’est gratuit.',
  addMe: 'M’ajouter sur Plato',
  discord: 'Sur Discord :',
  copy: 'Copier',
  copied: 'Copié',
  copyRefused: 'Copie refusée : sélectionnez le pseudo',
  footer: 'Projet indépendant, non affilié à Plato.',
};

export type TextKey = keyof typeof fr;

export const TEXTS: Record<Locale, Record<TextKey, string>> = {
  fr,
  en: {
    title: 'i-am-in: your Plato tournaments, for free',
    headline: 'Your Plato tournaments, without the hassle',
    free: '100% free',
    freeNote: '€0, no subscription, no paid extras',
    lead: 'For group owners: sign-ups, draw and results in one place. Made by someone who loves Plato.',
    createAccount: 'Create an account',
    signIn: 'Sign in',
    privacy: 'Privacy',
    tryDemo: 'Try the demo',
    noAccount: 'No account. Nothing is saved.',
    videoTitle: 'In 30 seconds',
    stepsTitle: 'How it works',
    step1: 'Share a link',
    step1Text: 'Players sign up with their username. The waiting list runs itself.',
    step2: 'Check in, then draw',
    step2Text:
      'Single elimination with matches of 2, 3 or 4, or a league. The draw can be verified.',
    step3: 'Enter the results',
    step3Text: 'The bracket moves on to the winner, and the text for the chat is ready to paste.',
    contactTitle: 'Want to use it in your group?',
    contactText: 'Message me, it’s free.',
    addMe: 'Add me on Plato',
    discord: 'On Discord:',
    copy: 'Copy',
    copied: 'Copied',
    copyRefused: 'Copy blocked: select the username',
    footer: 'Independent project, not affiliated with Plato.',
  },
  es: {
    title: 'i-am-in: tus torneos de Plato, gratis',
    headline: 'Tus torneos de Plato, sin complicaciones',
    free: '100 % gratis',
    freeNote: '0 €, sin suscripción ni extras de pago',
    lead: 'Para dueños de grupo: inscripciones, sorteo y resultados en un solo lugar. Hecho por alguien a quien le encanta Plato.',
    createAccount: 'Crear una cuenta',
    signIn: 'Iniciar sesión',
    privacy: 'Privacidad',
    tryDemo: 'Probar la demo',
    noAccount: 'Sin cuenta. No se guarda nada.',
    videoTitle: 'En 30 segundos',
    stepsTitle: 'Cómo funciona',
    step1: 'Comparte un enlace',
    step1Text: 'Los jugadores se inscriben con su apodo. La lista de espera se gestiona sola.',
    step2: 'Pasa lista y sortea',
    step2Text:
      'Eliminación directa con partidos de 2, 3 o 4, o liga. El sorteo se puede verificar.',
    step3: 'Anota los resultados',
    step3Text: 'El cuadro avanza hasta el ganador, y el texto para el chat está listo para pegar.',
    contactTitle: '¿Quieres usarlo en tu grupo?',
    contactText: 'Escríbeme, es gratis.',
    addMe: 'Agregarme en Plato',
    discord: 'En Discord:',
    copy: 'Copiar',
    copied: 'Copiado',
    copyRefused: 'Copia bloqueada: selecciona el apodo',
    footer: 'Proyecto independiente, sin afiliación con Plato.',
  },
};

/** La langue du lien (`?lang=es`), sinon le choix gardé, sinon le navigateur, sinon le français. */
export function pickLanguage(
  search: string,
  saved: string | null,
  languages: readonly string[],
): Locale {
  const asked = new URLSearchParams(search).get('lang');
  if (isLocale(asked)) return asked;
  return isLocale(saved) ? saved : (detectLocale(languages) ?? 'fr');
}

export function applyLanguage(lang: Locale): void {
  document.documentElement.lang = lang;
  document.title = TEXTS[lang].title;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
    el.textContent = TEXTS[lang][el.dataset.t as TextKey];
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
  const video = document.querySelector('video');
  if (video) {
    video.poster = `/presentation-${lang}.jpg`;
    video.querySelector('source')?.setAttribute('src', `/presentation-${lang}.mp4`);
    video.load();
  }
}
