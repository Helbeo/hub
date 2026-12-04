# Plan — T6a : modules par CSE et purges planifiées

> Réponse à `docs/phases/demande-t6a.md`. **En attente de validation** (questions en fin de document).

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
- **`platform.org_modules`** (`org_id` → organizations, `module` → modules.code, `enabled_at timestamptz not null default now()`, `settings jsonb not null default '{}'`, objet uniquement, clé primaire `(org_id, module)`).
  - RLS : lecture par les membres de leur CSE (et par les super-admins, comme les autres tables du socle).
  - `select` pour `authenticated`, aucune écriture.
- **`platform_private.module_enabled(p_module text) → boolean`** : vrai si le CSE de l'appelant (`current_org_id()`) a ce module.
  - `stable`, `security definer`, `search_path = ''` ;
  - `execute` pour `authenticated` (aide RLS, comme `current_org_id()`) ;
  - faux sans CSE ou pour un module inconnu.
- **`platform.set_org_module(p_subdomain, p_module, p_enabled) → boolean`** (état final) : `execute` pour `service_role` seul.
  - Erreurs : « CSE introuvable. », « Module inconnu. ».
  - Activer un module déjà actif ne change rien et n'est pas journalisé, de même pour désactiver un module déjà inactif.
  - Journal : `enable_module` / `disable_module {module}`, avec `org_id` du CSE et `actor_id` vide (action plateforme).
  - La liste fermée des fonctions réservées à `service_role` devient `can_join`, `record_join_attempt`, `set_org_module` (`20_org_public`). Ce n'est pas une alerte advisor : ni `anon` ni `authenticated` ne peuvent l'appeler.
  - Pas encore d'interface pour l'appeler : ce sera l'espace super-admin. En attendant, on l'appelle par une requête SQL dans l'éditeur Supabase. C'est un appel de fonction, pas une modification de schéma, mais **voir question 2**.
- **Pas de rôles par module** pour l'instant. Si PRONOS en a besoin (par exemple un « animateur » distinct de l'admin du CSE), ils seront ajoutés avec PRONOS, dans `org_modules.settings` ou dans une table dédiée.

### Purges (fonctions de `platform_private`, sans droit pour l'API)

Chaque fonction prend une date de référence `p_now timestamptz default now()` pour que pgTAP puisse simuler le passage du temps. Elle renvoie le nombre de lignes supprimées, et la tâche ne fait que l'appeler.

- **`purge_join_attempts(p_now)`** : `join_attempts` de plus de 24 h. `record_join_attempt` purge déjà au passage ; la tâche couvre les nuits sans essai.
- **`purge_unused_accounts(p_now)`** : comptes `auth.users` qui remplissent toutes ces conditions :
  - créés par le serveur (**voir question 1**) ;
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
- **Accueil** : pour une session « ok », une tuile par module activé (nom et lien `/pronos`), dans l'ordre du catalogue. Aucun bloc si aucun module. `kollex` n'a pas encore de page : sa tuile n'est affichée que si une page existe (liste `MODULES_DISPONIBLES = ["pronos"]` dans le code).
- **Statut HTTP** : même écart accepté qu'en T5c. Avec `cacheComponents`, un refus affiche « introuvable » avec `noindex`, mais le statut reste 200. Les tests vérifient l'absence de tout texte du module dans le HTML.

## 3. Seed local

`pronos` est activé sur demo-a seulement (dans `seed.sql`, et dans la fixture pgTAP pour les tests). Rien n'est envoyé sur hub-dev : `pronos` y sera activé par `set_org_module` quand vous le déciderez.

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

## Questions

1. **Comment reconnaître un « compte créé par le serveur » ?** Rien ne les marque aujourd'hui.
   - **A (recommandé)** : `createPendingAccount` ajoute un marqueur dans `app_metadata` (`hub_origine: "connexion"`), que seule la clé secrète peut écrire. La purge ne touche que les comptes marqués. Un compte créé à la main dans Supabase (un futur super-admin, par exemple) n'est jamais supprimé. Les comptes déjà créés sur hub-dev ne sont pas marqués, donc jamais purgés (nettoyage manuel si besoin).
   - **B** : pas de marqueur. Tout compte sans adhésion, jamais connecté, de plus de 7 jours et non super-admin est purgé. C'est plus simple, mais un compte préparé à la main pourrait disparaître.
2. **Activer un module sur hub-dev** : en attendant l'espace super-admin, `set_org_module` s'appelle par une requête SQL (`select platform.set_org_module('demo', 'pronos', true)`) dans l'éditeur Supabase. Est-ce acceptable au regard de la règle « jamais de modification manuelle dans l'interface Supabase » ? C'est une donnée, pas le schéma, et c'est journalisé. Sinon, je fournis un petit script `npm run module:dev -- <cse> <module> on|off`, qui vérifie la cible comme `db:push:dev`.
3. **Désactiver un module** : la demande ne prévoit pas de colonne d'état. Désactiver supprime donc la ligne et ses `settings`.
   - **A (recommandé, conforme à la demande)** : suppression ; les réglages repartent de zéro à la réactivation.
   - **B** : ajouter `disabled_at`, pour garder les réglages pendant une suspension commerciale.

Dès que tu valides, je code, je pousse sur `main`, puis je vérifie la CI, j'applique avec `db:push:dev`, je contrôle les advisors et les tâches pg_cron sur hub-dev, et je te donne la procédure de vérification.
