# Demande — T2 : organisations, membres, isolation (03/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 2 du HUB : organisations, membres, isolation. Lis CLAUDE.md, puis dans Helbeo/kollek (lecture seule) : supabase/migrations/20261118000001, 000002, 000009, 000010, 000015, 000020, et supabase/tests/10_isolation.test.sql.

Une migration, dans le schéma platform :

1. platform.organizations : mêmes colonnes, types et contraintes que public.organizations de Kollex (id, name, subdomain, email_domains, settings, created_at), plus branding jsonb not null default '{}' (objet). SANS plan ni launched_at : la tarification n'est pas décidée et launched_at est propre au jeu.
2. platform.entities : copie de public.entities de Kollex (unique (id, org_id)).
3. platform.memberships : user_id (PK, référence auth.users, on delete cascade : un compte = un CSE), org_id, role ('member' | 'admin', défaut 'member'), entity_id (FK composite (entity_id, org_id) comme Kollex), display_name, avatar_url, last_seen_at, created_at, unique (user_id, org_id), trigger qui interdit de changer de CSE. Pas de streak_days ni last_login_day : ils restent propres à Kollex.
4. platform.platform_admins : comme Kollex.
5. Fonctions current_org_id(), is_org_admin(), is_platform_admin() dans platform : security definer, stable, set search_path = '', noms qualifiés. EXECUTE accordé uniquement à authenticated.
6. RLS activé sur toutes les tables, en double verrou : GRANT minimaux (lecture seulement, aucune écriture pour anon/authenticated) + politiques. Un membre lit son organisation, ses entités et les membres de son CSE ; un super-admin lit tout ; personne n'écrit directement (les écritures viendront par fonctions security definer en T5).

Tests pgTAP (10_isolation, adapté de Kollex) : 2 CSE, 2 membres et 1 admin chacun, 1 super-admin. Prouve que A ne lit rien de B sur chaque table, qu'aucun INSERT/UPDATE/DELETE direct ne passe, qu'on ne peut pas changer de CSE, que anon ne voit rien et que les fonctions renvoient les bonnes valeurs.

Ajoute à docs/phases/plan-t2.md le tableau de correspondance Kollex → HUB (organizations, profiles → memberships, entities, platform_admins, valeurs de role) : il servira à la migration de Kollex.

Montre-moi le plan avant de coder. À la fin : CI verte, push de la migration sur hub-dev via db:push:dev, contrôle advisors sans alerte, procédure de vérification.

## Réponses de Lucas au plan

1. Annuaire : un membre voit tous les membres de son CSE, admins compris.
2. Audit Kollex : oui pour (a) last_seen_at fermé par GRANT colonne par colonne, et (b) contrainte display_name (pas vide, pas de caractère de contrôle, 1 à 60 caractères).
3. service_role : rien en T2, on l'ajoute avec le premier script serveur.
4. Advisors : option (b). Créer le schéma platform_private, non exposé par l'API, et y mettre current_org_id(), is_org_admin() et is_platform_admin() (security definer, stable, search_path = ''). Donner à authenticated USAGE sur platform_private et EXECUTE sur ces 3 fonctions seulement, pour que les politiques RLS fonctionnent. Ajouter à 01_schema un test qui vérifie que platform_private n'est pas dans les schémas exposés de config.toml (ou, à défaut, documenter la vérification). Règle à noter dans plan-t2.md et dans CLAUDE.md : fonctions d'aide RLS → platform_private ; fonctions appelées par l'app (RPC, ex. futur join_org) → platform, avec l'alerte advisor documentée comme exception voulue.

Ajouter au tableau de correspondance : fonctions public.current_org_id/is_org_admin/is_platform_admin → platform_private.*, et le cas organizations.settings.trades_enabled → réglages du module Kollex.
