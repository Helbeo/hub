# Plan — T5a : invitations et adhésion, côté base

> Réponse à `docs/phases/demande-t5a.md`. Plan validé par Lucas le 04/12/2026, avec les réponses enregistrées dans la demande (journal, limitation avant connexion, heure glissante).

## Statut : terminé (04/12/2026)

- Migration `20261204000004_invitations.sql` appliquée sur hub-dev.
- CI verte (lint, types, build, pgTAP, Playwright) sur le commit de la migration et des tests.
- 346 contrôles pgTAP (153 nouveaux dans `25_invitations`).

## Ce que fait la tâche

Une migration `supabase/migrations/20261204000004_invitations.sql`, des tests pgTAP, la documentation. Aucun code applicatif (T5b).

Les trois voies d'entrée de Kollex, adresse vérifiée obligatoire dans tous les cas :

1. **code d'invitation** à usage unique (éventuellement réservé à une adresse) ;
2. **invitation nominative** à l'adresse du compte (sans code à saisir) ;
3. **domaine** de l'adresse présent dans `organizations.email_domains`.

## Contenu de la migration

### 1. `platform.audit_log` (journal)

Colonnes de Kollex : `id`, `org_id` (null = action plateforme), `actor_id` (→ `auth.users`, `set null`), `action`, `details` (objet JSON), `created_at`. Index `(org_id, created_at desc)` et `(actor_id)`.

- **Écriture** : uniquement par `platform_private.audit(org, action, details)`, appelée par les fonctions `security definer` (exécutable par aucun rôle de l'API). Aucune écriture directe, pour personne.
- **Lecture** : admins de leur CSE (`select` pour `authenticated` + politique RLS).
- **Minimisation (RGPD)** : pour une invitation, `details = {"invitation_id": …}` seulement ; jamais l'adresse ni le code. Vérifié par un test.
- Actions journalisées : `create_invitation`, `revoke_invitation` (comme Kollex ; une seconde révocation, sans effet, n'est pas journalisée).

### 2. `platform.invitations`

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
- Clés étrangères composites `(used_by, org_id)` et `(created_by, org_id)` → `memberships (user_id, org_id)`, `on delete set null (colonne)` : une invitation ne désigne que des membres de **son** CSE.
- Index : `(org_id)`, `(email) where used_at is null` (Kollex), et ceux des deux clés étrangères.
- **RLS** : politique `select` pour les admins de leur CSE ; `select` seul pour `authenticated` ; rien pour `anon` ni `service_role` ; aucune écriture directe.

### 3. Règle d'entrée unique : `platform_private.join_right(org, email, code)`

Écrite une seule fois et appelée par `join_org` **et** `can_join` : elles sont d'accord par construction (et un test le vérifie sur 24 cas). Interne : exécutable par aucun rôle de l'API. Renvoie `invitation_id` (verrouillée `for update`) et `via` : `invitation`, `email_domain`, `invalid_code` ou `not_allowed`. Conditions de Kollex (migrations 25 et 32) :

- avec code : même CSE, code égal (casse et espaces ignorés), non utilisé, non révoqué, non expiré, adresse vide ou égale ; **un code saisi exclut les autres voies** (code faux = refus même si le domaine est autorisé, comme Kollex) ;
- sans code : invitation nominative valide (la plus ancienne), sinon domaine autorisé.

### 4. `platform.join_org(p_display_name text, p_subdomain text, p_code text default null) → jsonb`

`security definer`, `search_path = ''`, `EXECUTE` pour `authenticated` seulement.

| Cas | Résultat |
|---|---|
| non connecté | erreur 42501 « Connectez-vous d'abord. » |
| sous-domaine inconnu | erreur « CSE introuvable. » |
| déjà membre de ce CSE | `{"status": "member", "role": …}` (idempotent, rien ne change) |
| membre d'un autre CSE | erreur 42501 « Ce compte appartient déjà à un autre CSE. » |
| adresse non vérifiée | erreur 42501 « Votre adresse e-mail n'est pas vérifiée. » |
| 10 codes erronés dans l'heure glissante | erreur « Trop de codes erronés. Réessayez dans une heure. » |
| code invalide, expiré, révoqué, utilisé, d'un autre CSE, réservé à une autre adresse | `{"status": "invalid_code"}` (pas d'erreur, pour que l'essai raté soit enregistré : Kollex S-05) |
| ni invitation ni domaine | erreur « Votre adresse ne permet pas de rejoindre ce CSE. Demandez un code d'invitation à votre CSE. » |
| nom affiché invalide | erreur 23514 « Nom affiché invalide : 1 à 60 caractères, sans retour à la ligne ni caractère de contrôle. » |
| accepté | adhésion `member`, invitation marquée `used_at`/`used_by` ; `{"status": "joined", "role": "member", "via": "invitation" \| "email_domain"}` |

- **Nom affiché** : celui saisi (espaces retirés aux extrémités), validé par la contrainte existante de `memberships` ; vide ou `null` → partie locale de l'adresse mise en forme comme Kollex (`marie.dupont` → « Marie Dupont »).
- **Codes erronés** : table interne `platform_private.join_code_failures`. **Blocage pour une heure glissante**, pas définitif : 11e essai refusé, accepté de nouveau une heure après (test avec horloge simulée : les essais enregistrés sont reculés de 30 puis 61 minutes). Le blocage ne vise que les essais **avec code**. Lignes de plus de 24 h purgées à chaque nouvel essai raté.
- **Concurrence** : même code utilisé par deux comptes au même instant → le verrou fait attendre le second, qui obtient `invalid_code`. Deux appels simultanés du même compte → le second répond `member`.

### 5. `platform.create_invitation(p_email text default null, p_expires_at timestamptz default null)` et `platform.revoke_invitation(p_id uuid)`

`security definer`, `search_path = ''`, `EXECUTE` pour `authenticated` seulement. Reprises de Kollex (migration 25) :

- « Action réservée aux admins du CSE. » (42501) pour un membre, un super-admin sans CSE, un compte sans CSE ; tout se passe dans le CSE de l'appelant (aucun paramètre `org_id`) ;
- création : 14 jours par défaut ; « La date d'expiration doit être dans le futur. » ; « Une invitation ne peut pas durer plus d'un an. » ; adresse normalisée, « Adresse e-mail invalide. » ; code toujours généré ; renvoie `id`, `code`, `email`, `expires_at` ;
- révocation : « Invitation introuvable. » (aussi pour une invitation d'un autre CSE : rien n'est révélé) ; « Cette invitation a déjà été utilisée : elle ne peut plus être révoquée. » ; révoquer deux fois est sans effet ;
- **code** (`platform_private.new_invitation_code()`, Kollex migration 33) : 8 caractères tirés par `extensions.gen_random_bytes`, sans biais, alphabet sans caractère ambigu, format `XXXX-XXXX`, unique.

### 6. Fonctions du serveur (`service_role` uniquement)

- **`platform_private.can_join(p_subdomain, p_email, p_code default null) → boolean`** : vrai exactement quand `join_org` accepterait (`joined` ou `member`) un compte **vérifié** ayant cette adresse. Compte existant membre de ce CSE → vrai ; d'un autre CSE → faux ; sinon `join_right`. Ne consomme rien, n'enregistre rien. La vérification de l'adresse se fera par la connexion elle-même.
- **`platform_private.record_join_attempt(p_ip_hash, p_subdomain, p_window default '1 hour') → integer`** : prépare la limite d'avant connexion de T5b, **en base** (Vercel = plusieurs instances). Enregistre l'essai dans `platform_private.join_attempts (ip_hash, subdomain, created_at)` et renvoie le nombre d'essais de cette empreinte sur ce sous-domaine dans la fenêtre (24 h au plus), celui-ci compris. Purge les lignes de plus de 24 h à chaque appel. L'empreinte doit faire 64 caractères hexadécimaux (HMAC-SHA-256 calculé par le serveur avec une clé secrète, en T5b) : une IP en clair est refusée. **Seuil et branchement : T5b.**

**Droits de `service_role`** (premier usage, strict nécessaire) : `USAGE` sur `platform_private` + `EXECUTE` sur ces deux fonctions. Aucune table, aucune autre fonction (test : liste fermée). Pas les `grant … on all tables/functions` de Kollex (migrations 18-19).

### 7. Tables internes de `platform_private`

`join_code_failures` et `join_attempts` : clé primaire technique, RLS activé avec une politique explicite « personne » (`using (false)`), aucun droit pour aucun rôle de l'API. La politique explicite écrit l'intention et évite l'alerte 0008 « RLS sans politique », qui porte aussi sur les schémas non exposés.

### 8. Advisors : liste des exceptions 0028/0029

| Fonction | Rôles | Rôle de la fonction | Depuis |
|---|---|---|---|
| `platform.get_org_public(text)` | `anon`, `authenticated` | lecture publique : nom, sous-domaine, identité visuelle | T3 |
| `platform.join_org(text, text, text)` | `authenticated` | rejoindre un CSE (adhésion de l'appelant uniquement) | T5a |
| `platform.create_invitation(text, timestamptz)` | `authenticated` | admin : créer une invitation dans son CSE | T5a |
| `platform.revoke_invitation(uuid)` | `authenticated` | admin : révoquer une invitation de son CSE | T5a |

Toutes les écritures passent par des fonctions `security definer` (règle de `CLAUDE.md`) : ces trois RPC sont donc voulues. Elles ne donnent que 0029 (pas `anon`). Contrôlé par `20_org_public` : liste exacte pour 0028/0029, et `get_org_public` seule pour 0028.

**Advisor (splinter) en local**, schéma exposé `platform` : exactement ces 5 alertes (0028 ×1, 0029 ×4), aucune autre.

## Écarts avec Kollex (pour la migration de Kollex)

- `invitations` : pas de colonne `display_name` (ajoutée dans Kollex par l'import CSV, migration 31 : à reprendre avec l'import) ; le super-admin ne lit pas les invitations (Kollex : oui).
- `audit_log` : mêmes colonnes ; `details` doit être un objet JSON (contrainte ajoutée) ; lecture par les admins de leur CSE seulement (Kollex : aussi le super-admin) ; `details` des invitations sans adresse ni date d'expiration (Kollex : `email`, `expires_at`). Les lignes de Kollex qui contiennent des adresses devront être nettoyées lors de la migration.
- `join_code_failures` : `public` → `platform_private`, avec une clé primaire `id`.
- `join_org` : paramètre `p_display_name` en tête ; rôle `member` au lieu de `player` ; nom par défaut « Membre » (Kollex : « Joueur ») si la partie locale est vide ; essais ratés purgés après 24 h ; horloge `now()` (Kollex : `app_now()`, horloge simulable des tests du jeu).
- `create_invitation` : ordre des paramètres inversé (`p_email, p_expires_at`) ; appels par nom de paramètre, sans effet pour l'application.
- `_me_admin`, `_audit`, `_new_invitation_code` (`public`) → contrôles `current_org_id()`/`is_org_admin()`, `platform_private.audit`, `platform_private.new_invitation_code` ; codes déjà distribués conservés tels quels.
- Nouveau, sans équivalent dans Kollex : `can_join`, `record_join_attempt`, `join_attempts`.

## Décisions ouvertes

- **Durée de conservation du journal (`audit_log`)** : à décider (RGPD) ; ensuite, purge automatique.
- **Purge planifiée** : `join_code_failures` et `join_attempts` sont purgées à chaque nouvel essai. Sans aucun essai pendant plusieurs jours, de vieilles lignes restent jusqu'au suivant. Une tâche pg_cron quotidienne (`platform_*`) réglerait ce point, avec celle du journal.
- **Seuil d'essais avant connexion** et branchement dans le formulaire : T5b.

## Tests

- **`25_invitations` (nouveau, 153 contrôles)** :
  - création : format et unicité du code, 14 jours par défaut, date passée, plus d'un an, adresse invalide ou normalisée ; révocation, révocation idempotente, invitation inconnue ou d'un autre CSE introuvable ; invitation utilisée non révocable ;
  - journal : 8 créations, 2 révocations, auteur = l'admin, `details` = `invitation_id` seulement, aucune adresse ni code ;
  - membre non admin : ne crée pas, ne révoque pas, ne lit ni invitations ni journal ; admin B : ne voit ni ne révoque celles de A ; super-admin, compte sans CSE, visiteur, serveur : refusés ;
  - `can_join`, `record_join_attempt` : `anon` et `authenticated` refusés, `service_role` autorisé ; `join_right`, `new_invitation_code`, `audit` : aucun rôle de l'API ; le serveur ne lit aucune table directement ;
  - **concordance sur 24 cas** : pour chacun, résultat attendu de `join_org` (appelée puis annulée) **et** `can_join` identique (code valide, en minuscules avec espaces, inconnu, expiré, révoqué, utilisé, d'un autre CSE, réservé à une autre adresse ou à la sienne ; invitation nominative valide, d'un autre CSE, expirée, révoquée, adresse en majuscules ; domaine autorisé, d'un autre CSE, avec code faux ; déjà membre, avec ou sans code ; membre d'un autre CSE ; CSE inconnu ; sous-domaine en majuscules) ; rien consommé par ces essais ; `can_join` sans compte, adresse vide ou `null`, appelée deux fois sans rien consommer ;
  - adhésion réelle par les trois voies ; nom saisi, vide (« Nomme », « Marie Dupont », « Jean Martin »), 60 caractères accepté, 61 ou retour à la ligne refusés ; double et triple appel idempotents ; second CSE refusé ; un code ne sert qu'une fois ; adresse non vérifiée refusée (domaine et code valide) ; membre de B refusé sur A, même avec un code valide (non consommé) ;
  - **heure glissante** : 10 codes faux, 11e refusé même avec un code valide, toujours refusé 30 min plus tard, sans code le blocage ne s'applique pas, accepté 61 min après ; purge après 24 h ;
  - `record_join_attempt` : comptage par empreinte et sous-domaine (normalisé), IP en clair refusée, fenêtre de plus de 24 h refusée, fenêtres d'1 h et de 3 h, purge après 24 h.
- **Mis à jour** : `01_schema` (tables de `platform` et `platform_private`, fonctions de `platform_private`, `USAGE` de `service_role`) ; `10_isolation` (une invitation et une ligne de journal par CSE dans le jeu d'essai ; `invitations` et `audit_log` dans le contrôle d'isolation : rien vu d'un autre CSE, visibles des seuls admins ; tentatives d'écriture directe ; toutes les fonctions `security definer` à `search_path` vide ; listes fermées des fonctions de `anon`, `authenticated` et `service_role`) ; `20_org_public` (liste 0028/0029).
- **Preuve que les tests détectent une erreur** (en local, puis base remise à zéro) : `can_join` remplacée par « toujours vrai » → échecs sur les cas de concordance et « sous-domaine null » ; contrôle de l'empreinte retiré → échec du test « IP en clair ».
- Total : 346 contrôles pgTAP.

## Application sur hub-dev (04/12/2026)

- CI verte, puis `npm run db:push:dev` : essai à blanc (`Jamais envoyés : supabase/seed.sql` ; 3 migrations déjà appliquées, 1 à appliquer), puis migration appliquée. Avant l'envoi, la cible a été vérifiée en lecture seule (migrations du HUB, aucune table dans `public`).
- Vérifié en lecture seule : 4 migrations ; 0 CSE, 0 invitation, 0 ligne de journal ; RLS activé sur toutes les tables de `platform` et `platform_private` ; fonctions exécutables : `anon` → `get_org_public` ; `authenticated` → `get_org_public`, `join_org`, `create_invitation`, `revoke_invitation` et les 3 fonctions d'identité ; `service_role` → `can_join`, `record_join_attempt` ; aucune écriture directe pour aucun des trois rôles, aucune lecture de table pour `anon` et `service_role`.
- **Advisors de sécurité** : exactement les 5 exceptions listées (0028 sur `get_org_public` ; 0029 sur `get_org_public`, `join_org`, `create_invitation`, `revoke_invitation`).
- **Advisors de performance** : 10 alertes INFO « unused_index » sur les index des nouvelles tables. Attendues sur une base vide (aucune requête encore) : elles disparaîtront à l'usage ; les retirer ferait apparaître « unindexed_foreign_keys ». À revoir après T5b.
- Note : `db:push:dev` depuis l'environnement de Claude demande `NODE_USE_ENV_PROXY=1` (le `fetch` de Node ne passe pas par le proxy sans elle).

## Impact

- **Isolation entre CSE** : `invitations` et `audit_log` portent `org_id`, RLS en double verrou, clés étrangères composites pour les invitations, et elles sont couvertes par le test d'isolation général. Les fonctions d'admin n'agissent que dans le CSE de l'appelant ; `join_org` ne crée que l'adhésion de l'appelant ; `can_join` et `record_join_attempt` ne sont pas joignables depuis le navigateur.
- **Migration de Kollex** : voir « Écarts avec Kollex ».

## Vérification manuelle

Aucun écran dans cette tâche (5b) : on vérifie la CI, la base et l'API.

### 1. Tests dans la CI

GitHub → `Helbeo/hub` → **Actions** → dernière exécution « CI » → tâche **Tests de la base (pgTAP, RLS)** → étape **Tests pgTAP**. Attendu : `25_invitations.test.sql .. ok`, `All tests successful`, `Tests=346`. Les lignes `cas 1 … cas 24 — can_join d'accord avec join_org` sont la preuve de la concordance ; « une heure passée : code valide accepté » celle de l'heure glissante.

### 2. Tableau de bord hub-dev

1. **Table Editor**, schéma `platform` : les tables `invitations` et `audit_log` existent, avec la mention RLS activé (pas de badge « RLS disabled »).
2. **Advisors → Security Advisor** : 5 avertissements, tous sur `get_org_public`, `join_org`, `create_invitation`, `revoke_invitation` (exceptions voulues, tableau ci-dessus). Rien d'autre.
3. **Advisors → Performance Advisor** : seulement des « Unused Index » (INFO), attendus sur une base vide.

### 3. L'API refuse ce qui doit l'être (navigateur)

Remplacer `xxxx` par l'identifiant du projet et `CLE` par la clé `sb_publishable_…` :

- `https://xxxx.supabase.co/rest/v1/invitations?apikey=CLE` → erreur « permission denied for table invitations » (un visiteur ne lit pas les invitations) ;
- `https://xxxx.supabase.co/rest/v1/audit_log?apikey=CLE` → erreur « permission denied for table audit_log » ;
- `https://xxxx.supabase.co/rest/v1/rpc/can_join?p_subdomain=x&p_email=y&apikey=CLE` → erreur « Could not find the function » (`can_join` est dans un schéma non exposé : impossible à appeler depuis un navigateur).
