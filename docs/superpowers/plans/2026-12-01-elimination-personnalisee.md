# Élimination directe personnalisée : plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** permettre une élimination directe dont l’admin compose les phases (matchs à 2 ou 3, 1 ou 2 qualifiés) au moment du tirage.

**Architecture:** un moteur pur à part (`phases.ts`) à côté du tableau classique ; un format `CUSTOM` et une table de résultats propre côté API ; un troisième type de vue côté écrans. L’élimination classique et la ligue ne changent pas.

**Tech Stack:** TypeScript, Vitest, NestJS, Prisma, PostgreSQL, React.

**Spec:** `docs/superpowers/specs/2026-12-01-elimination-personnalisee-design.md`

## Global Constraints

- Match : 2 ou 3 joueurs, 1 ou 2 qualifiés, toujours moins que sa taille. Dernière phase : un seul match, 1 qualifié. Aucun bye.
- Le serveur tire avec sa graine (D16) ; l’admin ne choisit jamais qui affronte qui.
- Phase 1 figée au tirage ; phases N ≥ 2 modifiables sans aucun résultat saisi en phase ≥ N − 1.
- Écritures : membre du groupe, main requise (D5), version optimiste ; propriétaire exclu.
- Journal et logs : identifiants et codes de match seulement, jamais de pseudo.
- Textes en français, anglais, espagnol ; français non genré ; utilisable à 375 px.
- Trois PR (tâches 1-3, 4-6, 7-9), fusionnées une fois la CI verte, sans ligne d’attribution. « Personnalisée » n’est proposée à l’écran qu’à la 3ᵉ.
- Dépôt public : aucune adresse de contact ni secret dans un fichier suivi.

**Piège principal :** le code actuel écrit « sinon, c’est une ligue » (`format === ELIMINATION ? … : …`, `!isBracketView(draw)`). Chaque branchement de ce genre doit devenir explicite, sinon un tournoi `CUSTOM` est traité comme une ligue.

## Review Focus

1. Le nombre de présents change pendant qu’on compose : l’éditeur repart d’une composition valide ; le serveur refuse l’ancienne (tâches 4 et 8).
2. Retardataire à la place d’un fictif dont la victoire d’office a nourri un match déjà saisi : refus, rien ne change (tâches 2 et 5).
3. Modification des phases envoyée depuis un écran resté ouvert, après un résultat saisi : 409 (tâche 6).
4. Correction qui laisse les mêmes joueurs dans les matchs suivants (seul le rang 1/2 change de position) : acceptée (tâche 2).
5. 256 présents : composition préremplie valide et éditeur lisible, sans une ligne par match (tâches 1 et 8).

---

### Task 1: Moteur, composer et tirer

**Files:** Create `packages/engine/src/phases.ts`, `phases.test.ts` ; Modify `index.ts`.

**Interfaces (Produces):**

```ts
export interface MatchSpec { size: 2 | 3; qualifiers: 1 | 2 }
export type Composition = MatchSpec[][];
export type PhaseSlot =
  | { kind: 'player'; playerId: string }
  | { kind: 'qualifier'; matchId: string; rank: 1 | 2 };
export interface PhaseMatch { id: string /* P1M2 */; phase: number; index: number; qualifiers: 1 | 2; slots: PhaseSlot[] }
export interface PhaseDraw { seed: string; draw: string[] /* positions de la phase 1 */; phases: PhaseMatch[][] }
assertComposition(composition: Composition, players: number): void  // EngineError
defaultComposition(players: number): Composition
drawPhases(playerIds: readonly string[], seed: string, composition: Composition,
  options?: { fictitious?: (id: string) => boolean }): PhaseDraw
```

- [ ] **Tests (rouges d’abord)**
  - `defaultComposition` : 2 → `[[2/1]]` ; 3 → `[[3/1]]` ; 7 → `[[2/1,2/1,3/1],[3/1]]` ; 5 → `[[2/1,3/1],[2/1]]` ; pour tout n de 2 à 256, `assertComposition(defaultComposition(n), n)` ne lève rien.
  - `assertComposition` refuse, avec un message nommant la phase : somme des tailles ≠ joueurs ; « à 2, 2 qualifiés » ; dernière phase à deux matchs ; finale à 2 qualifiés ; phase après un seul qualifié ; composition vide.
  - Exemple à 7 de la spec : accepté ; phase 2 a 4 places, finale 2.
  - `drawPhases` : même graine, ordre d’entrée différent → résultat identique ; chaque joueur une fois en phase 1.
  - Chemins : sur 40 graines et les compositions `[3/2,2/1,2/1]→[2/1,2/1]→[2/1]` et `[2/1,2/1,2/1,3/2]→[2/1,3/1]→[2/1]`, les deux qualifiés d’un même match sont dans deux matchs différents.
  - Fictifs (30 graines) : au plus un par match tant que fictifs ≤ matchs ; toujours à la dernière position ; sur 60 graines, chaque joueur réel finit au moins une fois face à un fictif.
- [ ] **Lancer** `pnpm --filter ./packages/engine test` : échec (module absent).
- [ ] **Écrire** `phases.ts`. Mélange : identifiants triés puis `shuffle(createRandom(seed))` (comme `bracket.ts`). Fictifs : ordre des matchs mélangé par le même générateur, un fictif par match à tour de rôle, en dernière position ; les réels remplissent le reste. Chemins : sources à 2 qualifiés d’abord, puis les autres ; chaque qualifié va au match qui a le plus de places libres (à égalité, le premier), hors celui de son voisin s’il en reste un autre.
- [ ] **Relancer** : tout passe. **Commit** `feat(engine): composer et tirer une elimination personnalisee`.

### Task 2: Moteur, résultats, victoires d’office, modification

**Files:** Modify `phases.ts`, `phases.test.ts`.

**Interfaces (Produces):**

```ts
export interface PhaseResult { qualified: string[]; forfeits: string[] }
export type PhaseResults = Readonly<Record<string, PhaseResult>>;
export interface ResolvedPhaseMatch {
  id: string; phase: number; index: number; qualifiers: 1 | 2;
  slots: { playerId: string | null; from: { matchId: string; rank: 1 | 2 } | null }[];
  status: 'waiting' | 'ready' | 'done' | 'walkover';
  qualified: string[]; // dans l'ordre des positions
  forfeits: string[];
}
export interface ResolvedPhaseDraw { phases: ResolvedPhaseMatch[][]; champion: string | null; walkovers: string[] }
resolvePhases(d: PhaseDraw, stored: PhaseResults, isGhost?: (id: string) => boolean): ResolvedPhaseDraw
decidedByForfeits(m: ResolvedPhaseMatch, forfeits: string[], isGhost?): string[] | null
changedPlayedMatches(before: ResolvedPhaseDraw, after: ResolvedPhaseDraw, played: Iterable<string>): string[]
  // matchs saisis dont l'ENSEMBLE des joueurs a changé
canRecomposeFrom(d: PhaseDraw, from: number, played: Iterable<string>): boolean
recompose(d: PhaseDraw, from: number, composition: Composition): PhaseDraw // phases from..fin
replaceInPhases(d: PhaseDraw, outId: string, inId: string): PhaseDraw
```

- [ ] **Tests** (tableaux écrits à la main pour choisir les affrontements, comme `walkovers.test.ts`)
  - Les qualifiés avancent à la place « qualifié k du match » ; `qualified` suit les positions, pas l’ordre de saisie ; `champion` après la finale à 3.
  - `resolvePhases` lève `EngineError` pour : match inconnu ; joueurs pas encore connus ; mauvais nombre de qualifiés ; doublon ; personne extérieure au match ; forfait coché qualifié ; plus de forfaits que `taille − qualifiés` ; fictif déclaré forfait ; fictif qualifié alors que des réels suffisent ; résultat sur un match gagné d’office.
  - Victoire d’office : réels ≤ qualifiés et au moins un fictif → `walkover`, tous les réels passent, les fictifs complètent par position ; match entièrement fictif → le premier passe.
  - 40 graines, 2 réels et 5 fictifs, résultats joués au hasard : le champion est toujours réel.
  - `decidedByForfeits` : à 3 / 2 qualifiés, un forfait → les deux autres ; à 3 / 1, un forfait → `null`.
  - `changedPlayedMatches` : correction qui échange les rangs sans changer qui joue → `[]` ; qui change un joueur d’un match saisi → son code.
  - `canRecomposeFrom` : `from = 1` toujours faux ; résultat en phase N − 1 ou après → faux ; seules des victoires d’office → vrai ; `from` au-delà de la dernière phase → faux.
  - `recompose` : phases avant `from` identiques ; entrants = qualifiés de la phase précédente, sinon `EngineError`.
  - `replaceInPhases` : fictif remplacé → sa victoire d’office disparaît ; si un match saisi en dépendait, `changedPlayedMatches` ou le match saisi qui le contenait le signale.
- [ ] **Rouge, code, vert** (`pnpm --filter ./packages/engine test`). **Commit** `feat(engine): resultats et modification des phases`.

### Task 3: Moteur, textes du chat

**Files:** Modify `packages/engine/src/chat.ts` ; Test `chat.test.ts`, `chat-locales.test.ts`.

**Interfaces (Produces):** `phaseName(phase: number, total: number, locale?): string` ; `formatPhaseRound(r: ResolvedPhaseDraw, phase: number, names: Names, title?, locale?): string` ; `formatPhaseResults(...)` (mêmes paramètres).

- [ ] **Tests** : noms « Phase 1 » / « Finale » (es « Fase 1 » / « Final ») ; ligne « Karim vs Sana vs Lina (2 qualifiés) » ; place inconnue « Qualifié 1 du match 2 » ; résultats « Match 1, qualifiés : Karim, Sana » ; vainqueur du tournoi après la finale ; « Aucun résultat pour le moment. » ; pseudo avec retour à la ligne nettoyé ; trois langues.
- [ ] **Rouge, code, vert. Commit** `feat(engine): textes du chat par phase`. **Ouvrir la PR 1**, fusionner quand la CI est verte.

### Task 4: API, base, tirage et lecture

**Files:** Modify `apps/api/prisma/schema.prisma` ; Create une migration, `apps/api/src/tournaments/phases.ts`, `phases.integration.test.ts` ; Modify `matches.controller.ts`, `matches.service.ts`, `tournaments.controller.ts`, `tournaments.service.ts`, `ghosts.ts`, `winners.ts`, `apps/api/src/i18n/catalog.ts`.

**Interfaces:**

- Schéma : `CUSTOM` dans `TournamentFormat` ; modèle `PhaseMatchResult { id, tournamentId (cascade), code, qualifiedIds String[], forfeitIds String[], version Int @default(1), updatedAt ; unique(tournamentId, code) }`.
- `POST draw` : `{ composition?: Composition, fictitious? }` ; zod strict, au plus 255 phases de 128 matchs ; obligatoire en `CUSTOM`, refusée ailleurs (400).
- `GET draw` (CUSTOM) : champs communs + `phases: ResolvedPhaseMatch[][]`, `champion`, `walkovers`, `recomposableFrom: number | null` (première phase modifiable ; absent de la vue publique) ; `versions` par code.
- `tournaments/phases.ts` : `phaseResults(db, tournamentId): Promise<Record<string, PhaseResult>>` et les appels au moteur ; `matches.service.ts` ne fait que dispatcher selon le format.
- `PATCH` du tournoi : `format` accepté seulement entre `ELIMINATION` et `CUSTOM`, avant le tirage (409 après, 400 depuis ou vers la ligue).

- [ ] **Tests d’intégration** : création en `CUSTOM` ; tirage à 7 avec la composition de la spec, vue conforme, rejouable avec `drawPhases` (graine + `initialPlayers` + composition) ; 400 sans composition, avec composition invalide (message traduit), ou composée pour un autre nombre de présents ; composition sur une élimination classique → 400 ; admin sans la main et autre groupe refusés ; vue publique sans `versions` ni `recomposableFrom` ; bascule de format avant et après tirage.
- [ ] Appliquer la migration à `iamin_test` et `iamin` (`pnpm exec prisma migrate deploy` dans `apps/api`).
- [ ] **Rouge, code, vert** (`pnpm --filter ./apps/api test`, `TEST_DATABASE_URL` défini). **Commit** `feat(api): tirage d'une elimination personnalisee`.

### Task 5: API, résultats, remplacements, gagnant

**Files:** Modify `matches.controller.ts` (`codeSchema` accepte `P…M…`), `matches.service.ts`, `phases.ts`, `ghosts.ts`, `winners.ts`, `catalog.ts` ; Test `phases.integration.test.ts`.

**Interfaces:** `PUT matches/:code/result` accepte aussi `{ qualified: uuid[], forfeits?: uuid[], version? }` (strict), réservé à `CUSTOM` ; les autres corps y sont refusés (400). `RESULT_SET` : `{ code, qualified, forfeits, version }`.

- [ ] **Tests** : saisie jusqu’au vainqueur → `FINISHED`, gagnant dans `get`, `list` et la vue d’ensemble ; annulation → `STARTED` ; version périmée → 409 ; correction qui change un joueur d’un match saisi → 409, qui n’en change aucun → 200 ; match gagné d’office → 409 ; qualifiés invalides → 400 ; forfaits selon la spec.
- [ ] **Tests remplacements** : liste d’attente à la place d’une personne qui n’a joué aucun match → 200 ; qui a joué → 409 ; retardataire à la place d’un fictif → son match redevient à jouer ; fictif dont dépend un match saisi → 409, aucune inscription créée, absent de `replaceable`.
- [ ] **Test rétention** : l’effacement à 12 mois anonymise les joueurs d’un tournoi `CUSTOM` ; supprimer le tournoi supprime ses résultats.
- [ ] **Rouge, code, vert. Commit** `feat(api): resultats d'une elimination personnalisee`.

### Task 6: API, modifier les phases

**Files:** Modify `matches.controller.ts`, `matches.service.ts`, `phases.ts`, `events.service.ts`, `catalog.ts` ; Test `phases.integration.test.ts`.

**Interfaces:** `PUT phases` avec `{ from: number ≥ 2, composition: Composition }` → vue complète. Événement `PHASES_CHANGED { from, composition }`. Verrou du tournoi puis contrôle `canRecomposeFrom` dans la même transaction.

- [ ] **Tests** : modification avant tout résultat → 200, phases antérieures identiques, direct notifié (`revision` augmente) ; après un résultat en phase `from − 1` → 409 « Cette phase ne peut plus être modifiée : des résultats sont déjà saisis » ; `from = 1` → 400 ; mauvais total → 400 ; sans la main → refus ; format non `CUSTOM` ou tournoi terminé → 409.
- [ ] **Rouge, code, vert. Commit** `feat(api): modifier les phases a venir`. `pnpm check`, **PR 2**, fusion, déploiement local et contrôle de la migration.

### Task 7: Écrans, jouer et suivre

**Files:** Modify `apps/web/src/api/types.ts`, `components/Rounds.tsx`, `screens/Play.tsx`, `screens/PublicTournament.tsx`, `lib/chat.ts`, `lib/labels.ts`, `lib/journal.ts`, `screens/Overview.tsx` (filtre), `lib/i18n/messages/*`, `app.css` ; Create `components/QualifierSheet.tsx` et son test.

**Interfaces:**

- `PhasesView` ; `isPhasesView(v)`, `isLeagueView(v)` ; tous les `!isBracketView` remplacés.
- `Line` gagne `players: { id: string | null; label: string | null; qualified: boolean; forfeit: boolean }[]` et `qualifiers` pour ce format ; les formats existants gardent `a` / `b`.
- `QualifierSheet({ title, players, qualifiers, current, pending, error, onSave(result: PhaseResult), onDelete, onClose })` : cases à toucher, « Valider » actif au nombre exact ; forfait par personne, envoyé aussitôt si `decidedByForfeits` conclut ; les fictifs ne sont ni cochables ni déclarables forfaits.

- [ ] **Tests** : 3 lignes pour un match à 3 et « 2 qualifiés » ; place inconnue « Qualifié 1 du match 2 » ; « Valider » désactivé tant que le compte n’y est pas ; corps envoyé `{ qualified, forfeits, version }` ; la phase suivante s’affiche quand la phase se termine ; page publique sans bouton ni classement de ligue ; menu du chat « Phase 1 : VS » ; journal « Phases modifiées à partir de la phase 2 » et résultat lisible.
- [ ] **Rouge, code, vert** (`pnpm --filter ./apps/web test`). **Commit** `feat(web): jouer et suivre les phases`.

### Task 8: Écrans, choisir le format et composer

**Files:** Create `components/PhaseComposer.tsx` et son test ; Modify `screens/NewTournament.tsx`, `screens/Draw.tsx`, `screens/Flow.test.tsx`, messages, `app.css`.

**Interfaces:** `PhaseComposer({ players: number, value: Composition, onChange, disabled })`. Chaque phase se présente en lignes groupées « nombre · taille · qualifiés » (jamais une ligne par match). Une modification d’une phase remplace les suivantes par `defaultComposition` du nouveau nombre de qualifiés.

- [ ] **Tests** : « Classique / Personnalisée » à la création (corps `format: 'CUSTOM'`) et sur l’onglet Tirage avant le tirage ; composition préremplie, tirage sans rien toucher ; compteur « 5 / 7 joueurs placés » et tirage désactivé tant que c’est incomplet ; changement du nombre de présents ou de fictifs → composition préremplie de nouveau, avec un message ; 256 joueurs → au plus 2 lignes par phase ; « Modifier les phases à venir » visible pour la main seulement quand `recomposableFrom` n’est pas nul, et envoie `{ from, composition }`.
- [ ] **Rouge, code, vert. Commit** `feat(web): composer les phases au tirage`.

### Task 9: Documentation et essai réel

**Files:** `docs/decisions.md` (D36), `docs/roadmap.md`, `docs/journal.md`.

- [ ] `pnpm check` passe en entier.
- [ ] Essai dans le navigateur en développement, à 375 px puis sur ordinateur : 7 joueurs avec un match à 3 jusqu’au vainqueur ; une finale à 3 ; un tournoi avec fictifs et un retardataire ; une modification de phase ; la page publique. Aucun défilement horizontal. Supprimer les tournois d’essai.
- [ ] **Commit** `docs: elimination personnalisee (D36)`, **PR 3**, fusion, déploiement local ; vérifier conteneurs, migration, nouveau code servi et `/api/health`.
