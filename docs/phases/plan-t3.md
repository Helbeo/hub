# Plan — T3 : résolution du CSE

> Réponse à `docs/phases/demande-t3.md`. Plan validé par Lucas le 03/12/2026, avec les décisions ci-dessous.

## Statut : terminé (03/12/2026)

- Migration `20261203000003_org_public.sql` : `platform.get_org_public(p_subdomain)`, `USAGE` sur `platform` pour `anon`.
- `src/lib/tenant.ts`, `src/lib/tenant-check.ts`, `src/lib/tenant-server.ts`, `src/lib/proxy-pages.ts`, `src/proxy.ts`, client Supabase serveur (`src/lib/supabase/`).
- Accueil : nom du CSE ; CSE inconnu ou absent : 404 « CSE introuvable » ; base injoignable : 503.
- `supabase/seed.sql` (local et CI uniquement) : `demo-a` et `demo-b`.
- `graphql_public` retiré des schémas exposés (`config.toml`, contrôle `check-exposed-schemas`).
- Tests : 25 unitaires (`node --test`, lancés à chaque build), 162 pgTAP, 8 Playwright. CI verte.

## Fonctionnement

1. Le proxy (`src/proxy.ts`) lit l'hôte (`x-forwarded-host`, sinon `host`), `?cse=` et le cookie `hub_cse`, et en déduit le sous-domaine du CSE (`resolveTenant`, `src/lib/tenant.ts`) :
   - **production** (`SUPABASE_ENV` absent ou autre que `dev`/`local`, ou `VERCEL_ENV=production`) : sous-domaine uniquement ; `?cse=` et cookie ignorés, cookie effacé ;
   - **dev / local** : sous-domaine, sinon `?cse=` (mémorisé dans le cookie), sinon le cookie ;
   - sous-domaines réservés (`www`, `app`, `api`, `admin`) et formats invalides : aucun CSE.
2. Il vérifie que le CSE existe (`src/lib/tenant-check.ts`) en appelant `platform.get_org_public` avec la clé publique (rôle `anon`), **avant** de répondre :
   - existe → la page est servie, avec l'en-tête interne `x-hub-cse` (toujours supprimé puis recalculé : impossible de le forcer depuis le navigateur) ;
   - inconnu, ou aucun CSE (domaine racine compris) → **404**, même page « CSE introuvable » dans les deux cas ;
   - base injoignable (erreur, délai de 3 s dépassé) → **503** ; jamais mis en cache.
3. Cache en mémoire de **60 s**, résultats positifs **et négatifs**, borné à 1 000 entrées (les plus anciennes sont retirées). Propre à chaque instance du serveur : un CSE créé ou supprimé est vu au plus 60 s plus tard.
4. Les pages lisent le CSE résolu (`getTenantSubdomain()`, `getTenantOrg()` mis en cache par requête avec `cache()`), elles ne le calculent jamais.
5. `robots.txt`, le manifeste PWA, les icônes et les fichiers de Next.js sont servis sans CSE (exclus du proxy).

## Décisions

- **Vrai 404 (option A)** : avec `cacheComponents`, une page envoie son ossature avec le statut 200 avant de connaître le CSE ; un `notFound()` dans la page donnerait un « 404 mou ». La vérification est donc faite dans le proxy.
  - Les pages 404 et 503 sont produites **par le proxy lui-même** (`src/lib/proxy-pages.ts`, HTML minimal sans script) : vérifié en local, `NextResponse.rewrite(…, { status: 404 })` vers une page de l'application garde le statut 200 (le statut d'une réécriture n'est pas repris par Next 16). Les en-têtes de sécurité de `next.config.ts` s'appliquent bien à ces réponses.
  - Filet de sécurité : si la page ne trouve pas le CSE (supprimé pendant les 60 s de cache), elle appelle `notFound()`.
- **Cache négatif** (demande de Lucas) : un balayage de sous-domaines ne frappe pas la base à chaque requête.
- **Cookie de choix (dev)** : mémorisé seulement si le CSE existe ; effacé s'il désigne un CSE inconnu.
- **`anon` reçoit `USAGE` sur `platform`** (refusé en T1) : indispensable pour appeler `get_org_public`. Aucune table ne lui est ouverte. Test `20_org_public` : `anon` peut exécuter **exactement** `get_org_public` et n'a aucun droit sur aucune table, vue, vue matérialisée, table étrangère ou séquence de `platform` (un essai dans le test prouve qu'une ouverture serait détectée).
- **`get_org_public`** : `security definer`, `stable`, `search_path = ''` ; renvoie `name`, `subdomain`, `branding` uniquement (ni `settings`, ni `email_domains`, ni `id`) ; sous-domaine normalisé (`lower(trim(…))`), égalité stricte (pas de joker). `EXECUTE` pour `anon` et `authenticated`.
- **Seed** : `supabase/seed.sql`, chargé par `supabase start` / `db reset` (local et CI). `db:push:dev` ne lit que `supabase/migrations/<numéro>_<nom>.sql` (filtre `scripts/lib/migrations.mjs`, testé) et affiche à l'essai à blanc les fichiers « jamais envoyés », dont `supabase/seed.sql`.
- **`graphql_public`** retiré de `[api] schemas` ; `check-exposed-schemas` le refuse désormais.
- **Non repris de Kollex** : identifiant de projet en dur, connexion par mot de passe, bandeau dev, page d'accès, rafraîchissement de session (T4).
- **Tests unitaires** branchés dans le build comme Kollex (`npm run build` lance `npm run test:unit`) : un déploiement Vercel est refusé si l'un d'eux échoue.
- **Playwright** : le serveur de test tourne sur le port 3100 avec `ROOT_DOMAIN=localhost:3100` (`playwright.config.ts`) ; la vérification manuelle se fait sur `demo-a.localhost:3000`.

### Exception voulue aux advisors 0028 et 0029

L'advisor Supabase signale deux alertes sur `platform.get_org_public` :

- **0028** « Public Can Execute SECURITY DEFINER Function » (`anon`) ;
- **0029** « Signed-In Users Can Execute SECURITY DEFINER Function » (`authenticated`).

Elles sont **voulues** : la fonction est appelée par l'application, donc placée dans `platform` (règle de `CLAUDE.md`), et elle n'expose que des informations publiques, les mêmes pour les deux rôles. Garder `authenticated` évite qu'un appel avec le client de session (compte connecté) échoue plus tard.

**Règle** : les alertes 0028/0029 ne sont acceptées que pour les **fonctions de lecture publique listées nommément** ci-dessous. Toute autre fonction `security definer` de `platform` exécutable par `anon` ou `authenticated` doit être justifiée et ajoutée à cette liste par le plan de sa tâche.

| Fonction | Rôles | Données renvoyées | Depuis |
|---|---|---|---|
| `platform.get_org_public(text)` | `anon`, `authenticated` | `name`, `subdomain`, `branding` d'un CSE | T3 |

La règle est contrôlée par la CI : le test `20_org_public` vérifie que la liste des fonctions `security definer` de `platform` exécutables par `anon` ou `authenticated` est exactement celle du tableau.

## Décision ouverte (T4)

- **Emplacement de la connexion** : sur le domaine racine ou sur le sous-domaine du CSE ? À décider en T4. Rien n'est préparé en T3 : pour l'instant, le domaine racine sans CSE répond 404 « CSE introuvable », comme un CSE inconnu.

## Impact

- **Isolation entre CSE** : inchangée. `get_org_public` ne lit qu'une ligne de `organizations` par sous-domaine exact, et seulement trois colonnes publiques ; elle ne permet pas de lister les CSE. Choisir un CSE (sous-domaine, `?cse=`) ne donne aucun droit : les règles RLS de T2 restent le seul accès aux données.
- **Migration de Kollex** : `get_org_public` de Kollex renvoie `name`, `subdomain`, `launched` ; celle du HUB renvoie `name`, `subdomain`, `branding`. `launched` reste propre au jeu (comme `launched_at`, T2) : le module Kollex le lira dans son propre schéma. Noms d'en-tête et de cookie : `x-kollek-cse` / `kollek_cse` → `x-hub-cse` / `hub_cse` (les choix de CSE mémorisés dans Kollex en dev seront simplement perdus).

## Tests

- **Unitaires** (`tests/unit/`, `npm run test:unit`, lancés à chaque build) :
  - `tenant.test.ts` (15) : cas de Kollex hors mot de passe ; production vs dev (préversion, production Vercel sur la base de dev, variables absentes ou inconnues) ; `?cse=` vide, invalide ou réservé ; cookie invalide ; ports (`localhost:3000` ≠ `localhost:3100`) ; un seul niveau de sous-domaine ; l'en-tête forgé n'entre pas dans la résolution ;
  - `tenant-check.test.ts` (8) : existe, inconnu, base indisponible (jamais « inconnu »), cache positif et négatif de 60 s, panne jamais mise en cache, cache valide pendant une panne, taille bornée ;
  - `migrations.test.ts` (2) : `seed.sql` et les fichiers non numérotés ne sont jamais sélectionnés ; le dossier des migrations ne contient que des migrations numérotées.
- **pgTAP** :
  - `20_org_public` (nouveau) : `security definer`, `stable`, `search_path` vide, 3 colonnes ; anon obtient le nom, le sous-domaine et l'identité visuelle, sans `settings` ni `email_domains` ; inconnu, vide, `null`, `%` → aucune ligne ; normalisation ; liste fermée des droits de anon ; règle 0028/0029 ;
  - `01_schema` : `anon` a `USAGE` (seulement) sur `platform` ;
  - `10_isolation` : fonctions exécutables par anon et authenticated mises à jour ; comptages limités aux CSE du jeu d'essai (le seed local en ajoute).
- **Playwright** (`tests/e2e/`) : `demo-a` et `demo-b` par sous-domaine ; `?cse=demo-b` en local, puis gardé par le cookie ; `?cse=inconnu` → 404 sans cookie ; en-tête `x-hub-cse` forgé ignoré ; sous-domaine inconnu, domaine racine et `www` → même page 404, sans nom de CSE ; manifeste et `robots.txt` servis sans CSE.
- **Vérifié à la main en local** : 503 quand l'API locale est mise en pause (réponse après 3 s), puis 200 dès son retour.
- **Advisor (splinter) en local**, schémas exposés `platform` : exactement 0028 et 0029 sur `get_org_public`, aucune autre alerte (sécurité ni performance).

## Application sur hub-dev (03/12/2026)

- CI verte (lint, types, build avec tests unitaires, pgTAP, Playwright), puis `npm run db:push:dev` :
  - essai à blanc : `Jamais envoyés : supabase/seed.sql` ; 2 migrations déjà appliquées, 1 à appliquer (`20261203000003_org_public.sql`) ;
  - migration appliquée.
- Vérifié en lecture seule : 3 migrations enregistrées ; **0 CSE** sur hub-dev (le seed n'a pas été envoyé) ; dans `platform`, seule `get_org_public` est exécutable par `anon` et `authenticated` (`security definer`, `search_path` vide) ; `anon` a `USAGE` sur `platform`, pas `CREATE`, et aucun droit sur aucune table.
- Advisors Supabase : **sécurité : 2 alertes, exactement 0028 et 0029 sur `platform.get_org_public`** (exceptions voulues, voir plus haut) ; **performance : aucune alerte**.
- **Reste à faire par Lucas** (réglage manuel, `docs/supabase-setup.md`) : retirer `graphql_public` des schémas exposés de hub-dev (**Project Settings → Data API → Exposed schemas**), pour ne garder que `platform`.

## Vérification manuelle

### 1. hub-dev : schémas exposés (après le retrait de `graphql_public`)

1. Tableau de bord hub-dev → **Project Settings → Data API** : la liste **Exposed schemas** ne contient que `platform`. **Save**.
2. Dans le navigateur (remplacer `xxxx` par l'identifiant du projet et `CLE` par la clé `sb_publishable_…`) :
   - `https://xxxx.supabase.co/rest/v1/rpc/get_org_public?p_subdomain=demo-a&apikey=CLE` → `[]` (aucun CSE sur hub-dev : réponse vide, pas d'erreur) ;
   - `https://xxxx.supabase.co/rest/v1/organizations?apikey=CLE` → erreur « permission denied for table organizations » (anon ne lit aucune table).

### 2. En local : résolution du CSE (Docker Desktop lancé)

1. `git pull`, puis `npm ci`.
2. `npm run db:start` : base locale avec les CSE `demo-a` et `demo-b` (le seed est chargé automatiquement). À la fin, la commande affiche l'URL de l'API et la clé « Publishable ».
3. Créer `.env.local` avec : `SUPABASE_ENV=local`, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` (la clé publishable affichée), `ROOT_DOMAIN=localhost:3000`.
4. `npm run dev`, puis dans le navigateur (outils de développement ouverts, onglet **Réseau**, pour voir le statut) :

| Adresse | Attendu |
|---|---|
| `http://demo-a.localhost:3000` | « CSE Démo A », statut 200 |
| `http://demo-b.localhost:3000` | « CSE Démo B » |
| `http://localhost:3000/?cse=demo-b` | « CSE Démo B » (choix par paramètre, en local seulement) |
| puis `http://localhost:3000` | toujours « CSE Démo B » (le choix est gardé dans un cookie) |
| `http://localhost:3000/?cse=` | « CSE introuvable », statut 404 (choix oublié) |
| `http://inconnu.localhost:3000` | « CSE introuvable », statut **404**, aucun nom de CSE |
| `http://localhost:3000` (après la ligne précédente) | même page « CSE introuvable », 404 |
| `http://localhost:3000/robots.txt` | servi (200), même sans CSE |

5. Base indisponible : dans un terminal, `docker pause supabase_rest_hub`, puis ouvrir un CSE pas encore visité, par exemple `http://autre-cse.localhost:3000` → « Service momentanément indisponible », statut **503** (après environ 3 s). Puis `docker unpause supabase_rest_hub` : la page redevient « CSE introuvable » (404).
6. Arrêt : `npm run db:stop`.
