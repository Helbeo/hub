# Demande — T1 : scaffold du HUB (03/12/2026)

> Demande de Lucas, enregistrée telle quelle.

Tâche 1 du HUB : scaffold. Lis CLAUDE.md. Puis lis dans Helbeo/kollek (lecture seule, n'y écris jamais) : package.json, tsconfig.json, next.config.ts, eslint.config.mjs, components.json, AGENTS.md, .gitignore, .env.example, supabase/config.toml, .github/workflows/ci.yml, scripts/ (check-client-bundle, check-site-access, assert-dev-target, push-migrations-dev) et docs/phases/README.md.

Objectif : un projet vide mais aux standards de Kollex.

1. Next.js 16.4.6, React 19.3.1, Tailwind 4.3.3, base-ui, shadcn, motion, mêmes versions et réglages que Kollex, sans rien de métier.
2. Supabase : config.toml adapté (project_id "hub", Postgres 17). Première migration : schéma `platform` vide, REVOKE sur `public` pour anon/authenticated, GRANT USAGE explicites sur `platform`.
3. Test pgTAP 01_schema : le schéma platform existe et public n'expose rien.
4. CI copiée de Kollex (lint, types, build, pgTAP, Playwright avec un test de fumée sur la page d'accueil).
5. Garde-fous repris de Kollex : contrôle « aucune clé secrète dans le bundle client », `assert-dev-target` pointé sur hub-dev (ref en variable d'environnement).
6. docs/phases/README.md et docs/phases/demande-t1.md (cette demande).
7. Page d'accueil "HUB — socle".

Pas de tables, pas d'auth, pas de proxy à ce stade. Montre-moi d'abord le plan et la liste des fichiers Kollex que tu reprends tels quels ou que tu adaptes. À la fin : commit sur main, push, CI verte, et dis-moi comment vérifier.

## Réponses de Lucas au plan

1. Schémas exposés : uniquement `platform` + `graphql_public` dans config.toml ; retirer `public` de `extra_search_path`, garder `extensions`. Pour hub-dev, section « Réglages manuels du tableau de bord » dans `docs/supabase-setup.md` (Data API → Exposed schemas) : exception assumée à la règle « tout par migration », tracée.
2. anon sans accès à `platform` : oui. Le branding avant connexion passera par une fonction security definer dédiée (ex. `platform.public_branding(subdomain)`) accordée à anon, pas par la table. À noter dans plan-t1.md comme décision pour T3/T4.
3. Branche : main, commit et push directement.

Vigilance : le `REVOKE USAGE ON SCHEMA public FROM PUBLIC` va plus loin que Kollex. Le garder ; si la CI pgTAP ou Playwright casse à cause de lui, revenir au verrou exact de Kollex (migrations 10 et 15) et expliquer ce qui a cassé, sans rouvrir d'autres droits.
