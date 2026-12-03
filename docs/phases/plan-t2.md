# Plan — T2 : organisations, membres, isolation

> Réponse à `docs/phases/demande-t2.md`. Plan validé par Lucas le 03/12/2026, avec les décisions ci-dessous.

## Statut : terminé (03/12/2026)

- Migration `20261203000002_platform_identity.sql` : `platform.organizations`, `entities`, `memberships`, `platform_admins` ; schéma `platform_private` et ses 3 fonctions d'identité ; droits et politiques RLS.
- Tests pgTAP : `10_isolation` (cloisonnement, écritures, fonctions, contraintes) et `01_schema` mis à jour — 144 tests au total.
- Contrôle `scripts/check-exposed-schemas.mjs`, lancé par `npm run lint`.

## Décisions

- **Annuaire** : un membre voit tous les membres de son CSE, admins compris (la règle Kollex « un admin ne joue pas » reste propre au jeu).
- **Audit Kollex repris** :
  - `last_seen_at` illisible directement (O-06) : `SELECT` accordé colonne par colonne sur `memberships`, sans `last_seen_at`. Même un admin passera par une fonction dédiée (plus tard, comme `get_members()` dans Kollex).
  - `display_name` : 1 à 60 caractères, ni vide ni caractère de contrôle (S-04).
- **service_role** : aucun droit en T2 ; ajouté avec le premier script serveur (test : `writable_tables('service_role')` vide).
- **Aucune écriture directe** : ni INSERT, ni UPDATE, ni DELETE pour anon et authenticated, super-admin compris. Les écritures passeront par des fonctions `security definer` en T5.
- **Règle des schémas de fonctions** (aussi dans `CLAUDE.md`) :
  - fonctions d'aide RLS (`current_org_id`, `is_org_admin`, `is_platform_admin`…) → **`platform_private`**, schéma **jamais exposé** par l'API. `authenticated` y a seulement USAGE et EXECUTE sur ces fonctions, pour que les politiques RLS fonctionnent. Aucun appel `/rest/v1/rpc` possible, donc aucune alerte advisor 0029 ;
  - fonctions appelées par l'application (RPC, ex. futur `join_org`) → **`platform`**. L'alerte advisor 0028/0029 (« security definer function executable ») y sera une **exception voulue**, documentée dans le plan de la tâche qui crée la fonction.
- **Vérification « platform_private non exposé »** : un test SQL ne peut pas lire `config.toml`. Le contrôle est donc `scripts/check-exposed-schemas.mjs`, lancé par `npm run lint` (donc dans la CI) : échec si `[api] schemas` ou `extra_search_path` contient `public` ou un schéma `*_private`, ou si `platform` n'est pas exposé. Sur hub-dev, voir `docs/supabase-setup.md` (réglage manuel).
- **pg_graphql désactivé** : l'extension n'est installée ni en local ni sur hub-dev. Si elle l'était, l'advisor 0027 signalerait chaque table lisible par `authenticated` (donc toutes les tables du socle). Le HUB n'utilise pas GraphQL : elle reste désactivée (test `01_schema`).
- **Index sans alerte advisor** : sur une base neuve, un index jamais utilisé est signalé (`unused_index`), sauf s'il est unique ; une clé étrangère sans index aussi (`unindexed_foreign_keys`). Donc :
  - `memberships` : `unique (org_id, user_id)` au lieu de `unique (user_id, org_id)` demandé — même contrainte (même ensemble de colonnes, utilisable par les futures clés étrangères composites `(user_id, org_id)`), mais l'index couvre aussi la clé étrangère vers `organizations` ;
  - `memberships` : `unique (entity_id, org_id, user_id)` couvre la clé étrangère composite vers `entities` (toujours vrai puisque `user_id` est unique) ;
  - `entities` : `unique (org_id, name)` couvre la clé étrangère vers `organizations`.
- Politiques écrites « `(select fonction())` » (advisor `auth_rls_initplan`).

## Correspondance Kollex → HUB (pour la future migration de Kollex)

| Kollex (`public`) | HUB | Règle de migration |
|---|---|---|
| `organizations.id`, `name`, `subdomain`, `email_domains`, `created_at` | `platform.organizations` (mêmes colonnes) | copie directe |
| `organizations.settings` | `platform.organizations.settings` (défaut `{}`) | copie, **sauf** `trades_enabled` |
| `organizations.settings.trades_enabled` | réglages du module Kollex | ⚠️ déplacé (réglage du jeu ; futurs `org_modules` ou schéma `kollek`) ; défaut Kollex `{"trades_enabled": false}` |
| `organizations.plan` | — | non repris (tarification non décidée) |
| `organizations.launched_at` | schéma `kollek` (ou réglages du module) | ⚠️ déplacé : propre au jeu |
| — | `platform.organizations.branding` | `{}` par défaut |
| `entities.*` | `platform.entities.*` | copie directe (mêmes contraintes) |
| `profiles.id` | `platform.memberships.user_id` | ⚠️ renommé : `id → user_id` (même valeur : id du compte `auth.users`) |
| `profiles.org_id`, `entity_id`, `display_name`, `avatar_url`, `last_seen_at`, `created_at` | `platform.memberships.*` (mêmes noms) | copie directe |
| `profiles.role` = `player` | `memberships.role` = `member` | ⚠️ valeur traduite |
| `profiles.role` = `admin` | `memberships.role` = `admin` | identique (le rôle par module viendra avec `org_modules`) |
| `profiles.streak_days`, `last_login_day` | schéma `kollek` | ⚠️ restent propres au jeu |
| `profiles` : `unique (id, org_id)` | `memberships` : `unique (org_id, user_id)` | même ensemble de colonnes ; les clés étrangères composites `(x, org_id) → profiles (id, org_id)` deviennent `→ platform.memberships (user_id, org_id)` |
| `platform_admins.*` | `platform.platform_admins.*` | copie directe |
| `public.current_org_id()` | `platform_private.current_org_id()` | ⚠️ lit `platform.memberships` |
| `public.is_org_admin()` | `platform_private.is_org_admin()` | ⚠️ lit `platform.memberships` |
| `public.is_platform_admin()` | `platform_private.is_platform_admin()` | lit `platform.platform_admins` |
| trigger `profiles_org_immutable` | trigger `memberships_org_immutable` | même règle, même message |
| `admin_player_links` (migration 9) | — | propre au jeu (« un admin ne joue pas ») |

Divergences signalées (règle de `CLAUDE.md`) : `id → user_id`, `player → member`, `settings` par défaut `{}` au lieu de `{"trades_enabled": …}`, ordre des colonnes de la contrainte unique (sans effet).

## Tests

- `supabase/tests/fixtures/platform.psql` : outils repris de Kollex (`tests.login_as`, `tables_with_rows_of`, `writable_tables`…) adaptés au schéma `platform`, et jeu d'essai : CSE A et B (1 entité, 2 membres, 1 admin chacun), 1 super-admin sans CSE, 1 compte sans CSE.
- `10_isolation` (121 tests) : jeu d'essai complet ; aucune ligne de B pour un membre ou un admin de A (et inversement), sur chaque table ; rien pour anon ni pour un compte sans CSE ; super-admin : tout ; annuaire complet et `last_seen_at` illisible ; valeurs des 3 fonctions pour membre, admin, super-admin, compte sans CSE, anon ; liste fermée des droits et fonctions appelables ; 14 écritures directes refusées pour un membre, un admin et le super-admin, et rien n'a changé ; changement de CSE refusé même hors RLS ; contraintes reprises de Kollex.
- Essai de sabotage (local) : politique `memberships_select` ouverte à tous → 8 tests échouent (fuite A ↔ B, annuaire). Restaurée : tout repasse.
- Advisor (splinter) lancé en local avec les schémas exposés de hub-dev : aucune alerte ; une table sans RLS ajoutée puis annulée est bien signalée.

## Application sur hub-dev (03/12/2026)

- Réglage manuel Data API fait par Lucas (T1). Vérifié avec la clé publishable : l'API refuse `public` (« Invalid schema: public ») et accepte `platform`.
- CI verte, puis `npm run db:push:dev` : essai à blanc (1 migration à appliquer), puis `20261203000002_platform_identity` appliquée.
- Vérifié en lecture seule : les 4 tables de `platform` ont RLS ; seules `current_org_id`, `is_org_admin` et `is_platform_admin` sont exécutables par `authenticated`, aucune fonction par `anon` ; `anon` n'a pas accès à `platform_private` ; `last_seen_at` illisible par `authenticated`.
- Par l'API, sans connexion : `platform.organizations` refusée (« permission denied for schema platform ») ; `platform_private` refusé (« Invalid schema: platform_private ») ; aucune fonction RPC dans `platform`.
- Advisors Supabase **sécurité et performance : aucune alerte**.
