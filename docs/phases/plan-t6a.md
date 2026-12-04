# Plan — T6a : modules par CSE et purges planifiées

> Réponse à `docs/phases/demande-t6a.md`. Plan validé par Lucas le 04/12/2026 (réponses enregistrées dans la demande).

## Statut : terminé (04/12/2026)

## 0. Vérifications préalables

- **Droit de supprimer dans `auth.users`** : vérifié sur hub-dev (requête en lecture seule) et en local.
  - Le rôle `postgres` n'est pas superutilisateur, mais il a le droit `DELETE` sur `auth.users` (table possédée par `supabase_auth_admin`).
  - Une tâche pg_cron s'exécute sous le rôle qui l'a programmée : ici `postgres`, celui qui applique les migrations. La fonction de purge est `security definer` (propriétaire `postgres`), donc elle a ce droit.
  - La suppression en SQL est la méthode documentée par Supabase. Les tables liées suivent :
    - supprimées : `identities`, `sessions`, jetons, `memberships`, `join_code_failures`, `org_removals` ;
    - mises à null : `audit_log.actor_id`.
  - Un test pgTAP vérifie que `postgres` garde ce droit : si Supabase le retirait un jour, la CI le signalerait.
  - **Aucune alternative n'est donc nécessaire.** Pour mémoire, l'alternative aurait été une route serveur appelée par Vercel Cron, avec `auth.admin.deleteUser`.
- **pg_cron** : version 1.6.4, disponible sur hub-dev et en local. Pas encore installée ; Kollex l'installe par migration (`create extension if not exists pg_cron`), de même ici.
- **Kollex** : pas de catalogue de modules (Kollex *est* le module). Aucune colonne existante à aligner. Les tâches pg_cron de Kollex s'appellent `kollek-*` ; dans le HUB, le préfixe est `platform_*`, puis `kollek_*` lors de la migration (à renommer à ce moment-là).

## 1. Migration `20261207000007_modules_purges.sql`

### Catalogue et activation

- **`platform.modules`** (`code text primary key`, `name text not null`, `created_at`), avec les lignes `('pronos', 'PRONOS')` et `('kollex', 'Kollex')`.
  - `select` pour `authenticated`, aucun droit d'écriture.
  - RLS : lecture pour tout compte connecté.
  - Le format du code est contrôlé : `^[a-z][a-z0-9_]{1,30}$`, utilisable tel quel dans le préfixe des tâches et le nom d'un schéma.
- **`platform.org_modules`** (`org_id` → organizations, `module` → modules.code, `enabled_at timestamptz not null default now()` (première activation), `disabled_at timestamptz` (suspension, réponse 3), `settings jsonb not null default '{}'`, objet uniquement, clé primaire `(org_id, module)`).
  - RLS : lecture par les membres de leur CSE (et par les super-admins, comme les autres tables du socle).
  - `select` pour `authenticated`, aucune écriture.
- **`platform_private.module_enabled(p_module text) → boolean`** : vrai si le CSE de l'appelant (`current_org_id()`) a ce module, **non suspendu**.
  - `stable`, `security definer`, `search_path = ''` ;
  - `execute` pour `authenticated` (aide RLS, comme `current_org_id()`) ;
  - faux sans CSE ou pour un module inconnu.
- **`platform.set_org_module(p_subdomain, p_module, p_enabled) → boolean`** (état final) : `execute` pour `service_role` seul.
  - Verrou du CSE (deux appels simultanés passent l'un après l'autre).
  - Erreurs : « CSE introuvable. », « Module inconnu. », « État invalide : on ou off. ».
  - **on** : crée la ligne (journal `enable_module`) ou, si elle est suspendue, remet `disabled_at` à null (journal `resume_module`). `enabled_at` garde la date de la première activation.
  - **off** : **suspension** (réponse 3) : remplit `disabled_at` (journal `suspend_module`) ; la ligne et ses réglages sont gardés.
  - Demander l'état déjà en place ne change rien et n'est pas journalisé.
  - Journal : `{module}` seulement, avec `org_id` du CSE et `actor_id` vide (action plateforme).
  - La liste fermée des fonctions réservées à `service_role` devient `can_join`, `record_join_attempt`, `set_org_module` (`20_org_public`, `10_isolation`). Ce n'est pas une alerte advisor : ni `anon` ni `authenticated` ne peuvent l'appeler.
  - En attendant l'espace super-admin : **`npm run module:dev -- <sous-domaine> <module> on|off`** (réponse 2).
    - Même garde-fou de cible que `db:push:dev`.
    - Arguments vérifiés avant tout envoi (format du sous-domaine et du module, `on`/`off`).
    - Appel de `set_org_module` par l'API d'administration Supabase, sous le propriétaire de la fonction ; journalisé comme tout appel.
    - Le script de démo de T6b le réutilisera.
- **Décision ouverte : effacement définitif des données d'un module.** Une suspension ne supprime rien. L'effacement définitif (ligne `org_modules`, réglages, données du schéma du module pour ce CSE) sera une action séparée, à concevoir plus tard (avec PRONOS, quand il aura des données).
- **Pas de rôles par module** pour l'instant. Si PRONOS en a besoin (par exemple un « animateur » distinct de l'admin du CSE), ils seront ajoutés avec PRONOS, dans `org_modules.settings` ou dans une table dédiée.

### Purges (fonctions de `platform_private`, sans droit pour l'API)

Chaque fonction prend une date de référence `p_now timestamptz default now()` pour que pgTAP puisse simuler le passage du temps. Elle renvoie le nombre de lignes supprimées, et la tâche ne fait que l'appeler.

- **`purge_join_attempts(p_now)`** : `join_attempts` de plus de 24 h. `record_join_attempt` purge déjà au passage ; la tâche couvre les nuits sans essai.
- **`purge_unused_accounts(p_now)`** : comptes `auth.users` qui remplissent toutes ces conditions :
  - créés par le serveur : marque `app_metadata.created_by = 'hub_join'`, posée par `createPendingAccount` (réponse 1). La marque est dans `app_metadata`, que seule la clé secrète peut écrire, jamais dans `user_metadata`, modifiable par l'utilisateur lui-même. Un compte créé à la main dans Supabase, ou avant T6a, n'est donc jamais purgé ;
  - sans adhésion ;
  - jamais connectés (`last_sign_in_at is null`) ;
  - créés depuis plus de 7 jours ;
  - pas super-admin.

  Un membre retiré du CSE (T5d) s'est connecté au moins une fois : il n'est jamais purgé par cette règle. Journal : une ligne `purge_unused_accounts {count}` (aucun identifiant de compte supprimé), seulement si `count > 0`.
- **`purge_audit_log(p_now)`** : lignes de `audit_log` de plus de 12 mois.

### Tâches pg_cron

| Tâche | Heure (UTC) | Heure de Paris |
|---|---|---|
| `platform_purge_join_attempts` | 01:10 | 02:10 en hiver, 03:10 en été |
| `platform_purge_unused_accounts` | 01:20 | 02:20 / 03:20 |
| `platform_purge_audit_log` | 01:30 | 02:30 / 03:30 |

pg_cron sur Supabase compte en UTC : un horaire fixe en UTC tombe toujours en pleine nuit à Paris, avec un décalage d'une heure entre l'hiver et l'été. `cron.schedule` remplace une tâche du même nom : la migration peut être rejouée sans doublon (comme Kollex).

## 2. Application

- **`src/lib/modules.ts`** :
  - `getModuleSession(code)` : session « ok » et module activé pour le CSE, lu sous RLS dans `org_modules` ;
  - `exigerModule(code)` (le `requireModule` de la demande, nommé en français comme `exigerAdmin`) : sinon `notFound()`, sans redirection ;
  - `modulesActifs()` pour l'accueil.
- **`src/app/(modules)/pronos/`** :
  - `layout.tsx` et `page.tsx` appellent `exigerModule("pronos")`. Toute action future appellera `getModuleSession` en premier ;
  - la page affiche « PRONOS — bientôt disponible » ;
  - pas de métadonnées propres au module (même règle que `/admin`).
- **Test unitaire** : il parcourt `src/app/(modules)/<module>/`.
  - Chaque `page`/`layout` doit appeler `exigerModule("<module>")` avec **son** code. Chaque fichier d'actions doit appeler `getModuleSession("<module>")` au début de chaque fonction exportée.
  - Tout autre type de fichier (route d'API, métadonnées) est refusé.
  - Preuve : je retirerai la garde d'une page pour vérifier que le test échoue.
- **Accueil** : pour une session « ok », une tuile par module actif et non suspendu (nom et lien `/pronos`), dans l'ordre du catalogue. Aucun bloc si aucun module. `kollex` n'a pas encore de page : sa tuile n'est affichée que si une page existe (liste `MODULES_DISPONIBLES = ["pronos"]` dans le code).
- **Statut HTTP** : même écart accepté qu'en T5c. Avec `cacheComponents`, un refus affiche « introuvable » avec `noindex`, mais le statut reste 200. Les tests vérifient l'absence de tout texte du module dans le HTML.

## 3. Seed local

`pronos` est activé sur demo-a seulement, par `set_org_module` dans `seed.sql` (journalisé comme sur hub-dev).
- Fixture pgTAP : `pronos` actif sur a, `kollex` suspendu sur b.
- Rien n'est envoyé sur hub-dev : `pronos` y sera activé par `npm run module:dev` quand vous le déciderez.

## 4. Tests

- **pgTAP** (`40_modules_purges.test.sql`) :
  - catalogue (2 modules, aucune écriture possible) ;
  - isolation de `org_modules` : un membre de demo-b ne voit pas les modules de demo-a, aucune écriture directe pour `anon` ni `authenticated` ;
  - `set_org_module` : refusé à `anon` et `authenticated`, accepté pour `service_role`, idempotent, journalisé, erreurs CSE ou module inconnu ;
  - `module_enabled` : vrai pour un membre de demo-a, faux pour demo-b, sans CSE et `anon` ;
  - les 3 purges avec dates simulées (juste avant et juste après chaque limite ; compte connecté, compte avec adhésion, super-admin, compte non marqué : conservés) ;
  - les 3 tâches pg_cron existent avec leur horaire et leur commande ;
  - `postgres` peut supprimer dans `auth.users`.
- **Mises à jour** :
  - `01_schema` (tables) ;
  - `10_isolation` (tables par CSE et liste des fonctions `authenticated`, avec `module_enabled`) ;
  - `20_org_public` (`set_org_module` dans les fonctions réservées à `service_role`).
- **Playwright** (`07-modules.spec.ts`) :
  - membre de demo-a : tuile « PRONOS », clic, page « PRONOS — bientôt disponible » ;
  - membre de demo-b : aucune tuile ; `/pronos` « introuvable » sans aucun texte du module dans le HTML ;
  - visiteur non connecté sur demo-a : « introuvable » ;
  - capture `12-accueil-modules`.

## 5. Impact

- **Isolation entre CSE** :
  - `org_modules` porte `org_id`, se lit seulement dans son CSE et ne s'écrit que par le serveur ;
  - `module_enabled` ne regarde que le CSE de l'appelant ;
  - la garde applicative refuse aussi les sessions d'un autre CSE (session pas « ok »).
- **Migration de Kollex** : aucune table de Kollex n'est concernée. Lors de la migration, chaque CSE Kollex recevra une ligne `org_modules (org_id, 'kollex')`, et les tâches `kollek-*` deviendront `kollek_*`.
- **RGPD** : les purges réduisent ce qui est conservé (essais, comptes jamais utilisés, journal de plus d'un an).

## Tests réalisés et preuves

- **pgTAP** : 519 contrôles, dont 70 dans `40_modules_purges`.
  - Suspension et réactivation : réglages gardés, `module_enabled` faux pendant la suspension.
  - Journal : `enable_module`, `suspend_module`, `resume_module`, rien pour un appel sans effet.
  - Purge des comptes : un compte marqué est purgé ; jamais un compte non marqué, un super-admin, un compte dont la marque est dans `user_metadata`, un membre, un compte connecté ou un compte de moins de 7 jours.
  - Les 3 tâches pg_cron existent, sous `postgres`.
- **Unitaires** : 72, dont :
  - règles des tuiles ;
  - garde des modules (chaque layout, page et action, avec **son** code) ;
  - marque `hub_join` à la création de compte, et aucune dans `user_metadata` ;
  - arguments de `module:dev` et garde-fou avant toute requête.
- **Playwright** : 34, dont `07-modules`.
  - Tuile et page sur demo-a.
  - Refus avec page « introuvable », `noindex` et aucun texte du module dans le HTML : membre de demo-b, visiteur, compte sans CSE, membre d'un autre CSE dont les cookies sont recopiés.
  - Aucune tuile pour un visiteur.
  - Capture `12-accueil-modules`.
- **Les 8 comptes créés par le vrai parcours des tests e2e portent `created_by = hub_join`**, les 5 comptes du seed non.
- **Preuves par la casse** (non commitées) :
  - condition de marque retirée de la purge, puis condition de suspension retirée de `module_enabled` → 6 contrôles pgTAP échouent ;
  - garde retirée de la page `/pronos`, ou mauvais code de module dans le layout → le test unitaire échoue ;
  - garde ouverte à tout membre → le test Playwright de refus échoue.
- **Advisor local (splinter)** : exactement les 6 exceptions déjà connues, rien de nouveau.

## Application sur hub-dev

- CI verte sur `d856450` (lint, types, build, unitaires 72, pgTAP 519, Playwright 34).
- Essai à blanc puis `db:push:dev` (cible vérifiée : hub-dev) : `20261207000007_modules_purges.sql` appliquée.
- **Tâches pg_cron présentes sur hub-dev**, actives, sous `postgres` :
  - `platform_purge_join_attempts` (`10 1 * * *`) ;
  - `platform_purge_unused_accounts` (`20 1 * * *`) ;
  - `platform_purge_audit_log` (`30 1 * * *`).
- Advisors de hub-dev :
  - sécurité : les 6 exceptions voulues, rien de nouveau ;
  - performance : 16 INFO « index inutilisé » (base vide), dont `org_modules_module_idx`.
- Droits vérifiés en lecture seule :
  - RLS active sur `modules` et `org_modules` ;
  - `set_org_module` : `service_role` seul (ni `anon` ni `authenticated`) ;
  - `module_enabled` : `authenticated` ;
  - aucune écriture directe dans `org_modules`, aucune lecture pour `anon` ;
  - purges inaccessibles à l'API ;
  - `postgres` peut supprimer dans `auth.users`.
- `npm run module:dev -- cse-inexistant-t6a pronos on` sur hub-dev : cible vérifiée, puis « CSE introuvable. ». Rien de modifié (0 ligne `org_modules`, 0 ligne de journal).
- hub-dev n'a **encore aucun CSE** : PRONOS y sera activé après la création d'un CSE (script de démo, T6b).

## Vérification manuelle

1. **Capture de la CI** (Actions → dernier passage → artefact `captures-ecrans`) : `12-accueil-modules`, l'accueil de demo-a avec la tuile PRONOS.
2. **En local** (`npm run db:reset`, `npm run dev`, Mailpit sur http://127.0.0.1:54324) :
   - `membre@demo-a.test` sur http://demo-a.localhost:3000 : tuile « PRONOS » → page « PRONOS — bientôt disponible » ;
   - `membre@demo-b.test` sur http://demo-b.localhost:3000 : aucune tuile ; http://demo-b.localhost:3000/pronos → « Page introuvable » ;
   - fenêtre privée, sans connexion : http://demo-a.localhost:3000/pronos → « Page introuvable ».
3. **Suspension en local** : dans un terminal, lance la commande ci-dessous, puis recharge l'accueil de demo-a : la tuile disparaît et `/pronos` est introuvable. Remplace `false` par `true` pour réactiver : la tuile revient.

   ```bash
   psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "select platform.set_org_module('demo-a', 'pronos', false)"
   ```
4. **Tâches pg_cron sur hub-dev** : Supabase → *Integrations* → *Cron* (ou *Database* → *Cron Jobs*) : les 3 tâches `platform_purge_*`, actives, tous les jours entre 01:10 et 01:30 (UTC).
