# Plan — K1 : schéma du module Kollex dans le HUB

Statut : **plan validé par Lucas le 13/12/2026 (questions 1 et 2) ; migration 36 (renumérotée : la 35 est essais_code) et tests écrits sur la même branche, en attente de relecture (PR)**. Rien sur hub-dev avant fusion.

Demande : [demande-k1.md](demande-k1.md). Plan d'ensemble (K0 à K9) : https://claude.ai/artifact/9t2N545tsaWBhJt5YHgVd8

## 1. Principe

Kollex devient un module comme PRONOS ou JARGO. Aucune authentification, aucun CSE, aucun membre, aucune invitation ni aucun journal propres à Kollex : tout vient du socle `platform`. Deux schémas : `kollex` (exposé à l'API, lecture sous RLS) et `kollex_private` (jamais exposé). `org_id` sur toute table de CSE, RLS en double verrou avec `platform_private.module_enabled('kollex')`, clés étrangères composites, aucune écriture directe : tout passera par les fonctions `security definer` de K2.

Source : les 42 migrations de `Helbeo/kollek` (6 453 lignes) et la base kollek-dev, lues le 13/12/2026 (35 tables, 100 fonctions, 58 règles RLS, 25 déclencheurs, 1 vue).

## 2. Correspondance des tables

### 2.1 Tables Kollex remplacées par le socle (8, non recréées)

| Kollex (`public`) | HUB | Note |
|---|---|---|
| organizations | `platform.organizations` | mêmes colonnes (`name`, `subdomain`, `email_domains`, `settings`). `plan` (toujours « standard ») abandonné ; `launched_at` et `settings.trades_enabled` → `kollex.org_state` |
| profiles | `platform.memberships` + `kollex.players` | `id`→`user_id`, `org_id`, `role`, `entity_id`, `display_name`, `avatar_url`, `last_seen_at` : identiques. Rôle `player` → `member`. `streak_days`, `last_login_day` → `kollex.players` |
| entities | `platform.entities` | identique |
| invitations, join_code_failures | `platform.invitations`, `platform.invitation_uses`, `platform_private.join_code_failures` | **divergence** : Kollex importe des invitations avec `display_name` (CSV) ; le HUB n'a pas cette colonne. Traité en K5 (import CSV) |
| platform_admins | `platform.platform_admins` | identique |
| audit_log | `platform.audit_log` (`platform_private.audit`) | actions préfixées `kollex.` |
| admin_player_links | — | supprimée : l'admin joue avec son propre compte (décision du 13/12) |

### 2.2 Tables recréées dans `kollex` / `kollex_private` (27 + 2 nouvelles)

| Table | Schéma | Contenu commun (`org_id` vide) ? | Lecture |
|---|---|---|---|
| rarities | kollex | oui (5 raretés, taux) | tout membre d'un CSE qui a le module |
| quests | kollex | oui (3 quêtes) | idem |
| cards | kollex | catalogue (`org_id` vide) + cartes du CSE | catalogue publié ou retiré + cartes validées ou retirées de son CSE (règle Kollex : une carte retirée reste dans les collections) ; brouillons : admin |
| sets | kollex | non | son CSE |
| card_exclusions | kollex | non | son CSE |
| generations, credit_ledger | kollex | non | admin de son CSE |
| card_instances, instance_history | kollex | non | collection : tout le CSE ; historique : joueurs concernés + admin (règle Kollex) |
| pack_openings, pack_cards | kollex | non | règles Kollex (pioche miracle : paquets des collègues des dernières 24 h) |
| pack_grants | kollex | non | les siens ; admin : son CSE |
| **pity_counters** | **kollex_private** | non | personne (rattrapage caché, règle Kollex) |
| gold_tickets, gold_ticket_wins | kollex | non | règles Kollex (stock et chance jamais visibles des joueurs) |
| miracle_offers, miracle_picks | kollex | non | les siens |
| trades | kollex | non | les échanges où l'on est partie ; admin : son CSE |
| quest_progress, token_ledger, bonus_points, first_acquisitions | kollex | non | les siens ; classement par fonction (K2) |
| badges | kollex | oui (badges de la plateforme) + badges du CSE | badges secrets : contenu caché tant que non obtenu (règle Kollex) |
| user_badges | kollex | non | tout le CSE (profil public) |
| notifications | kollex | non | les siennes seulement, super-admin compris (le HUB n'a pas encore de notifications communes) |
| feedback | kollex | non | l'auteur ; admin de son CSE ; super-admin |
| **game_config** | **kollex_private** | oui (11 réglages) | personne en direct ; les valeurs utiles aux écrans passent par une fonction (K2). Kollex cachait déjà `gold_ticket_rate` |
| **players** (nouvelle) | kollex | non | `org_id`, `user_id`, `streak_days`, `last_login_day` ; tout le CSE |
| **org_state** (nouvelle) | kollex | non | `org_id` (clé), `launched_at` (définitif, déclencheur repris de Kollex), `trades_enabled` ; son CSE |

Vue `drawable_cards` : recréée dans `kollex_private` (`security_invoker`), utilisée seulement par le tirage.

### 2.3 Clés étrangères

- Tout lien vers `profiles (id, org_id)` devient `(org_id, user_id) → platform.memberships (org_id, user_id)`.
- Départ d'un salarié (`remove_member` du HUB, ou suppression du compte) : **mêmes effets qu'aujourd'hui dans Kollex** (règle validée « compte et cartes supprimés ») : `on delete cascade` pour ce qui lui appartient (exemplaires, paquets, quêtes, jetons, badges, notifications, points), `set null` pour les traces partagées (historique des exemplaires, échanges, auteur d'une carte ou d'un ticket d'or, gagnant d'un lot). C'est différent de JARGO (parties gardées anonymes) : confirmé par Lucas le 13/12 (question 1).
- Suppression d'un client : tout part par la cascade depuis `platform.organizations` ; le pont `KOLLEX_SECRET_KEY` sera retiré en K6.
- Liens vers `auth.users` (`created_by` de cartes) : gardés, `on delete set null`.
- Liens entre tables de Kollex (paquet ↔ paquet bonus, contenu d'un paquet ↔ exemplaire ou ticket d'or, gain ↔ paquet, pioche ↔ paquet ou exemplaire, historique ↔ échange) : simples dans Kollex, **composites `(id, org_id)`** dans le HUB, pour que la base refuse tout mélange entre CSE.

### 2.4 Déclencheurs

Repris : contrôle des taux des raretés (total 100 %), garde des cartes (catalogue en lecture seule pour les CSE, carte figée après validation), exclusion réservée au catalogue, même CSE pour carte et exemplaire / pioche / paquet / génération / première acquisition, même CSE pour badge obtenu, lancement définitif.
Reporté en K2 : arrivée d'une carte (premières acquisitions, rareté complétée), car il appelle des fonctions de jeu (`_check_rarity_completion`) écrites en K2.
Supprimés : `require_player` (13 tables : l'admin joue), `profiles_org_immutable` et `profiles_role_change` (gérés par le socle), `admin_player_links_roles`.

## 3. Droits et sécurité

- `anon` : rien. `service_role` : rien en direct (comme JARGO).
- `authenticated` : `select` sur les tables de `kollex` seulement, sous RLS ; aucune écriture directe pour personne, super-admin compris (Kollex permettait au super-admin d'écrire directement dans `cards`, `rarities`, `quests`, `sets`, `badges`, `game_config` : remplacé par des fonctions en K2).
- Aides RLS dans `kollex_private` (USAGE + EXECUTE pour `authenticated`, liste fermée de 7) : `in_my_org(org_id)`, `is_admin_of(org_id)`, `is_mine(org_id, user_id)`, `can_play()` (contenu commun), `is_my_pack(pack)`, `won_ticket(lot)`, `has_badge(badge)`. Visibilité soumise à `platform_private.module_enabled('kollex')` : module suspendu ou non activé → plus rien de visible, pas même les raretés ou le catalogue.
- Super-admin : voit tous les CSE par la RLS (comme le socle) ; toute lecture applicative filtrera sur l'`org_id` du CSE résolu (`tests/unit/lectures-cse.test.ts`).
- Exceptions advisor « security definer function executable » : seulement les aides RLS ci-dessus en K1 ; la liste des fonctions de jeu viendra avec K2.

## 4. Données de référence (dans la migration)

Raretés (codes `common`, `uncommon`, `rare`, `epic`, `legendary`, taux et barème 1/2/4/8/15), 3 quêtes, 4 badges de la plateforme, 11 réglages de `game_config` (dont `gold_ticket_rate` = 0,1 ; `active_player_days`, inutilisé, n'est pas repris), copiés de kollek-dev. **Le catalogue de cartes n'est pas dans la migration** : il est copié en K3 avec ses images.

## 5. Images (Storage)

- `kollex-catalogue` : bucket public (images du catalogue, deux tailles WebP comme aujourd'hui), lecture seule pour tous, écriture par le serveur seulement.
- `kollex-tickets-or` : bucket privé, chemin `<org_id>/…`, lecture par les membres du CSE, écriture par le serveur (fonctions admin en K2/K5).
- Créés en K1, remplis en K3.

## 6. Impact

- **Isolation entre CSE** : aucune donnée partagée hors contenu commun en lecture seule (raretés, quêtes, catalogue, badges de la plateforme). Testé dans les deux sens.
- **Socle** : aucune modification de `platform` ; `kollex` déjà au catalogue des modules. `supabase/config.toml` expose `kollex` ; **sur hub-dev, ajouter `kollex` aux schémas exposés avant `db:push:dev`**.
- **Kollex en ligne** : aucun effet sur kollex.fr ni kollek-dev (rien n'y est lu ni écrit en K1).
- Pas de tâche pg_cron en K1 (`kollex_expire_trades`, `kollex_close_gold_tickets` en K2, avec leurs fonctions).

## 7. Fichiers

- `supabase/migrations/20261231000036_kollex_schema.sql` : schémas, tables, contraintes, déclencheurs, RLS, droits, données de référence, buckets.
- `supabase/config.toml` : `kollex` dans les schémas exposés.
- `supabase/tests/90_kollex_schema.test.sql` : liste fermée des tables et des droits, RLS partout, clés composites, déclencheurs repris, isolation A/B (membre, admin, super-admin), module suspendu ou non activé, cascade au départ d'un membre et à la suppression d'un client.
- `tests/unit/lectures-cse.test.ts`, `scripts/check-exposed-schemas.mjs` : listes mises à jour si besoin.

## 8. Questions (Lucas)

1. **Départ d'un salarié** — décidé par Lucas le 13/12/2026 : on garde la règle Kollex (ses cartes, paquets, jetons et badges sont supprimés ; il disparaît du classement).
2. **Réglages cachés** — décidé par Lucas le 13/12/2026 : `game_config` passe en interne (aucun réglage lisible directement) ; les écrans liront ce qui leur faut par une fonction (K2).

## 9. Vérification manuelle (Lucas, après fusion)

1. Sur hub-dev : Data API → ajouter `kollex` aux schémas exposés, puis `npm run db:push:dev`.
2. Supabase → Table Editor → schéma `kollex` : les tables existent, `rarities` contient 5 lignes, `quests` 3, `badges` 4.
3. Storage : les buckets `kollex-catalogue` (public) et `kollex-tickets-or` (privé) existent, vides.
4. Rien ne change sur `demo-a.hub.bressia.fr` (la tuile Kollex ouvre toujours kollex.fr) ni sur kollex.fr.
