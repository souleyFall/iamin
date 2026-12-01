# Élimination directe personnalisée : conception

État : **validée** le 2026-12-01, avec la règle stricte de modification des phases.

## Intention

Dans certains tournois, des matchs se jouent à trois, avec un ou deux qualifiés. Cela peut arriver à
n’importe quel tour, finale comprise. Aujourd’hui, i-am-in ne sait faire que du 1 contre 1.

À la création d’une élimination directe, l’admin choisit donc entre :

- **Classique** : le tableau actuel (1 contre 1, byes), inchangé ;
- **Personnalisée** : l’admin définit, au moment du tirage, ce qui se passe à chaque phase.

## Objectifs

- Composer des phases avec des matchs à 2 ou à 3, qualifiant 1 ou 2 joueurs.
- Voir dès le tirage tout le chemin jusqu’à la finale, côté admin comme côté joueurs.
- Pouvoir modifier les phases pas encore commencées.
- Garder ce qui existe : tirage vérifiable, relais, journal, direct, forfaits, remplacements, joueurs
  fictifs, gagnant affiché, textes à copier dans le chat, trois langues.

## Hors périmètre

- Scores ou classement dans un match à 3 : on coche seulement les qualifiés.
- Classement 2ᵉ et 3ᵉ du tournoi.
- Matchs à 4 joueurs ou plus, poules, repêchages.
- Ajouter une place à un match après le tirage (un retardataire remplace un fictif, comme aujourd’hui).
- Tout changement à l’élimination classique ou à la ligue.

## À ne pas faire

- Laisser l’admin choisir qui affronte qui : le hasard du serveur décide, sinon le tirage n’est plus
  équitable.
- Modifier une phase où un résultat a déjà été saisi.
- Un éditeur si chargé qu’un tournoi simple devienne long à lancer sur téléphone.

## Règles

### Composer les phases

1. Un match compte **2 ou 3 joueurs** et qualifie **1 ou 2 joueurs**, toujours moins qu’il n’en
   compte : « à 2, 1 qualifié », « à 3, 1 qualifié » ou « à 3, 2 qualifiés ».
2. Une phase place **tous** ses joueurs, ni plus ni moins. Il n’y a pas de bye.
3. La phase suivante reçoit exactement le nombre de qualifiés de la précédente.
4. La dernière phase est **un seul match, à 2 ou à 3, avec 1 qualifié** : la finale.

Exemple à 7 : phase 1 (un match à 3 avec 2 qualifiés, deux matchs à 2) → 4 joueurs ; phase 2 (deux
matchs à 2) → 2 joueurs ; finale à 2.

### Qui joue contre qui

- **Phase 1** : le serveur répartit les joueurs au hasard dans les matchs composés, avec une graine
  publiée. La même graine, la même liste, la même composition et les mêmes fictifs redonnent le même
  tirage.
- **Phases suivantes** : les chemins sont fixés au tirage (« qualifié 1 du match 2 »). L’application
  place d’abord les matchs à 2 qualifiés, puis les autres ; chaque qualifié va dans le match de la
  phase suivante qui a le plus de places libres, hors celui de l’autre qualifié de son match. Deux
  qualifiés d’un même match sont donc séparés chaque fois que la composition le permet.
- Deux qualifiés d’un même match ne sont pas classés entre eux : le « qualifié 1 » est celui qui
  occupe la première des deux positions dans le match.

### Saisir un résultat

- L’admin qui a la main touche les qualifiés (exactement le nombre prévu), puis valide.
- Corriger ou annuler est refusé si cela change un joueur dans un match qui a déjà un résultat.
- Un écran périmé ne peut pas écraser un résultat plus récent (même contrôle de version
  qu’aujourd’hui).

### Forfaits

- Une personne forfait ne peut pas être cochée.
- S’il reste exactement autant de personnes que de places qualificatives, elles sont qualifiées dès
  l’enregistrement du forfait.
- Dans un match avec des joueurs fictifs, au moins un joueur réel doit rester sans forfait.
- On ne peut pas déclarer plus de forfaits que « taille du match − nombre de qualifiés ». Au-delà
  (deux absences dans un match à 3 qui qualifie 2), l’admin coche tout de même deux personnes, ou
  remplace d’abord une personne absente ; celle qui passe sans jouer pourra être déclarée forfait au
  tour suivant.

### Joueurs fictifs et remplacements

- Comme aujourd’hui, les fictifs sont limités aux places libres (places − présents) et il faut au
  moins 2 joueurs réels. La composition porte sur le total, fictifs compris.
- Au tirage, les fictifs sont répartis un par match avant qu’un match en reçoive un deuxième.
- Un fictif ne passe jamais devant un joueur réel. S’il y a **autant ou moins de réels que de places
  qualificatives**, le match est gagné d’office : tous les réels passent, et des fictifs complètent
  les places restantes (dans l’ordre des positions du match). Sinon, l’admin choisit les qualifiés
  parmi les réels seulement.
- La finale a toujours un vainqueur réel.
- Remplacements (liste d’attente, retardataire à la place d’un fictif) : mêmes conditions
  qu’aujourd’hui.

### Modifier les phases après le tirage

« Les phases pas encore commencées restent modifiables » suffirait à contourner le hasard : une fois
les qualifiés connus, réordonner les matchs de la phase suivante revient à choisir qui affronte qui.
La règle retenue est donc plus stricte :

- La phase N (à partir de la 2ᵉ) et les suivantes sont modifiables tant qu’**aucun résultat n’est
  saisi dans la phase N − 1 ni après** : personne ne sait encore qui y jouera. Les victoires d’office
  ne comptent pas comme des résultats.
- La phase 1 est figée au tirage : la recomposer après avoir vu la répartition permettrait de la
  choisir.
- Le nombre de joueurs qui entrent en phase N ne change pas : il vient de la phase précédente.
- L’application redemande une composition complète jusqu’à la finale et recalcule les chemins.
- Limite qui demeure : un match gagné d’office peut faire connaître à l’avance une partie des
  qualifiés.
- Réservé à l’admin qui a la main, noté au journal, visible en direct par les joueurs.

## Écrans

- **Création** : sous « Élimination directe », un choix « Classique » (par défaut) ou
  « Personnalisée ». Choisi à la création, modifiable tant que le tirage n’est pas fait.
- **Tirage** : une carte par phase, avec des lignes « combien de matchs · à 2 ou 3 · combien de
  qualifiés », le compteur « 5 / 7 joueurs placés » et « → 4 qualifiés ». La phase suivante apparaît
  quand la précédente est complète. L’éditeur est prérempli (matchs à 2, un match à 3 si le nombre
  est impair, 1 qualifié par match) : on peut tirer sans rien changer. « Faire le tirage » s’active
  quand le parcours arrive à un seul vainqueur. La composition n’est enregistrée qu’au tirage.
- **En jeu, page publique, vue d’ensemble** : les matchs par phase (« Phase 1 », « Phase 2 »,
  « Finale »), 2 ou 3 lignes par match, le nombre de qualifiés affiché, les places à venir sous la
  forme « Qualifié 1 du match 2 ».
- **Chat** : « Karim vs Sana vs Lina (2 qualifiés) », puis les qualifiés de chaque match.
- Tout en français, anglais et espagnol, utilisable à la largeur d’un téléphone.

## Approches

### Quand définir les phases

| Approche                                                    | Pour                                                | Contre                                                                             |
| ----------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **A. Tout au tirage, phases à venir modifiables** (choisie) | règles annoncées d’avance, nombre de présents connu | il faut composer tout le parcours avant de commencer                               |
| B. Phase par phase                                          | plus souple                                         | parcours inconnu à l’avance, règles qui peuvent sembler ajustées en cours de route |

Choix fait par la personne qui porte le projet : **A**.

### Comment le construire (choix technique proposé)

| Approche                                                   | Pour                                                                | Contre                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Un moteur à part pour le format personnalisé** (proposé) | l’élimination classique et ses résultats enregistrés ne bougent pas | deux logiques d’élimination à entretenir                     |
| Généraliser le moteur actuel à N joueurs                   | une seule logique                                                   | réécrit les scores, forfaits et byes d’un système qui marche |

## Parties techniques

- **Moteur** (`packages/engine`) : nouveau module, fonctions pures : valider une composition,
  proposer la composition préremplie, tirer, résoudre le parcours à partir des résultats, appliquer
  les victoires d’office, produire les textes du chat.
- **Base** : une nouvelle valeur de format pour l’élimination personnalisée ; le parcours dans
  `Tournament.structure` ; une table de résultats propre au format (code du match, identifiants des
  qualifiés et des forfaits, version). `MatchResult` ne change pas. Les journaux ne contiennent que
  des identifiants et des codes de match.
- **API** : le tirage reçoit la composition et la revalide ; saisie, correction et annulation d’un
  résultat ; modification des phases à venir. Mêmes contrôles qu’aujourd’hui (groupe, main, version).
- **À adapter** : gagnant, vue d’ensemble, page publique, remplacements, effacement automatique des
  pseudos, journal, catalogue des messages d’erreur.
- **Données personnelles** : aucune nouvelle catégorie ; la suppression à 12 mois doit couvrir la
  nouvelle table.

## Livraison

Trois PR, dans cet ordre, le choix « Personnalisée » n’apparaissant qu’avec la dernière :

1. moteur et ses tests ;
2. base et API, tests d’intégration ;
3. écrans, traductions, décision D36, essai dans un vrai navigateur.

La modification des phases après le tirage fait partie des PR 2 et 3.

## Laissé à la réalisation

Noms des fonctions, des routes et des tables, découpage des composants, formulation exacte des
messages.
