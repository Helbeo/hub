# Plan — T1 : scaffold du HUB

> Réponse à `docs/phases/demande-t1.md`. Plan validé par Lucas le 03/12/2026.

## Statut : terminé (03/12/2026)

Livré sur `main`, en un commit par étape :

1. Projet Next.js vide aux versions de Kollex + page d'accueil « HUB — socle ».
2. Garde-fous : contrôle « aucune clé secrète côté navigateur », cible hub-dev.
3. Supabase : `config.toml`, migration 1 (schéma `platform`, verrou de `public`), test pgTAP `01_schema` (19 tests).
4. CI (lint, types, build, pgTAP, Playwright) + test de fumée (2 tests).
5. Documentation (ce dossier, `docs/supabase-setup.md`, `README.md`).

## Décisions

- **Schémas exposés par l'API** : `platform` et `graphql_public` seulement ; `public` retiré de `schemas` et de `extra_search_path` (`extensions` conservé). Sur hub-dev, le même réglage se fait à la main (Data API → Exposed schemas) : exception tracée dans `docs/supabase-setup.md`, section « Réglages manuels du tableau de bord ».
- **Verrou de `public`** : celui de Kollex (migrations 10 et 15 : droits retirés sur les objets existants et futurs, fonctions non exécutables par défaut), **plus** le retrait de l'accès au schéma lui-même (`USAGE`) pour anon, authenticated et le pseudo-rôle PUBLIC. Vérifié en local : la CLI, pgTAP, Auth, Storage et l'API fonctionnent ; aucun repli nécessaire.
- **Accès à `platform`** : `USAGE` pour authenticated et service_role uniquement. Aucune table n'est ouverte par défaut ; les fonctions ne sont jamais exécutables par défaut (dans tous les schémas) ; chaque ouverture se fait par un GRANT explicite dans une migration.
- **anon n'a pas accès à `platform` — décision pour T3/T4** : quand la page de connexion aura besoin du branding du CSE avant connexion, on n'ouvrira pas la table `platform.organizations` à anon. On passera par une fonction `security definer` dédiée (par ex. `platform.public_branding(subdomain)`, `set search_path = ''`), qui ne renvoie que les champs publics, et dont seul le droit `EXECUTE` sera accordé à anon.
- **Branche** : `main` uniquement, un commit par modification.

## Fichiers repris de Kollex

| Fichier | Repris | Adaptation |
|---|---|---|
| `tsconfig.json`, `eslint.config.mjs`, `components.json`, `AGENTS.md`, `.gitignore`, `vercel.json`, `supabase/.gitignore` | tel quel | — |
| `package.json` / `package-lock.json` | adapté | nom `hub`, sans les dépendances et scripts métier ; versions résolues identiques à Kollex |
| `next.config.ts` | adapté | en-têtes de sécurité et CSP conservés ; sans les images du catalogue |
| `scripts/check-client-bundle.mjs` | adapté | sans les variables de la page d'accès |
| `scripts/lib/dev-guard.mjs`, `assert-dev-target.mjs`, `push-migrations-dev.mjs` | adapté | cible hub-dev ; identifiant dans `SUPABASE_PROJECT_REF` |
| `supabase/config.toml` | adapté | `project_id = "hub"`, schémas exposés, pas de seed |
| `.env.example` | adapté | variables du socle seulement |
| `.github/workflows/ci.yml`, `playwright.config.ts`, `tests/e2e/global-setup.ts` | adapté | sans tests unitaires ni démo |
| `docs/phases/README.md` | adapté | tableau des tâches T1… |

Non repris (propre au métier de Kollex) : `check-site-access`, `check-colors`, `check-prerender-dates`, tests unitaires, seed et démo, proxy, connexion, composants UI aux couleurs de Kollex.

## Compatibilité avec Kollex (future migration)

Aucune table en T1 : aucune divergence avec `organizations` et `profiles` de Kollex à ce stade.

## Tests

- pgTAP `supabase/tests/01_schema.test.sql` (19) : `platform` existe et est vide ; USAGE pour authenticated et service_role, rien pour anon ; `public` sans table, vue, séquence ni fonction, et fermé à anon, authenticated et PUBLIC ; toute table ou fonction créée plus tard dans `public` ou `platform` est fermée par défaut.
- Playwright `tests/e2e/01-accueil.spec.ts` (2) : page d'accueil « HUB — socle » avec CSP et `X-Robots-Tag`, manifeste PWA servi.
- Build : contrôle « aucune clé secrète côté navigateur ».

## Application sur hub-dev (03/12/2026)

- Cible identifiée avant l'envoi : base vide (aucune table dans `public`, pas de schéma `platform`), donc pas kollek-dev ; garde-fou `assert-dev-target` passé.
- `npm run db:push:dev` : migration `20261203000001_platform_schema` appliquée (essai à blanc d'abord). Dans l'environnement de Claude, Node passe par le proxy avec `NODE_USE_ENV_PROXY=1` (le proxy ajoute le jeton).
- Vérifié en lecture seule sur hub-dev : `platform` existe ; USAGE sur `platform` pour authenticated et service_role, pas pour anon ; aucun accès à `public` pour anon, authenticated et PUBLIC ; `public` vide.
- Advisors Supabase (sécurité et performance) : **aucune alerte**.
- **Résidu connu** : les droits par défaut de `supabase_admin` dans `public` (créés par Supabase) donnent encore les droits à anon et authenticated sur les objets que `supabase_admin` y créerait. `postgres` ne peut pas les retirer (il n'est pas membre de `supabase_admin`). C'est sans effet : ces rôles n'ont plus l'accès au schéma `public` lui-même, et rien n'y est créé. Kollex a le même résidu. Le schéma `platform` n'a aucun droit par défaut de `supabase_admin`.

## Points notés pour la suite

- Réglage manuel « Exposed schemas » sur hub-dev, à faire par Lucas (voir `docs/supabase-setup.md`).
- Icônes PNG du manifeste PWA à ajouter avec la direction artistique.
