# Plan — J1 : socle du module JARGO (mot du jour à deviner)

Statut : **réalisé sur la branche, en attente de relecture de Lucas (PR)**. Les règles du jeu de la section 2 sont des hypothèses à confirmer (section 6). Rien n'est appliqué sur hub-dev avant fusion.

## 1. Ce qui est repris de PRONOS (P1)

Aucune authentification, aucun CSE, aucun rôle propres à JARGO : tout vient du socle. Deux schémas (`jargo` exposé, `jargo_private` jamais exposé), `org_id` sur toute table de CSE, RLS en double verrou avec `platform_private.module_enabled('jargo')`, clés étrangères composites, écritures uniquement par fonctions `security definer` (`search_path = ''`), listes fermées de droits dans pgTAP, départ d'un membre = lignes gardées et anonymisées (`on delete set null (user_id)`), garde `exigerModule("jargo")` sur le layout et la page.

## 2. Règles du jeu (hypothèses J1)

- Un mot de **5 lettres** par jour et **par CSE** (le même pour tous les membres du CSE, différent d'un CSE à l'autre) ; jour = **minuit heure de Paris**.
- **6 essais** ; chaque essai doit être un mot du dictionnaire ; la saisie est normalisée (majuscules, accents retirés : « élève » → `ELEVE`) ; un mot refusé ne compte pas comme essai.
- Réponse lettre par lettre : `2` bien placée, `1` présente ailleurs, `0` absente ; lettres en double comptées comme dans Wordle.
- Mot du jour tiré au hasard au premier appel du jour, parmi les mots « solution » que ce CSE n'a pas eus depuis un an.
- Une partie se joue le jour même ; une partie non finie le soir reste « en cours » (pas de rattrapage).

## 3. Modèle de données (migration 12 : `20261212000012_jargo_schema.sql`)

- `platform.modules` : ajout de `jargo` (« Jargo »).
- `jargo_private.words` (commun, interne) : `word` (5 lettres A-Z), `is_solution`. **Liste de départ de 369 mots courants** écrite pour J1 (voir décision ouverte sur le dictionnaire).
- `jargo_private.puzzles` (interne, contient la **solution**) : `org_id`, `day`, `solution` ; unique `(org_id, day)`. Aucun droit pour les rôles de l'API.
- `jargo.games` : `org_id`, `puzzle_id`, `day`, `user_id` (null après départ), `status` (`en_cours`, `gagnee`, `perdue`), `attempts`, `started_at`, `finished_at`. Unique `(puzzle_id, user_id)`. Clés composites vers le mot du jour **du même CSE et du même jour**, et vers `platform.memberships (org_id, user_id)`.
- `jargo.guesses` : `game_id`, `org_id`, `position` (1–6), `word`, `feedback` ; clé composite vers la partie du même CSE.

## 4. Sécurité

- **Droits** : `anon` rien ; `authenticated` lit `jargo.games` et `jargo.guesses`, rien dans `jargo_private` ; aucune écriture directe pour personne ; `service_role` rien.
- **Fonctions pour `authenticated`** (liste fermée, contrôlée par pgTAP) : `jargo.get_today()`, `jargo.submit_guess(text)`, `jargo.solution(date)` et 3 aides RLS (`jargo_private.current_day`, `in_my_org`, `guesses_visible`). `feedback`, `normalize`, `ensure_puzzle`, `state` restent internes (sinon on pourrait tester des solutions).
- **Exceptions advisor « security definer function executable » (`authenticated`)** : `jargo.get_today`, `jargo.submit_guess`, `jargo.solution` et les 3 aides RLS ci-dessus. Voulues, contrôlées par `70_jargo.test.sql`.
- **Solution** : jamais lisible avant la fin de SA partie. `get_today` / `submit_guess` la renvoient seulement quand la partie est gagnée ou perdue ; `jargo.solution(jour)` seulement pour un jour passé.
- **RLS** : parties du CSE de l'appelant (statut et nombre d'essais visibles : base d'un futur classement) ; super-admin : tout (comme le socle). Mots essayés : les siens ; ceux des autres une fois sa propre partie du jour terminée, ou à partir du lendemain ; le super-admin (qui ne joue pas) les voit le lendemain seulement. Module suspendu ou non activé : plus rien de visible ni de jouable.
- **Contrôles de `submit_guess`** : compte avec CSE, module actif, 5 lettres après normalisation, mot du dictionnaire, partie non terminée ; deux essais simultanés passent l'un après l'autre (verrou de la partie).
- **Lectures applicatives** : l'écran de jeu passera par `get_today` / `submit_guess` ; toute lecture directe de `jargo.games` filtrera sur l'`org_id` du CSE résolu (`tests/unit/lectures-cse.test.ts`).

## 5. Impact

- Isolation entre CSE : aucune donnée partagée hors dictionnaire (interne). Testé dans les deux sens.
- Migration de Kollex : aucun impact (rien ne touche `organizations` ni `memberships`).
- Socle : `platform.modules` gagne une ligne ; listes du test `40_modules_purges` mises à jour. `supabase/config.toml` expose `jargo` ; **sur hub-dev, ajouter `jargo` aux schémas exposés avant `db:push:dev`** (`docs/supabase-setup.md`).
- Pas de tâche pg_cron (le mot du jour est tiré à la demande).

## 6. Décisions ouvertes (Lucas)

1. **Dictionnaire** — décidé par Lucas le 06/12/2026 : liste libre « an-array-of-french-words » (MIT), 5 891 mots acceptés comme essais (migration 13) ; les 369 mots courants restent les seuls mots du jour possibles. Avant : la liste de départ (369 mots) refusait beaucoup de vrais mots comme essais. Proposition : charger dans une migration suivante une liste libre de droits de mots français de 5 lettres (essais acceptés, plusieurs milliers) et garder une liste choisie de mots courants comme solutions.
2. **Règles** : 5 lettres, 6 essais, un mot par CSE et par jour (minuit à Paris), accents ignorés.
3. **Visibilité** : résultats des collègues (statut, nombre d'essais) visibles tout de suite ; leurs mots seulement après avoir fini.

## 7. Tests

- `supabase/tests/70_jargo.test.sql` (103 contrôles) : listes fermées de droits et de fonctions, RLS partout, clés composites, réponse lettre par lettre (lettres en double), normalisation, contrôles de `submit_guess`, solution cachée, visibilité des mots des autres (membre, admin, super-admin), isolation A/B dans les deux sens, tirage au premier appel (un seul mot par CSE et par jour, pas de répétition en un an), anonymisation au départ, module suspendu ou non activé.
- `40_modules_purges` : catalogue `jargo`, `kollex`, `pronos`.
- `tests/unit/modules.test.ts` : la garde du dossier `jargo` est vérifiée automatiquement ; tuile JARGO après PRONOS.

## 8. Vérification manuelle (Lucas, après fusion et `db:push:dev`)

1. Sur hub-dev, ajouter `jargo` aux schémas exposés (Data API), puis `npm run db:push:dev`.
2. `npm run module:dev -- demo jargo on`.
3. Sur `demo.hub.bressia.fr`, connecté comme membre : la tuile **Jargo** apparaît sur l'accueil ; `/jargo` affiche « JARGO — bientôt disponible ».
4. `npm run module:dev -- demo jargo off` : la tuile disparaît et `/jargo` affiche « introuvable ».
