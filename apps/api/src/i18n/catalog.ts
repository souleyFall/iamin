/**
 * Messages que l'API renvoie à l'utilisateur, en français (langue d'origine du code), anglais et
 * espagnol. Chaque ligne : `[français, anglais, espagnol]`. Le français est le texte exact levé dans
 * le code ; `{nom}` marque une valeur variable, reprise telle quelle dans les trois langues.
 *
 * Un test (`i18n.test.ts`) lit le code de l'API et du moteur : un message ajouté sans sa ligne ici
 * fait échouer la CI. Ajouter une langue : une colonne par ligne, puis `LOCALES` dans `translate.ts`.
 */
export type Entry = readonly [fr: string, en: string, es: string];

export const CATALOG: readonly Entry[] = [
  // ---- Session, droits, protections
  ['Connexion requise', 'Sign-in required', 'Se requiere iniciar sesión'],
  ['Origine non autorisée', 'Origin not allowed', 'Origen no autorizado'],
  [
    'Jeton CSRF manquant ou invalide',
    'Missing or invalid CSRF token',
    'Token CSRF ausente o no válido',
  ],
  ['Accès refusé', 'Access denied', 'Acceso denegado'],
  [
    'Active la double authentification pour continuer',
    'Enable two-factor authentication to continue',
    'Activa la verificación en dos pasos para continuar',
  ],
  [
    'Confirme avec ton code à 6 chiffres pour continuer',
    'Confirm with your 6-digit code to continue',
    'Confirma con tu código de 6 dígitos para continuar',
  ],
  [
    'Trop de tentatives. Réessaie dans quelques minutes.',
    'Too many attempts. Try again in a few minutes.',
    'Demasiados intentos. Vuelve a intentarlo en unos minutos.',
  ],
  [
    'Trop de codes incorrects. Réessaie dans quelques minutes.',
    'Too many wrong codes. Try again in a few minutes.',
    'Demasiados códigos incorrectos. Vuelve a intentarlo en unos minutos.',
  ],

  // ---- Connexion et mot de passe
  [
    'Identifiant ou mot de passe incorrect',
    'Wrong username or password',
    'Identificador o contraseña incorrectos',
  ],
  [
    'Connexion expirée, recommence avec ton mot de passe',
    'Sign-in expired, start again with your password',
    'Inicio de sesión caducado, empieza de nuevo con tu contraseña',
  ],
  ['Code incorrect', 'Wrong code', 'Código incorrecto'],
  ['Mot de passe incorrect', 'Wrong password', 'Contraseña incorrecta'],
  [
    'Mot de passe actuel incorrect',
    'Current password is wrong',
    'La contraseña actual es incorrecta',
  ],
  ['Données invalides', 'Invalid data', 'Datos no válidos'],
  ['Date ou heure invalide', 'Invalid date or time', 'Fecha u hora no válida'],
  [
    'Une ligue demande le score du match',
    'A league needs the match score',
    'Una liga necesita el marcador del partido',
  ],
  [
    'En élimination directe, désignez le vainqueur : pas de score',
    'In a knockout, pick the winner: no score',
    'En eliminación directa, designa al ganador: sin marcador',
  ],
  [
    'Le tirage est fait : les matchs nuls sont figés',
    'The draw is done: draws can no longer be changed',
    'El sorteo está hecho: los empates ya no se pueden cambiar',
  ],
  [
    'Les matchs nuls n’existent qu’en ligue',
    'Draws only exist in a league',
    'Los empates solo existen en una liga',
  ],
  // ---- Match pour la 3e place (D43)
  [
    'Le match pour la 3e place n’existe qu’en élimination classique',
    'The third-place match only exists in a standard knockout',
    'El partido por el tercer puesto solo existe en la eliminación clásica',
  ],
  [
    'Le match pour la 3e place demande au moins {n} places (il faut des demi-finales)',
    'The third-place match needs at least {n} places (there must be semi-finals)',
    'El partido por el tercer puesto requiere al menos {n} plazas (debe haber semifinales)',
  ],
  [
    'Le match pour la 3e place demande au moins {n} joueurs au tirage : ajoutez des joueurs fictifs, ou retirez cette option',
    'The third-place match needs at least {n} players in the draw: add fictitious players, or remove this option',
    'El partido por el tercer puesto requiere al menos {n} jugadores en el sorteo: añade jugadores ficticios o quita esta opción',
  ],
  [
    'Le tirage est fait : le match pour la 3e place est figé',
    'The draw is done: the third-place match can no longer be changed',
    'El sorteo está hecho: el partido por el tercer puesto ya no se puede cambiar',
  ],
  [
    'Le match pour la 3e place a déjà un score : corrigez-le d’abord (le perdant de ce match change)',
    'The third-place match already has a score: correct it first (the loser of this match changes)',
    'El partido por el tercer puesto ya tiene marcador: corrígelo primero (cambia el perdedor de este partido)',
  ],
  // ---- Récompenses (D44)
  [
    'Au plus {n} place(s) peuvent être récompensées.',
    'At most {n} place(s) can be rewarded.',
    'Se pueden premiar como máximo {n} puesto(s).',
  ],
  [
    'Les places récompensées doivent se suivre à partir de la 1re.',
    'Rewarded places must follow each other starting from 1st.',
    'Los puestos premiados deben ser consecutivos desde el 1.º.',
  ],
  ['Monnaie inconnue : {n}.', 'Unknown currency: {n}.', 'Moneda desconocida: {n}.'],
  [
    'Montant invalide : de 1 à {n}.',
    'Invalid amount: from 1 to {n}.',
    'Importe no válido: de 1 a {n}.',
  ],
  [
    'Le tirage est fait : les récompenses sont figées',
    'The draw is done: the rewards can no longer be changed',
    'El sorteo está hecho: las recompensas ya no se pueden cambiar',
  ],
  ['Erreur interne du serveur', 'Internal server error', 'Error interno del servidor'],
  ['Requête trop volumineuse', 'Request too large', 'Solicitud demasiado grande'],
  ['Session introuvable', 'Session not found', 'Sesión no encontrada'],
  [
    'Lien de réinitialisation invalide ou expiré',
    'Reset link invalid or expired',
    'Enlace de restablecimiento no válido o caducado',
  ],
  ['Ticket introuvable', 'Ticket not found', 'Ticket no encontrado'],
  ['Ce ticket est déjà clos', 'This ticket is already closed', 'Este ticket ya está cerrado'],

  // ---- Double authentification
  [
    'La double authentification est déjà active',
    'Two-factor authentication is already enabled',
    'La verificación en dos pasos ya está activada',
  ],
  [
    'La double authentification n’est pas active',
    'Two-factor authentication is not enabled',
    'La verificación en dos pasos no está activada',
  ],
  ['Commence par générer un secret', 'Generate a secret first', 'Empieza generando un secreto'],
  [
    'Le propriétaire ne peut pas désactiver la double authentification',
    'The owner cannot disable two-factor authentication',
    'El propietario no puede desactivar la verificación en dos pasos',
  ],

  // ---- Invitations
  ['Invitation introuvable', 'Invitation not found', 'Invitación no encontrada'],
  [
    'Invitation invalide ou expirée',
    'Invitation invalid or expired',
    'Invitación no válida o caducada',
  ],
  [
    'Le pseudo Plato doit être celui de l’invitation',
    'The Plato username must be the one of the invitation',
    'El usuario de Plato debe ser el de la invitación',
  ],
  [
    'Cette invitation est destinée à un autre pseudo Plato',
    'This invitation is meant for another Plato username',
    'Esta invitación es para otro usuario de Plato',
  ],
  [
    'Cet identifiant est déjà pris',
    'This username is already taken',
    'Este identificador ya está en uso',
  ],
  ['Tu peux déjà créer des groupes', 'You can already create groups', 'Ya puedes crear grupos'],
  [
    'Tu fais déjà partie de ce groupe',
    'You are already in this group',
    'Ya formas parte de este grupo',
  ],

  // ---- Groupes
  ['Groupe introuvable', 'Group not found', 'Grupo no encontrado'],
  ['Membre introuvable', 'Member not found', 'Miembro no encontrado'],
  [
    'Tu as atteint la limite de {n} groupes par super admin',
    'You have reached the limit of {n} groups per super admin',
    'Has alcanzado el límite de {n} grupos por superadmin',
  ],
  [
    'Seul le propriétaire de la plateforme invite un super admin',
    'Only the platform owner can invite a super admin',
    'Solo el propietario de la plataforma invita a un superadmin',
  ],
  [
    'Un super admin ne peut pas être retiré du groupe',
    'A super admin cannot be removed from the group',
    'Un superadmin no se puede retirar del grupo',
  ],

  // ---- Retours des utilisateurs
  ['Retour introuvable', 'Feedback not found', 'Comentario no encontrado'],
  [
    'La boîte de retours est pleine pour le moment, réessaie plus tard.',
    'The feedback box is full right now, try again later.',
    'El buzón de comentarios está lleno ahora mismo, vuelve a intentarlo más tarde.',
  ],

  // ---- Tournois
  ['Tournoi introuvable', 'Tournament not found', 'Torneo no encontrado'],
  ['Inscription introuvable', 'Registration not found', 'Inscripción no encontrada'],
  ['Match introuvable', 'Match not found', 'Partido no encontrado'],
  ['Curseur inconnu', 'Unknown cursor', 'Cursor desconocido'],
  ['Aucune modification', 'No change', 'Ninguna modificación'],
  ['Code de match invalide', 'Invalid match code', 'Código de partido no válido'],
  ['Trop de connexions en direct', 'Too many live connections', 'Demasiadas conexiones en directo'],
  [
    'Le tirage est fait : les places et la phase sont figées',
    'The draw is done: places and phase are frozen',
    'El sorteo está hecho: las plazas y la fase están cerradas',
  ],
  [
    'Impossible : {n} joueurs sont déjà acceptés. Retirez-en avant de réduire les places.',
    'Not possible: {n} players are already accepted. Remove some before reducing the places.',
    'Imposible: ya hay {n} jugadores aceptados. Retira alguno antes de reducir las plazas.',
  ],
  [
    'Une ligue accepte {n} joueurs au plus',
    'A league accepts {n} players at most',
    'Una liga acepta {n} jugadores como máximo',
  ],
  [
    'Cette inscription est déjà validée',
    'This registration is already approved',
    'Esta inscripción ya está validada',
  ],
  ['Le pointage n’est pas ouvert', 'Check-in is not open', 'La asistencia no está abierta'],
  [
    'Seuls les joueurs acceptés ou en liste d’attente se pointent',
    'Only approved players and those on the waiting list check in',
    'Solo los jugadores aceptados o en lista de espera registran asistencia',
  ],
  ['Les inscriptions sont closes', 'Registration is closed', 'Las inscripciones están cerradas'],
  [
    'Les joueurs fictifs ne peuvent pas dépasser les places libres : {n} au plus',
    'Bots cannot exceed the free spots: {n} at most',
    'Los jugadores ficticios no pueden superar las plazas libres: {n} como máximo',
  ],
  [
    'Ce match est gagné d’office : il n’y a rien à saisir',
    'This match is won by default: there is nothing to enter',
    'Este partido se gana automáticamente: no hay nada que anotar',
  ],
  [
    'Ce joueur fictif ne peut plus être remplacé : le tableau a avancé',
    'This bot can no longer be replaced: the bracket has moved on',
    'Este jugador ficticio ya no se puede sustituir: el cuadro ha avanzado',
  ],
  [
    'Seul un joueur fictif peut être remplacé par un nouveau joueur',
    'Only a bot can be replaced by a new player',
    'Solo un jugador ficticio puede ser sustituido por un jugador nuevo',
  ],
  [
    'Trop d’inscriptions en attente, réessayez plus tard',
    'Too many registrations waiting, try again later',
    'Demasiadas inscripciones pendientes, vuelve a intentarlo más tarde',
  ],
  [
    'Ce pseudo est déjà inscrit à ce tournoi',
    'This username is already registered in this tournament',
    'Este usuario ya está inscrito en este torneo',
  ],
  [
    'Utilisez le remplacement pour changer un joueur',
    'Use replacement to change a player',
    'Usa la sustitución para cambiar a un jugador',
  ],
  [
    'Le tirage est fait : prévenez un admin pour vous retirer',
    'The draw is done: ask an admin to remove you',
    'El sorteo está hecho: avisa a un admin para que te retire',
  ],

  // ---- Tirage, scores, remplacements
  ['Le tirage n’est pas fait', 'The draw has not been done', 'El sorteo no está hecho'],
  [
    'Il faut au moins 2 joueurs présents pour tirer au sort',
    'At least 2 players must be present to draw',
    'Hacen falta al menos 2 jugadores presentes para sortear',
  ],
  [
    'Ce score a changé depuis : rechargez la page',
    'This score has changed since: reload the page',
    'Este marcador ha cambiado desde entonces: recarga la página',
  ],
  ['Aucun score à annuler', 'No score to delete', 'Ningún marcador que eliminar'],
  [
    'Le match suivant a déjà un score : corrigez-le d’abord (le vainqueur de ce match change)',
    'The next match already has a score: fix it first (the winner of this match changes)',
    'El partido siguiente ya tiene marcador: corrígelo primero (el ganador de este partido cambia)',
  ],
  [
    'Le tournoi est terminé : plus de remplacement possible',
    'The tournament is over: no more replacements',
    'El torneo ha terminado: ya no se puede sustituir',
  ],
  [
    'Joueur à remplacer introuvable',
    'Player to replace not found',
    'Jugador a sustituir no encontrado',
  ],
  [
    'Joueur remplaçant introuvable',
    'Substitute player not found',
    'Jugador sustituto no encontrado',
  ],
  ['Choisissez un autre joueur', 'Choose another player', 'Elige otro jugador'],
  [
    'Ce joueur est déjà dans le tirage',
    'This player is already in the draw',
    'Este jugador ya está en el sorteo',
  ],
  [
    'Ce joueur a déjà joué : impossible de le remplacer',
    'This player has already played: cannot be replaced',
    'Este jugador ya ha jugado: no se puede sustituir',
  ],

  // ---- La main (relais)
  ['Vous tenez déjà la main', 'You already have control', 'Ya tienes el control'],
  [
    'Un autre admin tient la main : demandez-lui le relais',
    'Another admin has control: ask them for the handover',
    'Otro admin tiene el control: pídele el relevo',
  ],
  ['Choisissez un autre admin', 'Choose another admin', 'Elige otro admin'],
  [
    'Admin introuvable dans ce groupe',
    'Admin not found in this group',
    'Admin no encontrado en este grupo',
  ],
  ['Aucune proposition en cours', 'No offer in progress', 'Ninguna propuesta en curso'],
  [
    'Aucune proposition de relais pour vous',
    'No handover offer for you',
    'Ninguna propuesta de relevo para ti',
  ],

  // ---- Champs de formulaire (validation)
  [
    '3 à 32 caractères : lettres, chiffres, point, tiret ou souligné',
    '3 to 32 characters: letters, digits, dot, hyphen or underscore',
    'De 3 a 32 caracteres: letras, cifras, punto, guion o guion bajo',
  ],
  ['12 caractères au minimum', 'At least 12 characters', 'Al menos 12 caracteres'],
  ['128 caractères au maximum', 'At most 128 characters', 'Como máximo 128 caracteres'],
  [
    'Le pseudo Plato est obligatoire',
    'The Plato username is required',
    'El usuario de Plato es obligatorio',
  ],
  ['64 caractères au maximum', 'At most 64 characters', 'Como máximo 64 caracteres'],
  ['Caractères non autorisés', 'Characters not allowed', 'Caracteres no permitidos'],
  ['2 caractères au minimum', 'At least 2 characters', 'Al menos 2 caracteres'],
  ['60 caractères au maximum', 'At most 60 characters', 'Como máximo 60 caracteres'],
  ['80 caractères au maximum', 'At most 80 characters', 'Como máximo 80 caracteres'],
  ['5 caractères au moins', 'At least 5 characters', 'Al menos 5 caracteres'],
  ['2 000 caractères au maximum', 'At most 2,000 characters', 'Como máximo 2000 caracteres'],

  // ---- Moteur (tirage et scores)
  [
    'La taille du tableau doit être une puissance de deux, au moins 2.',
    'The bracket size must be a power of two, at least 2.',
    'El tamaño del cuadro debe ser una potencia de dos, como mínimo 2.',
  ],
  [
    'La graine du tirage est obligatoire.',
    'The draw seed is required.',
    'La semilla del sorteo es obligatoria.',
  ],
  [
    'Il faut au moins 2 joueurs.',
    'At least 2 players are needed.',
    'Hacen falta al menos 2 jugadores.',
  ],
  [
    'Un joueur apparaît plusieurs fois dans la liste.',
    'A player appears several times in the list.',
    'Un jugador aparece varias veces en la lista.',
  ],
  [
    'Score invalide pour {id} : des entiers positifs sont attendus.',
    'Invalid score for {id}: positive integers are expected.',
    'Marcador no válido para {id}: se esperan enteros positivos.',
  ],
  [
    'Score invalide pour {id} : un match ne peut pas finir à égalité.',
    'Invalid score for {id}: a match cannot end in a tie.',
    'Marcador no válido para {id}: un partido no puede terminar en empate.',
  ],
  [
    'Résultat pour un match inconnu : {id}.',
    'Result for an unknown match: {id}.',
    'Resultado de un partido desconocido: {id}.',
  ],
  [
    "{id} est un bye : aucun score n'est possible.",
    '{id} is a bye: no score is possible.',
    '{id} es un pase directo: no es posible ningún marcador.',
  ],
  [
    "{id} n'a pas encore ses deux joueurs : score refusé.",
    '{id} does not have its two players yet: score refused.',
    '{id} aún no tiene sus dos jugadores: marcador rechazado.',
  ],
  [
    'En élimination classique, le nombre de places doit être 2, 4, 8, 16… et non {n}. Choisissez {lower} ou {upper}, ou l’élimination personnalisée.',
    'In a classic knockout, the number of places must be 2, 4, 8, 16… not {n}. Choose {lower} or {upper}, or the custom knockout.',
    'En una eliminación clásica, el número de plazas debe ser 2, 4, 8, 16… y no {n}. Elige {lower} o {upper}, o la eliminación personalizada.',
  ],
  [
    'En élimination classique, il faut 2, 4, 8, 16… joueurs au tirage, et non {n}. Passez à {lower} ou à {upper} joueurs, ou en élimination personnalisée.',
    'A classic knockout needs 2, 4, 8, 16… players at the draw, not {n}. Go to {lower} or {upper} players, or switch to a custom knockout.',
    'Una eliminación clásica necesita 2, 4, 8, 16… jugadores en el sorteo, no {n}. Pasa a {lower} o {upper} jugadores, o a una eliminación personalizada.',
  ],
  // Élimination personnalisée (D36).
  [
    'Seule une élimination personnalisée a des phases à modifier',
    'Only a custom knockout has phases to change',
    'Solo una eliminación personalizada tiene fases que modificar',
  ],
  [
    'Le tournoi est terminé : plus de modification possible',
    'The tournament is over: no more changes',
    'El torneo ha terminado: ya no se puede modificar',
  ],
  [
    'Cette phase ne peut plus être modifiée : des résultats sont déjà saisis',
    'This phase can no longer be changed: results have already been entered',
    'Esta fase ya no se puede modificar: ya hay resultados',
  ],
  [
    'Les qualifiés ne se désignent qu’en élimination personnalisée',
    'Qualifiers are only picked in a custom knockout',
    'Los clasificados solo se eligen en una eliminación personalizada',
  ],
  [
    'Désignez les qualifiés de ce match',
    'Pick who qualifies from this match',
    'Elige quién se clasifica en este partido',
  ],
  [
    'Un match suivant a déjà un résultat : corrigez-le d’abord',
    'A later match already has a result: correct it first',
    'Un partido posterior ya tiene resultado: corrígelo primero',
  ],
  [
    'Composez les phases avant le tirage',
    'Set up the phases before the draw',
    'Configura las fases antes del sorteo',
  ],
  [
    'La composition des phases ne concerne que l’élimination personnalisée',
    'Phases can only be set up for a custom knockout',
    'Las fases solo se configuran en una eliminación personalizada',
  ],
  [
    'Le tirage est fait : le format est figé',
    'The draw is done: the format is frozen',
    'El sorteo ya está hecho: el formato queda fijado',
  ],
  [
    'Le format d’une ligue ne change pas',
    'The format of a league cannot be changed',
    'El formato de una liga no se puede cambiar',
  ],
  ['Composez au moins une phase.', 'Set up at least one phase.', 'Configura al menos una fase.'],
  [
    'Phase {phase} : il ne reste qu’un joueur, la phase précédente était la finale.',
    'Phase {phase}: only one player is left, the previous phase was the final.',
    'Fase {phase}: solo queda un jugador, la fase anterior era la final.',
  ],
  [
    'Phase {phase} : un match réunit 2, 3 ou 4 joueurs, avec moins de qualifiés que de joueurs.',
    'Phase {phase}: a match has 2, 3 or 4 players, with fewer qualifiers than players.',
    'Fase {phase}: un partido reúne 2, 3 o 4 jugadores, con menos clasificados que jugadores.',
  ],
  [
    'Phase {phase} : tous les matchs doivent être identiques.',
    'Phase {phase}: all matches must be the same.',
    'Fase {phase}: todos los partidos deben ser iguales.',
  ],
  [
    'Aucune composition ne tombe juste avec {n} joueurs.',
    'No set-up works with {n} players.',
    'Ninguna composición cuadra con {n} jugadores.',
  ],
  [
    'Phase {phase} : les matchs doivent réunir {expected} joueurs, pas {got}.',
    'Phase {phase}: the matches must seat {expected} players, not {got}.',
    'Fase {phase}: los partidos deben reunir {expected} jugadores, no {got}.',
  ],
  [
    'La dernière phase doit être un seul match avec 1 qualifié.',
    'The last phase must be a single match with 1 qualifier.',
    'La última fase debe ser un solo partido con 1 clasificado.',
  ],
  [
    '{id} : une personne désignée ne joue pas ce match.',
    '{id}: someone you picked is not in this match.',
    '{id}: una de las personas elegidas no juega este partido.',
  ],
  [
    '{id} : nombre de qualifiés attendu : {n}.',
    '{id}: expected number of qualifiers: {n}.',
    '{id}: número de clasificados esperado: {n}.',
  ],
  [
    '{id} : un forfait ne peut pas se qualifier.',
    '{id}: a forfeit cannot qualify.',
    '{id}: quien se retira no puede clasificarse.',
  ],
  [
    '{id} : un joueur fictif ne déclare pas forfait.',
    '{id}: a bot cannot forfeit.',
    '{id}: un jugador ficticio no puede retirarse.',
  ],
  [
    '{id} : trop de forfaits pour ce match.',
    '{id}: too many forfeits for this match.',
    '{id}: demasiadas retiradas para este partido.',
  ],
  [
    '{id} : un joueur fictif ne passe pas devant un joueur réel.',
    '{id}: a bot never goes ahead of a real player.',
    '{id}: un jugador ficticio nunca pasa por delante de un jugador real.',
  ],
  [
    '{id} n’a pas encore ses joueurs : résultat refusé.',
    '{id} does not have its players yet: result refused.',
    '{id} aún no tiene sus jugadores: resultado rechazado.',
  ],
  [
    '{id} est gagné d’office : il n’y a rien à saisir.',
    '{id} is won by default: there is nothing to enter.',
    '{id} se gana automáticamente: no hay nada que introducir.',
  ],
  [
    'Seules les phases à partir de la deuxième se modifient.',
    'Only phases from the second one onwards can be changed.',
    'Solo se pueden modificar las fases a partir de la segunda.',
  ],
  ['Joueur inconnu dans {id}.', 'Unknown player in {id}.', 'Jugador desconocido en {id}.'],
];

/**
 * Textes que d'autres bibliothèques écrivent en anglais : on les ramène à une phrase du catalogue
 * pour qu'ils suivent la langue de la personne.
 */
export const ALIASES: Readonly<Record<string, string>> = {
  'ThrottlerException: Too Many Requests': 'Trop de tentatives. Réessaie dans quelques minutes.',
};
