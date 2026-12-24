# Feuille de route

Une ligne par pull request prévue. L'ordre peut évoluer ; l'état est mis à jour à chaque fusion.

## Version 0.1.0 : élimination directe et ligue

| #   | PR                                                                                 | État      |
| --- | ---------------------------------------------------------------------------------- | --------- |
| 1   | `chore` : fondations (dépôt, qualité, CI, hook pre-push, documents)                | fusionnée |
| 2   | `feat(engine)` : arbre d'élimination directe, byes, tirage vérifiable              | fusionnée |
| 3   | `feat(engine)` : ligue (tournoi à la ronde, classement, départages)                | fusionnée |
| 4   | `feat(engine)` : générateurs de texte pour le chat                                 | fusionnée |
| 5   | `chore(api)` : API NestJS, PostgreSQL, Prisma, Docker Compose                      | fusionnée |
| 6   | `feat(auth)` : sessions, argon2id, CSRF, invitations, tickets de réinitialisation  | fusionnée |
| 7   | `feat(groups)` : groupes, rôles, garde d'appartenance, tests d'accès croisé        | fusionnée |
| 8   | `feat(tournaments)` : création, inscriptions, liste d'attente, pointage            | fusionnée |
| 9   | `feat(matches)` : tirage, scores, forfaits, remplacements                          | fusionnée |
| 10  | `feat(relay)` : relais entre admins, journal d'événements                          | fusionnée |
| 11  | `feat(live)` : page publique et SSE                                                | fusionnée |
| 12  | `feat(web)` : interface admin (jetons de design, écrans de la maquette)            | fusionnée |
| 13  | `feat(web)` : interface publique, PWA installable                                  | fusionnée |
| 14  | `chore(deploy)` : images Docker, Compose de production, HTTPS, sauvegardes         | fusionnée |
| 15  | `docs(security)` : audit final, registre des risques, registre des traitements     | fusionnée |
| 16  | `feat(groups)` : le propriétaire valide les super admins, qui créent leurs groupes | fusionnée |
| 17  | `feat(groups)` : pseudo Plato imposé par l'invitation                              | fusionnée |
| 18  | `feat(feedback)` : retours des utilisateurs (idées, améliorations, bugs)           | fusionnée |
| 19  | `feat(auth)` : double authentification (TOTP) du propriétaire, ressaisie du code   | fusionnée |
| 20  | `feat(auth)` : verrouillage par adresse, sessions actives, journal de sécurité     | fusionnée |
| 21  | `feat(web)` : mise en page ordinateur (barre latérale, deux colonnes, cartes)      | fusionnée |
| 22  | `feat(i18n)` : interface en français, anglais et espagnol                          | fusionnée |
| 23  | `feat(i18n)` : langue du tournoi, page des joueurs et texte du chat                | fusionnée |
| 24  | `feat(i18n)` : messages d'erreur de l'API en trois langues                         | fusionnée |
| 25  | `feat(logs)` : journal structuré, identifiant de requête, erreurs du navigateur    | fusionnée |
| 26  | `fix(live)` : reconnexion du direct espacée, délai imposé par le serveur           | fusionnée |
| 27  | `feat(play)` : vainqueur sans score, matchs nuls, étapes enchaînées, journal       | fusionnée |
| 28  | `feat(overview)` : tableau de bord du propriétaire, en lecture seule               | fusionnée |
| 29  | `feat` : date des tournois, page de confidentialité, trois filtres                 | fusionnée |
| 30  | `feat(rgpd)` : suppressions automatiques (joueurs à 12 mois, tickets à 30 jours)   | fusionnée |
| 31  | `feat(rgpd)` : adresse de contact réglée au déploiement                            | fusionnée |
| 32  | `feat(web)` : menu de langue en haut des écrans                                    | fusionnée |
| 33  | `feat` : nom du gagnant dans les listes et dans le tournoi                         | fusionnée |
| 34  | `feat(web)` : menu du groupe actif, navigation du propriétaire allégée             | fusionnée |
| 35  | `feat(web)` : créer un groupe depuis Moi                                           | fusionnée |
| 36  | `feat(web)` : écran Moi aéré                                                       | fusionnée |
| 37  | `fix` : inscriptions ouvertes jusqu’au tirage                                      | fusionnée |
| 38  | `feat` : joueurs fictifs et retardataires                                          | fusionnée |
| 39  | `feat(engine)` : élimination personnalisée, le moteur                              | fusionnée |
| 40  | `feat(api)` : élimination personnalisée, la base et l’API                          | fusionnée |
| 41  | `feat(web)` : élimination personnalisée, les écrans                                | fusionnée |
| 42  | `fix` : élimination classique à 2, 4, 8, 16… joueurs                               | fusionnée |
| 43  | `feat` : matchs identiques par phase, à 2, 3 ou 4 joueurs                          | fusionnée |

## Fusionné après la 0.1.0

La suite est sur `main` (pull requests GitHub jusqu'à la n° 87), hors du tableau ci-dessus. Les
entrées correspondantes sont dans le [journal](journal.md), à partir du 2026-12-05.

- **Récompenses** (D44, seconde de deux PR, en revue, empilée sur la 3e place) : à la création,
  l'admin règle combien de joueurs gagnent, en pips 💎 ou en coins 🪎, et combien ; l'application
  l'annonce à la fin du tournoi, l'admin verse dans Plato.
- **3e place** (D43, première de deux PR, en revue) : match pour la 3e place en élimination
  classique (option avant le tirage, à partir de 4 places) et podium 🥇🥈🥉 à la fin.
- **Lien court** (D42) : 8 caractères pour les nouveaux tournois, et une description de salon de
  80 caractères (Tournoi, jeu, date, heure, lien) à copier ; les anciens liens restent valables.
- **Pointage** (ligne 45, D41) : 15 minutes avant le début, chaque joueur se met présent lui-même
  depuis son lien, y compris en liste d'attente ; l'admin le retrouve dans l'onglet Pointage.
- **Places** (ligne 44, D40) : le nombre de places se change après la création, avant le tirage ;
  les plus anciens de la liste d'attente remontent sans se réinscrire.
- **Présentation** : site `iamin.fr` avec vidéo et démo jouable, en trois langues ; bouton
  « Créer un compte » ; page pour demander un accès ; aperçu des liens partagés ; messages à
  copier en trois lignes, compatibles avec le chat Plato.
- **Sécurité** : audit interne puis pistes 1 à 9 corrigées ; matrice des droits sur toutes les
  routes privées ; gate de pré-production (SAST, secrets, dépendances, IaC, DAST) et son
  workflow ; activer la double authentification redemande le mot de passe ; licence MIT retirée
  (tous droits réservés).
- **Écrans** : réinitialisation de mot de passe par ticket ; le lien d'invitation mène d'abord à
  la connexion.
- **Hébergement** : hébergeur déclaré (OVHcloud, Dublin) ; `www` redirigé vers l'adresse
  principale.
- **Reste à écrire** : les [décisions](decisions.md) s'arrêtent à D43, et le gate exige encore un
  audit complet (désactivé par décision du 2026-12-08, voir `security/policy.json`).

## Après

- 0.2.0 : tournoi classique (poules puis élimination), notifications.
- 0.3.0 : tournoi au mérite (cumul de points sur plusieurs matchs, sans élimination), partage en image.
- 0.4.0 : comptes joueurs optionnels.
- 0.5.0 : annuaire de groupes (public ou privé, filtres, règles, conditions d'accès).
- 0.6.0 : commentaires, demandes d'adhésion, listing de tournois.
- 1.0.0 : stabilisé avec de vrais groupes.
