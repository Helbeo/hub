# Plan — P1 : schéma `pronos` (catalogue, concours, questions, pronostics)

Statut : **code livré en pull request, décisions ouvertes à trancher par Lucas** (section 6). Rien n'est appliqué sur hub-dev.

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

## 2. Ce qui manque au socle pour PRONOS (à construire dans le HUB, pas dans PRONOS)

| Manque | Pour quoi dans PRONOS | Quand |
| --- | --- | --- |
| **Notifications** (`platform.notifications`, in-app) et **préférences** par type et par canal (in-app + e-mail, tout activé par défaut, opt-out par type) | rappels avant clôture, résultats publiés, nouvelle question | avant les rappels (P5) |
| **Envoi d'e-mails applicatifs** (hors connexion), avec désinscription | e-mail de rappel | avec les notifications |
| **Liens authentifiés depuis un e-mail** (ouvrir l'écran de saisie déjà connecté) | rappel « 3 pronos à faire » | à concevoir avec la règle anti-Safe Links du socle (ouvrir ≠ consommer) |
| **Badges** (`platform.badges`, attribution par un module) | badges PRONOS | après le MVP |
| **Rôles par module** (ex. « animateur » PRONOS distinct de l'admin du CSE) | décision ouverte 6.5 ; noté en T6a | seulement si Lucas le veut |
| **Effacement définitif des données d'un module** pour un CSE | fin d'abonnement PRONOS (décision ouverte depuis T6a) | avant la commercialisation |
| **Storage** : bucket public des assets communs (drapeaux), bucket privé par `org_id` (visuels des lots) | drapeaux, lots | P-lots |
| **Edge Functions** (aucune encore) | import des matchs et scores depuis l'API sportive | P-API (après le choix de l'API) |
| **PWA** : manifeste présent (`src/app/manifest.ts`) ; rien d'autre à faire pour l'instant | installation sur mobile | — |

Déjà présent et suffisant : CSE, membres, services (`entities`), rôle admin, modules et suspension, garde des routes, journal, pg_cron.

## 3. Modèle de données (migration 9 : `20261209000009_pronos_schema.sql`)

Deux schémas : `pronos` (exposé par l'API, comme `platform`) et `pronos_private` (aide RLS, jamais exposé).

**Catalogue Éditeur, commun à tous les CSE (pas d'`org_id`)**, lu par les membres d'un CSE où PRONOS est actif, écrit par migration (puis par l'import de l'API sportive) :

- `competitions` : sport (`football`, `rugby`), nom générique, saison, début, fin ;
- `teams` : nom, code court, `flag` = code ISO du drapeau libre de droits (jamais un logo) ;
- `stages` : phases d'une compétition (`code` = clé des coefficients du barème, `knockout`) ;
- `matches` : phase, équipes (null tant que l'affiche est inconnue, avec `home_label`/`away_label` « Vainqueur groupe A »), `kickoff_at`, `status` (`prevu`, `en_cours`, `termine`, `reporte`, `annule`), score officiel, `external_ref` (id de l'API). Terminé ⇒ score obligatoire.

**Données d'un CSE (`org_id` partout)** :

- `contests` : `kind` (`evenement` = adossé à une compétition du catalogue ; `quotidien` = questions libres, **une saison = un concours**), `status` (`brouillon` visible des seuls admins, `ouvert`, `termine`), dates de début, de clôture (verrouillage par défaut des questions libres) et de résolution ; **barème** : `points_exact` 3, `points_outcome` 1, `points_goal_diff` 0, `points_question` 1, `stage_multipliers` (`{"finale": 2}`), `default_score_enabled` (1-1 automatique, désactivé par défaut) ;
- `questions` : `kind` (`score`, `choix`, `oui_non`, `nombre`) ; question de match (`match_id`, verrouillée au coup d'envoi) ou question libre (`label`, `locks_at` propre) ; `status` (`ouverte`, `resolue`, `annulee`) ; bonne réponse des questions libres ;
- `question_choices` : choix d'une question (libellé, équipe du catalogue facultative) ;
- `participants` : membre inscrit à un concours, `joined_at` (départage), `excluded_at` (modération) ;
- `predictions` : un pronostic par membre et par question, une seule valeur du bon type, `is_default` (1-1 automatique), `points` (null tant que non calculé, moteur en P2).

**Clés étrangères composites** : question → concours `(contest_id, org_id)` ; question de match → match de **la compétition du concours** `(match_id, competition_id)` et `(contest_id, org_id, competition_id)` ; choix → question `(question_id, org_id)` ; participant → membre du même CSE `(org_id, user_id)` ; pronostic → question du même concours et du même CSE, participant du concours, choix de **la même question**. Un CSE ne peut donc jamais désigner une ligne d'un autre, même en écriture interne.

## 4. Sécurité (double verrou)

- **Droits** : `anon` n'a rien ; `authenticated` lit seulement ; aucune écriture directe pour personne (`service_role` compris en P1). Liste fermée des fonctions : `authenticated` → `pronos.save_prediction` et 3 aides RLS (`pronos_private.in_my_org`, `question_locked`, `question_lock_at`) ; `anon` et `service_role` → rien.
- **RLS** : ligne du CSE de l'appelant **et** PRONOS actif sur ce CSE (`module_enabled`) ; brouillons réservés aux admins du CSE ; super-admin : tout (comme le socle). Module suspendu ⇒ plus rien de visible, même ses propres pronostics.
- **Pronostics des autres** : invisibles avant le verrouillage (coup d'envoi, ou date de la question), **y compris pour l'admin du CSE** ; visibles ensuite (base des pourcentages « après le coup d'envoi »).
- **`pronos.save_prediction`** (seule écriture d'un salarié) : refuse sans CSE, module suspendu, question d'un autre CSE ou d'un brouillon (même message « Question introuvable. » : pas d'énumération), concours terminé, affiche inconnue, **après le coup d'envoi ou la date de verrouillage, match en cours, reporté ou annulé** (horloge du serveur), valeur d'un autre type, score hors 0–99, choix d'une autre question, participant exclu. Crée la participation au premier pronostic ; modifier = rappeler (les points sont remis à null).
- **Lectures applicatives** : quand les pages PRONOS liront ces tables, elles filtreront explicitement sur l'`org_id` du CSE résolu (règle du socle, `tests/unit/lectures-cse.test.ts`), car le super-admin voit tout par la RLS.

## 5. Impact

- **Isolation entre CSE** : aucune table du socle modifiée ; listes fermées du socle inchangées (contrôlé). Isolation du schéma `pronos` vérifiée table par table.
- **Migration de Kollex** : aucun impact (rien dans `platform` n'est modifié). Kollex reste en lecture seule.
- **hub-dev** (après validation seulement) : ajouter `pronos` aux schémas exposés (**Data API → Exposed schemas**, noté dans `docs/supabase-setup.md`), puis `npm run db:push:dev`.

## 6. Décisions ouvertes (choix provisoire codé entre parenthèses)

1. **Score retenu en phase finale** : temps réglementaire, ou score après prolongations (tirs au but exclus) ? (rien de codé : à trancher avant le moteur P2 ; recommandation : temps réglementaire, plus simple à expliquer et identique pour tous les matchs.)
2. **Inscription au concours** : implicite au premier pronostic (codé), ou explicite avec acceptation du règlement (preuve d'acceptation, recommandé par prudence juridique) ?
3. **Membre retiré du CSE** : ses pronostics et sa place au classement sont supprimés (codé, cohérent avec le RGPD), ou gardés anonymisés jusqu'à la fin du concours ?
4. **Valeur fixe des questions libres** : 1 point (codé) ou 3 ?
5. **Qui administre PRONOS** : tout admin du CSE (codé), ou un rôle « animateur » à ajouter au socle ?
6. **Super-admin** : il voit les pronostics avant le coup d'envoi (comme tout le socle). À garder ?

## 7. Tests

- **pgTAP** `supabase/tests/60_pronos.test.sql` : **72 contrôles** (schémas, tables, RLS partout, droits et fonctions en liste fermée, clés composites, isolation A/B table par table, brouillons, catalogue, écritures directes refusées, verrouillage, visibilité avant/après coup d'envoi, suspension du module). Total : 654 contrôles, tous verts en local (`supabase test db`).
- **Contre-épreuve** : politique des pronostics sans condition de verrouillage et `question_locked` qui répond toujours « non » ⇒ 7 contrôles échouent ; base remise en état ⇒ tous verts.
- `npm run lint` (dont schémas exposés : `platform, pronos`), types, tests unitaires (92) et `npm run build` : verts.

## 8. Vérification manuelle (Lucas)

1. Sur la pull request, onglet **Checks** : les 3 tâches de la CI (lint/build, base, navigateur) sont vertes.
2. Dans **Files changed**, ouvrir `supabase/tests/60_pronos.test.sql` : chaque contrôle est une phrase en français (« membre A : pronostic d'un collègue invisible avant le coup d'envoi »…).
3. Facultatif, en local (Docker) : `npm run test:db` → « Result: PASS », puis `psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "\dt pronos.*"` liste les 9 tables.

## 9. Suite

- **P2** : moteur de calcul des points (barème, coefficients de phase, écart de buts, 1-1 par défaut, départage, recalcul idempotent et journalisé) et table de classement mise en cache, avec cas de test pgTAP.
- **P3** : fonctions admin (créer un concours depuis le catalogue, questions libres, résolution, annulation, exclusion) ; **P4** : écrans salarié (accueil « à faire », saisie − / +) ; puis API sportive, rappels (socle notifications), lots et règlement.
