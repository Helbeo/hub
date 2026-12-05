# Plan — P1 : schéma `pronos` (catalogue, concours, questions, pronostics)

Statut : **décisions de Lucas intégrées (05/12/2026, section 6), PR 1 prête pour relecture.** Rien n'est appliqué sur hub-dev avant fusion.

## 1. Cartographie du socle (état après T6d)

| Brique | Où | Ce que PRONOS en utilise |
| --- | --- | --- |
| CSE | `platform.organizations` (subdomain, settings, branding) | `org_id` de toutes les tables de CSE |
| Services / agences | `platform.entities`, `memberships.entity_id` | classement par service (P-classements) |
| Membres et rôles | `platform.memberships` (PK `user_id`, `unique (org_id, user_id)`, rôle `member`/`admin`, `display_name`) | clé étrangère composite `(org_id, user_id)` des participants ; admin du CSE = admin PRONOS |
| Identité (aide RLS) | `platform_private.current_org_id()`, `is_org_admin()`, `is_platform_admin()` | toutes les politiques |
| Modules | `platform.modules` (pronos déjà au catalogue), `platform.org_modules` (activation, suspension `disabled_at`), `platform_private.module_enabled(code)`, `platform.set_org_module` (serveur seul) | RLS : rien n'est visible si PRONOS est suspendu ou absent |
| Garde des routes | `src/app/(modules)/pronos/` + `exigerModule("pronos")` / `getModuleSession` (test unitaire qui vérifie chaque page et action) | page provisoire « bientôt disponible » déjà en place |
| Journal | `platform.audit_log` + `platform_private.audit()` | journal des résolutions et recalculs (P2) |
| Tâches planifiées | pg_cron, tâches préfixées par module | `pronos_*` (import API sportive, rappels) |
| Conventions | une migration numérotée par tâche, `security definer` + `search_path = ''`, aide RLS dans un schéma `*_private` non exposé, listes fermées de droits dans pgTAP, fixture `supabase/tests/fixtures/platform.psql` | reprises telles quelles |

## 2. Ce qui manque au socle pour PRONOS

Liste tenue dans [besoins-socle-pronos.md](besoins-socle-pronos.md) (besoin, étape PRONOS concernée, urgence). Ces briques sont des tâches du projet HUB : rien n'est codé dans PRONOS. Aucune ne bloque P2. Pas d'Edge Functions : pg_cron + routes Next.js / Vercel Cron.

Déjà présent et suffisant : CSE, membres, services (`entities`), rôle admin, modules et suspension, garde des routes, journal, pg_cron.

## 3. Modèle de données (migration 9 : `20261209000009_pronos_schema.sql`)

Deux schémas : `pronos` (exposé par l'API, comme `platform`) et `pronos_private` (aide RLS, jamais exposé).

**Catalogue Éditeur, commun à tous les CSE (pas d'`org_id`)**, lu par les membres d'un CSE où PRONOS est actif, écrit par migration (puis par l'import de l'API sportive) :

- `competitions` : sport (`football`, `rugby`), nom générique, saison, début, fin ;
- `teams` : nom, code court, `flag` = code ISO du drapeau libre de droits (jamais un logo) ;
- `stages` : phases d'une compétition (`code` = clé des coefficients du barème, `knockout`) ;
- `matches` : phase, équipes (null tant que l'affiche est inconnue, avec `home_label`/`away_label` « Vainqueur groupe A »), `kickoff_at`, `status` (`prevu`, `en_cours`, `termine`, `reporte`, `annule`), score officiel **à la fin du temps réglementaire**, `external_ref` (id de l'API). Terminé ⇒ score obligatoire.

**Données d'un CSE (`org_id` partout)** :

- `contests` : `kind` (`evenement` = adossé à une compétition du catalogue ; `quotidien` = questions libres, **une saison = un concours**), `status` (`brouillon` visible des seuls admins, `ouvert`, `termine`), dates de début, de clôture (verrouillage par défaut des questions libres) et de résolution ; **barème des questions de score** : `points_exact` 3, `points_outcome` 1, `points_goal_diff` 0, `stage_multipliers` (`{"finale": 2}`), `default_score_enabled` (1-1 automatique, désactivé par défaut) ;
- `questions` : `kind` (`score`, `choix`, `oui_non`, `nombre`) ; question de match (`match_id`, verrouillée au coup d'envoi) ou question libre (`label`, `locks_at` propre) ; **`points` par question (3 par défaut)** pour choix, oui/non et nombre ; `status` (`ouverte`, `resolue`, `annulee`) ; bonne réponse des questions libres ;
- `question_choices` : choix d'une question (libellé, équipe du catalogue facultative) ;
- `contest_rules` : **règlement versionné** (toutes les versions gardées ; en vigueur = la plus haute) ;
- `participants` : `id`, membre (`user_id`, **null après son départ du CSE**), `joined_at` (départage), `excluded_at` (modération) ;
- `rule_acceptances` : preuve d'acceptation (participant, version, date) ;
- `predictions` : un pronostic par participant et par question (`participant_id`, jamais `user_id`), une seule valeur du bon type, `is_default` (1-1 automatique), `points` (null tant que non calculé, moteur en P2).

**Clés étrangères composites** : question → concours `(contest_id, org_id)` ; question de match → match de **la compétition du concours** ; choix → question `(question_id, org_id)` ; règlement → concours ; participant → membre du même CSE `(org_id, user_id)`, **`on delete set null (user_id)`** ; acceptation → participant et version du règlement **du même concours** ; pronostic → question du même concours et du même CSE, participant du même concours, choix de **la même question**.

## 4. Sécurité (double verrou)

- **Droits** : `anon` n'a rien ; `authenticated` lit seulement ; aucune écriture directe pour personne (`service_role` compris en P1). Liste fermée des fonctions : `authenticated` → `pronos.save_prediction`, `pronos.question_prediction_counts` et 3 aides RLS (`pronos_private.in_my_org`, `question_locked`, `question_lock_at`) ; `anon` et `service_role` → rien.
- **RLS** : ligne du CSE de l'appelant **et** PRONOS actif sur ce CSE (`module_enabled`) ; brouillons réservés aux admins du CSE ; super-admin : tout, **sauf** le contenu des pronostics des autres avant le verrouillage. Module suspendu ⇒ plus rien de visible, même ses propres pronostics.
- **Contenu des pronostics des autres** : invisible avant le verrouillage (coup d'envoi, ou date de la question) **pour tout le monde : membres, admins du CSE, super-admin** ; seul le nombre est visible (`question_prediction_counts`). Visible ensuite (base des pourcentages).
- **`pronos.save_prediction`** (seule écriture d'un salarié) : refuse sans CSE, module suspendu, question d'un autre CSE ou d'un brouillon (même message « Question introuvable. » : pas d'énumération), concours terminé, affiche inconnue, **après le coup d'envoi ou la date de verrouillage, match en cours, reporté ou annulé** (horloge du serveur), valeur d'un autre type, score hors 0–99, choix d'une autre question, participant exclu, concours **sans règlement publié**. **Inscription explicite** : au premier pronostic, ou après une nouvelle version du règlement, refus « Acceptation du règlement requise. » tant que l'appel ne porte pas `p_accept_rules_version` = version en vigueur ; l'écran affiche alors la fenêtre « Je participe » + « J'accepte le règlement » et rappelle la fonction. Participation, acceptation et pronostic sont enregistrés ensemble. Pas d'étape d'inscription séparée.
- **Départ d'un membre** (`remove_member` du socle, ou suppression du compte) : la base met `participants.user_id` à null (clé composite `on delete set null (user_id)`) ; la participation garde son `org_id`, ses pronostics, ses points et sa preuve d'acceptation ; affichage « Ancien participant ». Irréversible : plus aucun lien vers le compte (les pronostics ne portent pas de `user_id`). S'il revient un jour, il repart de zéro.
- **Lectures applicatives** : quand les pages PRONOS liront ces tables, elles filtreront explicitement sur l'`org_id` du CSE résolu (règle du socle, `tests/unit/lectures-cse.test.ts`).

## 5. Impact

- **Isolation entre CSE** : aucune table du socle modifiée ; listes fermées du socle inchangées (contrôlé). Isolation du schéma `pronos` vérifiée table par table, avant et après anonymisation.
- **Migration de Kollex** : aucun impact (rien dans `platform` n'est modifié). Kollex reste en lecture seule.
- **hub-dev** (après fusion seulement) : ajouter `pronos` aux schémas exposés (**Data API → Exposed schemas**, noté dans `docs/supabase-setup.md`), puis `npm run db:push:dev`.

## 6. Décisions de Lucas (05/12/2026)

1. **Score en phase finale : temps réglementaire uniquement.** Pour les matchs à élimination directe, question bonus optionnelle « Qui se qualifie ? » (prolongations et tirs au but), traitée comme une question libre à choix (les deux équipes). Création par l'admin : P3.
2. **Inscription explicite, déclenchée au premier pronostic** (fenêtre « Je participe » + « J'accepte le règlement »), date et version acceptées stockées ; règlement versionné, nouvelle version = nouvelle acceptation. Pas d'étape séparée. → `contest_rules`, `rule_acceptances`, `p_accept_rules_version`.
3. **Départ d'un membre : pronostics conservés et anonymisés** (user_id null, irréversible, « Ancien participant ») ; le classement ne change pas. Vérifié : la clé composite vers `platform.memberships` le permet (`on delete set null (user_id)`, Postgres 15+) et les lignes gardent leur `org_id`.
4. **Points définis par question** (`questions.points`), 3 par défaut.
5. **Gestion : rôle « animateur » par module, porté par le socle.** Constat : `org_modules` **ne gère pas** de rôles par module (T6a : « pas de rôles par module pour l'instant »). V1 = admins du CSE uniquement. Besoin précis pour le socle : [besoins-socle-pronos.md](besoins-socle-pronos.md), ligne 1.
6. **Personne ne voit le contenu des pronostics d'un autre avant le coup d'envoi** (ni super-admin, ni admins ou animateurs du CSE) ; seul le nombre est visible. Tests pgTAP pour membre, admin du CSE et super-admin ; l'animateur sera testé quand le socle aura le rôle.

**Méthode** : pour les modules, travail sur une branche + PR relue avant fusion sur main (règle ajoutée à CLAUDE.md).

## 7. Tests

- **pgTAP** `supabase/tests/60_pronos.test.sql` : **100 contrôles** (schémas, tables, RLS partout, droits et fonctions en liste fermée, clés composites, isolation A/B table par table, brouillons, catalogue, écritures directes refusées, verrouillage, règlement versionné et acceptation, contenu caché avant le coup d'envoi pour membre / admin / super-admin et nombre visible, anonymisation au départ avec points et isolation intacts, suspension du module). Total : 682 contrôles, tous verts en local.
- **Contre-épreuves** : verrouillage retiré ⇒ 7 échecs ; passe-droit admin et super-admin rajouté sur les pronostics ⇒ 2 échecs ; base remise en état ⇒ tous verts.
- `npm run lint` (dont schémas exposés : `platform, pronos`), types, tests unitaires et `npm run build` : verts.

## 8. Vérification manuelle (Lucas)

1. Sur la PR 1, onglet **Checks** : les tâches de la CI (lint/build, base, navigateur) sont vertes.
2. Dans **Files changed**, ouvrir `supabase/tests/60_pronos.test.sql` : chercher « super-admin : aucun contenu avant le coup d'envoi », « Acceptation du règlement requise », « points inchangés : le classement ne change pas rétroactivement ».
3. Facultatif, en local (Docker) : `npm run test:db` → « Result: PASS ».

## 9. Suite

- **P2** : moteur de points et classement : [plan-p2.md](plan-p2.md) (proposition, à valider).
- **P3** : fonctions admin (concours depuis le catalogue, règlement, questions libres dont « Qui se qualifie ? », résolution, annulation, exclusion) ; **P4** : écrans salarié (accueil « à faire », saisie − / +, fenêtre « Je participe ») ; puis import des matchs (pg_cron + route Vercel Cron), rappels (socle notifications), lots.
