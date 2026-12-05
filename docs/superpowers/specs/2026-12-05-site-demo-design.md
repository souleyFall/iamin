# Site de présentation et démo d'i-am-in

## Intention

Avant d'héberger l'application, la présenter aux propriétaires de groupes Plato : elle est
**entièrement gratuite** et sert à organiser des tournois simplement, par quelqu'un qui aime Plato.
Le proprio intéressé prend contact (Plato ou Discord).

## Objectifs

- Une page d'accueil simple : gratuit mis en évidence, vidéo, « Essayer la démo », contact.
- Une démo jouable avec les vrais écrans de l'application, sans compte ni serveur.
- Une vidéo en motion design d'environ 30 secondes, aussi partageable seule (MP4).
- Hébergement gratuit sur Vercel, adresse `.vercel.app`.

## Hors périmètre

- L'hébergement de la vraie application, la collecte de données, la mesure d'audience, un formulaire.
- D'autres langues que le français sur la page d'accueil et la démo.
- Le logo ou les visuels de Plato.

## Échec si

- On croit à un service officiel de Plato, ou que la démo enregistre de vrais tournois.
- La démo montre autre chose que ce que fait l'application.
- La gratuité n'est pas visible sans faire défiler sur un téléphone.

## Approches

- **A. Vraie application, serveur simulé dans le navigateur (retenue)** : fidèle et suit
  l'application ; le serveur simulé demande le plus de travail.
- B. Maquette cliquable : plus rapide, peut promettre autre chose que l'application.
- C. Visite en captures : très rapide, rien à essayer.

## Décisions

### Page d'accueil

- Dans l'ordre : nom, « 100 % gratuit », une phrase sur le but, « Essayer la démo », la vidéo, trois
  étapes (inscriptions par lien, pointage et tirage, résultats jusqu'au vainqueur), contact.
- Mention « Projet indépendant, non affilié à Plato ».
- Contact : lien d'ami Plato `https://platoapp.com/link/1sil86v7vwie6`, et Discord (voir « À régler »).
- Identité visuelle de l'application (thème sombre, bleus, mêmes polices). Pensée d'abord pour le
  téléphone.

### Démo

- Un groupe fictif, des joueurs fictifs, des tournois d'exemple à différents stades.
- Parcours couvert : créer un tournoi (élimination classique, personnalisée, ligue), inscriptions, y
  compris la page du joueur par lien, pointage, tirage, saisie des résultats, vainqueur, journal,
  texte à copier pour le chat.
- Les autres écrans (sécurité, invitations, administration) disent « pas disponible dans la démo ».
- Les données vivent dans l'onglet ; un bouton « Recommencer » les remet à zéro.
- Un bandeau permanent dit que c'est une démo, avec retour à l'accueil.
- Le tirage et les résultats utilisent le moteur de l'application (`@iamin/engine`).
- Les écrans de l'application ne sont pas recopiés : la démo les importe.

### Vidéo

- Environ 30 s, format vertical (partage sur téléphone), sans voix off
  ni musique (droits), gros textes en français et écrans de la démo animés.
- Faite par code avec des outils gratuits, rendue en MP4, lue dans la page avec image d'attente.

### Mise en ligne

- Code dans ce dépôt, séparé de l'application : la construction de production de l'application ne
  change pas.
- Déploiement sur Vercel après accord du propriétaire du projet, une fois le site vu en local.

## Vérifications

- Tests du serveur simulé sur un tournoi complet de chaque format ; `pnpm check` reste vert.
- Essai au navigateur en format téléphone : accueil, vidéo, parcours de démo.
- Aucune requête vers un serveur d'API depuis le site.

## Laissé à la réalisation

Emplacement exact du code, façon d'intercepter les appels à l'API, outil de rendu de la vidéo,
textes détaillés.

## À régler

Le lien Discord fourni est une **invitation d'ami temporaire** : il expire le 2026-12-12.
