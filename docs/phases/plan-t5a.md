# Plan — T5a : invitations et adhésion, côté base

> Réponse à `docs/phases/demande-t5a.md`. **Plan proposé, en attente de validation par Lucas.**

## Ce que fait la tâche

Une migration `supabase/migrations/20261204000004_invitations.sql`, des tests pgTAP, la documentation. Aucun code applicatif (T5b).

Les trois voies d'entrée de Kollex, adresse vérifiée obligatoire dans tous les cas :

1. **code d'invitation** à usage unique (éventuellement réservé à une adresse) ;
2. **invitation nominative** à l'adresse du compte (sans code à saisir) ;
3. **domaine** de l'adresse présent dans `organizations.email_domains`.

## Contenu de la migration

### 1. `platform.invitations`

| Colonne | Type | Kollex |
|---|---|---|
| `id` | `uuid` PK | identique |
| `org_id` | `uuid not null` → `organizations` (cascade) | identique |
| `email` | `text`, `check (email = lower(email))` | identique |
| `code` | `text unique` | identique |
| `expires_at`, `used_at`, `revoked_at` | `timestamptz` | identiques |
| `used_by`, `created_by` | `uuid` | identiques |
| `created_at` | `timestamptz not null default now()` | identique |

- `check (email is not null or code is not null)` (Kollex).
- Clés étrangères composites `(used_by, org_id)` et `(created_by, org_id)` → `memberships (user_id, org_id)`, `on delete set null (colonne)` (Kollex : vers `profiles (id, org_id)`) : une invitation ne peut désigner que des membres de **son** CSE.
- Index : `(org_id)`, `(email) where used_at is null` (Kollex), plus les index des deux clés étrangères (advisor « unindexed_foreign_keys »).
- **RLS** : une seule politique `select`, `org_id = current_org_id() and is_org_admin()`. GRANT `select` seul pour `authenticated` ; rien pour `anon` ; aucune écriture directe pour personne.
- **Différence avec Kollex** : le super-admin ne lit pas les invitations (demande : « admins de son CSE uniquement ») ; pas de colonne `display_name` (ajoutée dans Kollex par l'import CSV, migration 31 : à reprendre avec l'import). Les deux restent de simples ajouts pour la migration de Kollex.

### 2. Règle d'entrée unique : `platform_private.join_right(p_org, p_email, p_code)`

Pour que `join_org` et `can_join` soient **d'accord par construction**, la règle est écrite une seule fois, dans une fonction interne qui n'est exécutable par aucun rôle de l'API (appelée uniquement depuis les deux fonctions `security definer`). Elle renvoie l'invitation à consommer (verrouillée `for update`) et le résultat : `invitation`, `email_domain`, `invalid_code` ou `not_allowed`. Mêmes conditions que Kollex (migrations 25 et 32) :

- avec code : même CSE, `upper(code)` égal au code saisi (casse et espaces ignorés), non utilisé, non révoqué, non expiré, et `email` vide ou égal à l'adresse ;
- sans code : invitation nominative non utilisée, non révoquée, non expirée (la plus ancienne), sinon domaine autorisé.

### 3. `platform.join_org(p_display_name text, p_subdomain text, p_code text default null) → jsonb`

`security definer`, `search_path = ''`, `EXECUTE` pour `authenticated` seulement. Étapes et messages repris de Kollex (migration 32, état final) :

| Cas | Résultat |
|---|---|
| non connecté | erreur 42501 « Connectez-vous d'abord. » |
| sous-domaine inconnu | erreur « CSE introuvable. » |
| déjà membre de ce CSE | `{"status": "member", "role": …}` (idempotent, rien ne change) |
| membre d'un autre CSE | erreur 42501 « Ce compte appartient déjà à un autre CSE. » |
| adresse non vérifiée | erreur 42501 « Votre adresse e-mail n'est pas vérifiée. » |
| 10 codes erronés dans l'heure | erreur « Trop de codes erronés. Réessayez dans une heure. » |
| code invalide, expiré, révoqué, utilisé, d'un autre CSE, réservé à une autre adresse | `{"status": "invalid_code"}` (pas d'erreur, pour que l'essai raté soit enregistré : Kollex S-05) |
| ni invitation ni domaine | erreur « Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE. » |
| accepté | membership `member`, invitation marquée `used_at`/`used_by` ; `{"status": "joined", "role": "member", "via": "invitation" \| "email_domain"}` |

- **Nom affiché** : `btrim(p_display_name)` ; s'il est vide (ou `null`), partie locale de l'e-mail mise en forme comme Kollex (`marie.dupont` → « Marie Dupont », 60 caractères au plus). Validation par la contrainte existante de `memberships` ; une violation est traduite en erreur 23514 « Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne ni caractère de contrôle. » (le message brut de Postgres est en anglais).
- **Limite d'essais (Kollex S-05)** : table interne `platform_private.join_code_failures (user_id, created_at)`, RLS activé, aucun droit pour aucun rôle de l'API. Dans `platform_private` (jamais exposé) plutôt que `platform`.
- **Concurrence** : deux comptes qui utilisent le même code au même instant → le verrou `for update` fait attendre le second, qui obtient `invalid_code`. Deux appels du même compte → la clé primaire de `memberships` garantit une seule adhésion.
- **Différences avec Kollex** : paramètre `p_display_name` ajouté (en tête, comme demandé) ; rôle `member` au lieu de `player`.

### 4. `platform.create_invitation(p_email text default null, p_expires_at timestamptz default null) → jsonb` et `platform.revoke_invitation(p_id uuid) → jsonb`

`security definer`, `search_path = ''`, `EXECUTE` pour `authenticated` seulement. Reprises de Kollex (migration 25) :

- refus « Action réservée aux admins du CSE. » (42501) si l'appelant n'est pas admin de son CSE ; tout se passe dans **son** CSE (jamais de paramètre `org_id`) ;
- création : expiration par défaut 14 jours ; « La date d'expiration doit être dans le futur. » ; « Une invitation ne peut pas durer plus d'un an. » ; adresse normalisée (`lower(trim)`), « Adresse e-mail invalide. » ; code toujours généré ; renvoie `id`, `code`, `email`, `expires_at` ;
- révocation : « Invitation introuvable. » (y compris pour une invitation d'un autre CSE : rien n'est révélé) ; « Cette invitation a déjà été utilisée : elle ne peut plus être révoquée. » ; révoquer deux fois est sans effet ; renvoie `id`, `revoked_at`.
- **Code** (`platform_private.new_invitation_code()`, version de Kollex migration 33) : 8 caractères tirés par `extensions.gen_random_bytes` (sans biais), alphabet sans caractère ambigu `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, format `XXXX-XXXX`, unique. Exécutable par aucun rôle de l'API.
- **Ordre des paramètres** : inversé par rapport à Kollex (`p_expires_at, p_email`), comme demandé. Sans effet pour l'application (appels par nom de paramètre).

### 5. `platform_private.can_join(p_subdomain text, p_email text, p_code text default null) → boolean`

Pour le serveur (T5b), avant qu'un compte existe : « cette adresse a-t-elle le droit d'entrer ? ». `security definer`, `search_path = ''`. **Ne consomme rien** et n'enregistre aucun essai.

Définition : `can_join` répond **vrai exactement quand `join_org` accepterait** (`joined` ou `member`) un compte **vérifié** ayant cette adresse :

- CSE inconnu, adresse vide → faux ;
- un compte existe déjà avec cette adresse : membre de ce CSE → vrai ; membre d'un autre CSE → faux ;
- sinon : `join_right` (même fonction que `join_org`) → vrai pour `invitation` et `email_domain`.

La vérification de l'adresse n'est pas une entrée de `can_join` : elle sera faite par la connexion elle-même (code ou lien reçu à cette adresse).

**Droits** (premier usage de `service_role`, strict nécessaire) : `USAGE` sur `platform_private` + `EXECUTE` sur `can_join`. Rien d'autre : pas les `grant … on all tables/functions` de Kollex (migrations 18-19). `service_role` garde son `USAGE` sur `platform` (T1) et aucune table.

### 6. Advisors

`join_org`, `create_invitation`, `revoke_invitation` : `security definer`, exécutables par `authenticated` (pas `anon`) → l'advisor signalera **0029** sur chacune (pas 0028). Ce sont des RPC voulues (écritures uniquement par fonctions `security definer`, règle de `CLAUDE.md`). La liste nommée de `plan-t3.md` devient la **liste des exceptions 0028/0029** :

| Fonction | Rôles | Rôle de la fonction | Depuis |
|---|---|---|---|
| `platform.get_org_public(text)` | `anon`, `authenticated` | lecture publique : nom, sous-domaine, identité visuelle | T3 |
| `platform.join_org(text, text, text)` | `authenticated` | rejoindre un CSE (adhésion de l'appelant uniquement) | T5a |
| `platform.create_invitation(text, timestamptz)` | `authenticated` | admin : créer une invitation dans son CSE | T5a |
| `platform.revoke_invitation(uuid)` | `authenticated` | admin : révoquer une invitation de son CSE | T5a |

`can_join` (dans `platform_private`, non exposé, `service_role` seul) n'est pas signalée.

## Tests pgTAP

- **`25_invitations` (nouveau)**, sur le jeu d'essai (CSE a et b) plus des comptes vérifiés hors CSE :
  - chaque voie : code, code réservé à son adresse, invitation nominative sans code, domaine ; nom affiché fourni, vide (→ partie locale) ou invalide (→ refus) ; membership `member` dans le bon CSE ; invitation marquée utilisée par ce compte ;
  - refus : code expiré, révoqué, déjà utilisé, d'un autre CSE, réservé à une autre adresse, inconnu (`invalid_code`) ; invitation nominative expirée ou révoquée ; adresse non vérifiée ; domaine non autorisé ; CSE inconnu ; visiteur non connecté ; membre d'un autre CSE ; 11e code erroné dans l'heure ;
  - double appel → `member`, aucune ligne en plus ;
  - création/révocation : format et unicité du code, expiration par défaut et bornes, adresse normalisée ou refusée, révocation idempotente, invitation utilisée non révocable ;
  - membre non admin : ne crée pas, ne révoque pas, ne lit aucune invitation ; admin de A : ne voit pas celles de B, ne révoque pas celles de B (« introuvable ») ; personne n'écrit directement dans `invitations` ;
  - `can_join` : `anon` et `authenticated` refusés (42501) ; `service_role` peut ; **tableau de concordance** : pour chaque cas (au moins 15), `can_join` est comparé au résultat réel de `join_org` d'un compte vérifié de même adresse ; `can_join` ne consomme rien (appelée deux fois, toujours vrai ; invitation toujours non utilisée) ;
  - fonctions : `security definer`, `search_path` vide ; `join_right`, `new_invitation_code` exécutables par aucun rôle de l'API ; `service_role` exécute exactement `can_join`.
- **Mis à jour** : `01_schema` (tables de `platform` et `platform_private`, fonctions de `platform_private`) ; `10_isolation` (jeu d'essai avec une invitation par CSE, `invitations` dans les tables couvertes par l'isolation, tentatives d'écriture directe, listes fermées des fonctions de `anon`, `authenticated`, `service_role`) ; `20_org_public` (le contrôle 0028/0029 compare à la liste ci-dessus).

## Fin de tâche

`npm run lint`, `npm run build` ; CI verte (lint, build, pgTAP, Playwright) ; `npm run db:push:dev` (essai à blanc puis envoi) ; advisors de hub-dev (attendu : 0028 + 0029 sur `get_org_public`, 0029 sur les trois nouvelles fonctions, rien d'autre ; performance : aucune alerte) ; procédure de vérification manuelle dans ce plan.

## Impact

- **Isolation entre CSE** : `invitations` porte `org_id`, RLS en double verrou, clés étrangères composites ; les fonctions d'admin n'agissent que dans le CSE de l'appelant ; `join_org` ne crée que l'adhésion de l'appelant ; `can_join` n'est pas joignable depuis le navigateur.
- **Migration de Kollex** : `invitations` → `platform.invitations` colonne pour colonne (sans `display_name`, à ajouter avec l'import CSV) ; `join_code_failures` → `platform_private.join_code_failures`. Appels à adapter : `join_org` prend `p_display_name` et renvoie le rôle `member` ; codes déjà distribués conservés tels quels.

## Questions pour Lucas

1. **Journal (`audit_log`)** : Kollex journalise la création et la révocation d'invitations. `platform.audit_log` n'existe pas encore dans le HUB. Proposition : **la créer dans cette migration**, compatible avec Kollex (`org_id`, `actor_id`, `action`, `details`, `created_at`), lisible par les admins de son CSE, écrite seulement par les fonctions ; y journaliser `create_invitation` et `revoke_invitation` comme Kollex. Sinon : pas de journal en T5a, ajouté plus tard (et ces deux fonctions retouchées à ce moment).
2. **Anti-force brute pour `can_join`** : elle ne compte pas les essais (pas de compte à qui les rattacher). La limite pour le formulaire d'avant connexion sera donc à faire en T5b (côté serveur). D'accord ?
