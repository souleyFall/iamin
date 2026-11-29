import { defineMessages } from './types';

/** Liste des tournois, création, inscrits, pointage, tirage, matchs, relais. */
export const tournaments = defineMessages({
  // Liste
  'list.relay.finished': ['Terminé', 'Finished', 'Terminado'],
  'list.relay.you': ['Tu as la main', 'You have control', 'Tienes el control'],
  'list.relay.other': ['Main : {name}', 'Control: {name}', 'Control: {name}'],
  'list.relay.nobody': ['Personne n’a la main', 'Nobody has control', 'Nadie tiene el control'],
  'list.title': ['Mes tournois', 'My tournaments', 'Mis torneos'],
  'list.empty': [
    'Aucun tournoi pour l’instant. Crée le premier ci-dessous.',
    'No tournament yet. Create the first one below.',
    'Todavía no hay torneos. Crea el primero abajo.',
  ],
  'list.new': ['Nouveau tournoi', 'New tournament', 'Nuevo torneo'],
  'list.createGroup': ['Créer un groupe', 'Create a group', 'Crear un grupo'],
  'list.creatorHint': [
    'Tu es super admin : crée ton premier groupe pour commencer.',
    'You are a super admin: create your first group to get started.',
    'Eres superadmin: crea tu primer grupo para empezar.',
  ],
  'list.memberHint': [
    'Tu n’es membre d’aucun groupe. Demande une invitation à un super admin de ton groupe.',
    'You are not a member of any group. Ask a super admin of your group for an invitation.',
    'No eres miembro de ningún grupo. Pide una invitación a un superadmin de tu grupo.',
  ],

  // Création
  'new.title': ['Nouveau tournoi', 'New tournament', 'Nuevo torneo'],
  'new.name': ['Nom du tournoi', 'Tournament name', 'Nombre del torneo'],
  'new.namePlaceholder': ['Ex. Échecs #13', 'E.g. Chess #13', 'Ej. Ajedrez n.º 13'],
  'new.format': ['Format', 'Format', 'Formato'],
  'new.leagueHint': [
    'Chacun joue contre chacun : 32 joueurs au plus.',
    'Everyone plays everyone: 32 players at most.',
    'Todos juegan contra todos: 32 jugadores como máximo.',
  ],
  'new.eliminationHint': [
    'Le perdant est éliminé. Les byes vont à des joueurs tirés au sort.',
    'The loser is out. Byes go to randomly drawn players.',
    'El perdedor queda eliminado. Los pases directos van a jugadores sorteados.',
  ],
  'new.capacity': ['Nombre de places', 'Number of places', 'Número de plazas'],
  'new.capacityHint': [
    'Au-delà, les inscrits validés vont en liste d’attente.',
    'Beyond that, approved players go on the waiting list.',
    'Más allá, los inscritos validados pasan a la lista de espera.',
  ],
  'new.draws.label': ['Matchs nuls', 'Draws', 'Empates'],
  'new.draws.no': ['Impossibles', 'Not allowed', 'No permitidos'],
  'new.draws.yes': ['Autorisés', 'Allowed', 'Permitidos'],
  'new.draws.hintNo': [
    'Chaque match a un gagnant : un score à égalité sera refusé.',
    'Every match has a winner: a tied score will be refused.',
    'Cada partido tiene un ganador: se rechazará un marcador empatado.',
  ],
  'new.draws.hintYes': [
    'Le jeu permet l’égalité : un nul rapporte 1 point à chacun.',
    'The game allows ties: a draw gives each player 1 point.',
    'El juego permite el empate: un empate da 1 punto a cada jugador.',
  ],
  'new.draws.knockout': [
    'Élimination directe : tu désignes simplement le vainqueur de chaque match, sans score et sans match nul.',
    'Knockout: you simply pick the winner of each match, with no score and no draws.',
    'Eliminación directa: solo designas al ganador de cada partido, sin marcador ni empates.',
  ],
  'when.label': ['Date et heure du tournoi', 'Tournament date and time', 'Fecha y hora del torneo'],
  'when.hint': [
    'À l’heure de ton appareil ({zone}). Chaque joueur la voit à la sienne.',
    'In your device’s time ({zone}). Each player sees it in their own.',
    'En la hora de tu dispositivo ({zone}). Cada jugador la ve en la suya.',
  ],
  'when.none': ['Date non précisée', 'Date not set', 'Fecha sin indicar'],
  'when.save': ['Enregistrer la date', 'Save the date', 'Guardar la fecha'],
  'new.submit': ['Créer le tournoi', 'Create the tournament', 'Crear el torneo'],
  'new.holderHint': [
    'Tu en auras la main : tu pourras la passer à un autre admin du groupe.',
    'You will have control of it: you can hand it over to another admin of the group.',
    'Tendrás el control: podrás pasarlo a otro admin del grupo.',
  ],

  // Inscrits
  'reg.shareTitle': ['Lien pour les joueurs', 'Link for players', 'Enlace para los jugadores'],
  'reg.copyLink': ['Copier le lien', 'Copy the link', 'Copiar el enlace'],
  'reg.linkCopied': ['Lien copié.', 'Link copied.', 'Enlace copiado.'],
  'reg.copyRefused': [
    'Copie refusée par le navigateur : sélectionne le lien ci-dessus.',
    'The browser refused the copy: select the link above.',
    'El navegador rechazó la copia: selecciona el enlace de arriba.',
  ],
  'reg.frozen': [
    'Le tirage est fait : la liste des joueurs est figée.',
    'The draw is done: the player list is frozen.',
    'El sorteo está hecho: la lista de jugadores está cerrada.',
  ],
  'reg.pendingTitle': ['À valider · {n}', 'To approve · {n}', 'Por validar · {n}'],
  'reg.pendingNone': [
    'Aucune inscription en attente.',
    'No registration waiting.',
    'Ninguna inscripción pendiente.',
  ],
  'reg.approve': ['Valider', 'Approve', 'Validar'],
  'reg.approveAria': ['Valider {name}', 'Approve {name}', 'Validar a {name}'],
  'reg.refuse': ['Refuser', 'Decline', 'Rechazar'],
  'reg.comparePlato': [
    'Compare le pseudo avec Plato avant de valider : c’est ta seule vérification.',
    'Compare the username with Plato before approving: it is your only check.',
    'Compara el usuario con Plato antes de validar: es tu única comprobación.',
  ],
  'reg.acceptedTitle': [
    'Inscrits · {n} / {cap}',
    'Registered · {n} / {cap}',
    'Inscritos · {n} / {cap}',
  ],
  'reg.remove': ['Retirer', 'Remove', 'Retirar'],
  'reg.waitlistTitle': ['Liste d’attente · {n}', 'Waiting list · {n}', 'Lista de espera · {n}'],
  'reg.waitlistHint': [
    'Le premier passe inscrit dès qu’une place se libère.',
    'The first one is registered as soon as a place frees up.',
    'El primero pasa a inscrito en cuanto se libera una plaza.',
  ],
  'reg.addTitle': ['Ajouter un joueur', 'Add a player', 'Añadir un jugador'],
  'reg.addPlaceholder': ['Pseudo Plato', 'Plato username', 'Usuario de Plato'],
  'reg.add': ['Ajouter', 'Add', 'Añadir'],

  // Pointage
  'check.counters': ['Compteurs du pointage', 'Check-in counters', 'Contadores de asistencia'],
  'check.present_one': ['présent', 'present', 'presente'],
  'check.present_other': ['présents', 'present', 'presentes'],
  'check.absent_one': ['absent', 'absent', 'ausente'],
  'check.absent_other': ['absents', 'absent', 'ausentes'],
  'check.toCheck': ['à pointer', 'to check in', 'por registrar'],
  'check.openHint': [
    'Ouvre le pointage quand les joueurs arrivent. Les inscriptions restent ouvertes jusqu’au tirage.',
    'Open check-in when players arrive. Registration stays open until the draw.',
    'Abre la asistencia cuando lleguen los jugadores. Las inscripciones siguen abiertas hasta el sorteo.',
  ],
  'check.open': ['Ouvrir le pointage', 'Open check-in', 'Abrir la asistencia'],
  'check.none': [
    'Aucun inscrit à pointer pour l’instant.',
    'No registered player to check in yet.',
    'Todavía no hay inscritos que registrar.',
  ],
  'check.presenceOf': ['Présence de {name}', 'Attendance of {name}', 'Asistencia de {name}'],
  'check.present': ['Présent', 'Present', 'Presente'],
  'check.absentAria': ['Absent', 'Absent', 'Ausente'],
  'check.drawHint': [
    'Le tirage se fait uniquement avec les joueurs présents.',
    'The draw only uses the players who are present.',
    'El sorteo se hace solo con los jugadores presentes.',
  ],
  'check.validate_one': [
    'Valider le {count} présent',
    'Confirm the {count} present player',
    'Validar el {count} presente',
  ],
  'check.validate_other': [
    'Valider les {count} présents',
    'Confirm the {count} present players',
    'Validar los {count} presentes',
  ],

  // Tirage
  'draw.doneTitle': ['Tirage effectué', 'Draw done', 'Sorteo realizado'],
  'draw.verifiable': [
    'Le tirage est vérifiable : avec la même liste et la même graine, n’importe qui retrouve ce résultat.',
    'The draw is verifiable: with the same list and the same seed, anyone gets this result.',
    'El sorteo es verificable: con la misma lista y la misma semilla, cualquiera obtiene este resultado.',
  ],
  'draw.seed': ['Graine', 'Seed', 'Semilla'],
  'draw.bracketLine': [
    '{players} joueurs, tableau de {size} : ',
    '{players} players, bracket of {size}: ',
    '{players} jugadores, cuadro de {size}: ',
  ],
  'draw.byes_one': ['{count} bye', '{count} bye', '{count} pase directo'],
  'draw.byes_other': ['{count} byes', '{count} byes', '{count} pases directos'],
  'draw.byesTail': [
    ' (des joueurs tirés au sort passent le premier tour).',
    ' (randomly drawn players skip the first round).',
    ' (jugadores sorteados pasan la primera ronda).',
  ],
  'draw.order': ['Ordre du tirage', 'Draw order', 'Orden del sorteo'],
  'draw.title': ['Tirage au sort', 'Draw', 'Sorteo'],
  'draw.presentCount_one': [
    '{count} joueur présent.',
    '{count} player present.',
    '{count} jugador presente.',
  ],
  'draw.presentCount_other': [
    '{count} joueurs présents.',
    '{count} players present.',
    '{count} jugadores presentes.',
  ],
  'draw.bracketSize': ['Tableau de {size}', 'Bracket of {size}', 'Cuadro de {size}'],
  'draw.withByes_one': [
    ' : {count} bye. Les byes vont à des joueurs tirés au sort, jamais deux dans le même match.',
    ': {count} bye. Byes go to randomly drawn players, never two in the same match.',
    ': {count} pase directo. Los pases van a jugadores sorteados, nunca dos en el mismo partido.',
  ],
  'draw.withByes_other': [
    ' : {count} byes. Les byes vont à des joueurs tirés au sort, jamais deux dans le même match.',
    ': {count} byes. Byes go to randomly drawn players, never two in the same match.',
    ': {count} pases directos. Los pases van a jugadores sorteados, nunca dos en el mismo partido.',
  ],
  'draw.noBye': [', aucun bye.', ', no byes.', ', sin pases directos.'],
  'draw.matches': ['Matchs', 'Matches', 'Partidos'],
  'draw.singleLeg': ['Aller simple', 'Single round', 'Solo ida'],
  'draw.doubleLeg': ['Aller-retour', 'Home and away', 'Ida y vuelta'],
  'draw.openCheckInFirst': [
    'Ouvre le pointage avant le tirage (onglet Pointage).',
    'Open check-in before the draw (Check-in tab).',
    'Abre la asistencia antes del sorteo (pestaña Asistencia).',
  ],
  'draw.needTwo': [
    'Il faut au moins 2 joueurs présents.',
    'At least 2 players must be present.',
    'Hacen falta al menos 2 jugadores presentes.',
  ],
  'draw.pending_one': [
    'Inscription encore à valider : {count}. Le tirage ferme les inscriptions et la laisse de côté.',
    'Registration still to approve: {count}. The draw closes registration and leaves it out.',
    'Inscripción aún por validar: {count}. El sorteo cierra las inscripciones y la deja fuera.',
  ],
  'draw.pending_other': [
    'Inscriptions encore à valider : {count}. Le tirage ferme les inscriptions et les laisse de côté.',
    'Registrations still to approve: {count}. The draw closes registration and leaves them out.',
    'Inscripciones aún por validar: {count}. El sorteo cierra las inscripciones y las deja fuera.',
  ],
  'draw.bots': ['Joueurs fictifs', 'Bots', 'Jugadores ficticios'],
  'draw.botsLess': ['Retirer un joueur fictif', 'Remove a bot', 'Quitar un jugador ficticio'],
  'draw.botsMore': ['Ajouter un joueur fictif', 'Add a bot', 'Añadir un jugador ficticio'],
  'draw.freeSpots_one': [
    'sur {count} place libre',
    'of {count} free spot',
    'de {count} plaza libre',
  ],
  'draw.freeSpots_other': [
    'sur {count} places libres',
    'of {count} free spots',
    'de {count} plazas libres',
  ],
  'draw.botsHint': [
    'Pour compléter quand il manque du monde. Un joueur qui tombe sur un fictif gagne d’office. Un retardataire pourra prendre sa place.',
    'To fill up when players are missing. Anyone who meets a bot wins by default. A late player can take its place.',
    'Para completar cuando faltan jugadores. Quien se enfrente a un ficticio gana automáticamente. Un jugador que llegue tarde podrá ocupar su lugar.',
  ],
  'draw.botsWaitlist': [
    'En liste d’attente : {n}. Pour les faire jouer à la place de fictifs, retire d’abord des absents.',
    'On the waiting list: {n}. To let them play instead of bots, remove absent players first.',
    'En lista de espera: {n}. Para que jueguen en lugar de ficticios, quita antes a los ausentes.',
  ],
  'draw.fairHint': [
    'Le serveur choisit la graine et la publie avec la liste des joueurs : personne ne peut « essayer » un tirage jusqu’à obtenir celui qu’il veut. Le tirage ne se refait pas.',
    'The server picks the seed and publishes it with the player list: nobody can “try” a draw until they get the one they want. The draw cannot be redone.',
    'El servidor elige la semilla y la publica con la lista de jugadores: nadie puede «probar» un sorteo hasta obtener el que quiere. El sorteo no se repite.',
  ],
  'draw.do': ['Faire le tirage', 'Do the draw', 'Hacer el sorteo'],
  'draw.doneHint': [
    'Le tirage est fait : les joueurs peuvent suivre les matchs.',
    'The draw is done: players can follow the matches.',
    'El sorteo está hecho: los jugadores pueden seguir los partidos.',
  ],
  'draw.seeMatches': ['Voir les matchs', 'See the matches', 'Ver los partidos'],
  'draw.details': ['Détails du tirage', 'Draw details', 'Detalles del sorteo'],
  'next.in': ['{label} dans {n} s', '{label} in {n} s', '{label} en {n} s'],
  'next.now': ['Y aller', 'Go now', 'Ir ahora'],
  'next.stay': ['Rester ici', 'Stay here', 'Quedarme aquí'],
  'next.toDraw': ['Passage au tirage', 'Heading to the draw', 'Pasando al sorteo'],
  'check.allDone': [
    'Pointage terminé : tout le monde est noté.',
    'Check-in done: everyone is marked.',
    'Pasada de lista terminada: todos están marcados.',
  ],

  // Langue du tournoi
  'lang.label': ['Langue du tournoi', 'Tournament language', 'Idioma del torneo'],
  'lang.hint': [
    'Celle de la page des joueurs et des messages du chat. Chaque joueur peut changer de langue pour lui-même.',
    'The language of the players’ page and of the chat messages. Each player can switch language for themselves.',
    'La de la página de los jugadores y de los mensajes del chat. Cada jugador puede cambiar de idioma para sí mismo.',
  ],
  'copy.language': [
    'Le message est écrit en {language}, la langue du tournoi.',
    'The message is written in {language}, the tournament language.',
    'El mensaje está escrito en {language}, el idioma del torneo.',
  ],

  // Onglets d'un tournoi
  'tabs.label': ['Sections du tournoi', 'Tournament sections', 'Secciones del torneo'],
  'tabs.registrations': ['Inscrits', 'Players', 'Inscritos'],
  'tabs.checkIn': ['Pointage', 'Check-in', 'Asistencia'],
  'tabs.draw': ['Tirage', 'Draw', 'Sorteo'],
  'tabs.play': ['En jeu', 'Live', 'En juego'],
  'tabs.log': ['Journal', 'Log', 'Registro'],
  'tournament.backToList': ['Retour aux tournois', 'Back to tournaments', 'Volver a los torneos'],
  'tournament.copyForChat': ['Copier pour le chat', 'Copy for the chat', 'Copiar para el chat'],
});
