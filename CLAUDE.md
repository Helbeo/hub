# HUB — Plateforme multi-applications pour CSE

Nom de code « HUB » (nom et domaine définitifs non choisis). Projet de Lucas et Antoine.
Lucas n'est pas développeur : explique brièvement ce que tu fais, livre des fichiers complets, et termine chaque tâche par une procédure de test manuelle.

## Règles absolues
- Le dépôt `Helbeo/kollek` (Kollex) est une RÉFÉRENCE EN LECTURE SEULE, attaché à la session pour être lu. Ne jamais y écrire, y committer, y pousser, ni toucher à sa base (`kollek-dev`, prod) ou à son déploiement. Seul le dépôt `Helbeo/hub` est modifié. Seules exceptions (décisions de Lucas du 09/12/2026 et du 22/12/2026), par `src/lib/supabase/kollex.ts` (clé `KOLLEX_SECRET_KEY`) : à la création d'un client avec la case Kollex, ou quand le super-admin ouvre Kollex à un client existant, le serveur du HUB crée le CSE et son premier admin dans la base de Kollex ; à la suppression d'un client, il supprime le CSE de même sous-domaine dans Kollex (données, comptes des membres, images). Rien d'autre.
- Branche : main pour le socle. Modules (PRONOS…) : travail sur une branche + PR relue par Lucas avant fusion sur main (décision du 05/12/2026). Un commit par modification (même règle que Kollex). Rien sur hub-dev avant fusion.
- Next.js 16 a des changements incompatibles : lis le guide dans `node_modules/next/dist/docs/` avant d'écrire du code Next (voir AGENTS.md de Kollex).
- Les tests pgTAP et Playwright tournent dans la CI GitHub Actions sur une base Supabase locale jetable (copie de `.github/workflows/ci.yml` de Kollex). Aucun test ne vise `hub-dev` ni la prod.
- Avant d'écrire un pattern déjà résolu dans Kollex, lis l'équivalent Kollex et adapte-le : `src/lib/tenant.ts`, `src/proxy.ts`, `join_org`, `current_org_id()`, `is_org_admin()`, tests pgTAP d'isolation, contrôles au build. Ne réinvente pas.
- `platform.organizations` et `platform.memberships` restent compatibles avec `organizations` et `profiles` de Kollex (mêmes noms de colonnes et types quand le concept est le même) : la future migration doit être un simple mapping. Signale toute divergence.
- Toute modification de base passe par une migration versionnée dans `supabase/migrations/`. Jamais de modification manuelle dans l'interface Supabase.
- Rien dans le schéma `public`. GRANT explicites par schéma.
- Aucune autre méthode de connexion (mot de passe, anonyme, OAuth, téléphone) ne doit être activée sans revoir join_org et la création de compte par le serveur. (Contrôlé dans la CI : `tests/unit/auth-config.test.ts`.)

## Stack
Next.js 16 (App Router, Server Actions, `src/proxy.ts`), React 19, TypeScript strict, Tailwind 4, shadcn/base-ui, motion, PWA.
Supabase région UE : Postgres, Auth (lien magique), Storage, pg_cron. Vercel.
Tests : pgTAP (`supabase test db`) pour RLS/isolation, Playwright pour l'e2e.

## Architecture
- Une app Next.js, un projet Supabase. Un schéma SQL par périmètre : `platform` (socle), `pronos`, plus tard `kollek`.
- Module par chemin : `<cse>.<domaine>/pronos`, `/kollex`. Le CSE est déduit du sous-domaine par le proxy ; les modules lisent le CSE résolu, ils ne le calculent jamais.
- En dev uniquement : sélection du CSE par `?cse=` (comme Kollex). Doit être impossible en production.
- Connexion par lien magique, centralisée dans la plateforme, sur le sous-domaine du CSE : `<cse>.<domaine>/connexion`, page unique aux couleurs du CSE (`get_org_public`). Aucun module n'a sa propre page de connexion. Domaine racine : toujours 404.
- Cookie de session limité au sous-domaine (host-only, comme Kollex), `httpOnly`, `secure` hors local, `sameSite=lax`. Déconnexion locale (`scope: "local"`) : elle ne ferme pas les sessions des autres sous-domaines.
- Résistance aux filtres anti-phishing (Safe Links…) : ouvrir le lien ne consomme rien. Le lien de l'e-mail pointe vers `/auth/confirmer?token_hash=…&type=email`, qui affiche un bouton « Me connecter » ; c'est le clic (Server Action, POST) qui appelle `verifyOtp`. L'e-mail contient aussi le code à 8 chiffres (6 avant le 14/12/2026, encore acceptés), saisissable sur `/connexion`. Pas de flux PKCE (il échoue si l'e-mail est ouvert sur un autre appareil). L'adresse de retour (`RedirectTo`) ne contient jamais de paramètre.
- `shouldCreateUser: false` et inscriptions publiques fermées : un compte n'est créé que par le serveur (clé secrète, `src/lib/supabase/admin.ts`), et seulement si `platform.can_join` l'autorise (T5b). Réponse identique, en un temps comparable, que le compte existe ou non : aucune énumération des comptes.
- L'e-mail de connexion ne part que si l'adresse a sa place sur CE CSE (`platform.can_join` : membre de ce CSE, invitation en cours, domaine autorisé). Membre d'un autre CSE, adresse inconnue, membre retiré : rien, avec la même réponse et le même délai (1,5 s minimum, envoi après la réponse par `after()`) (T6d).
- Après connexion : compte membre d'un autre CSE (code ou lien utilisé sur le mauvais CSE) → déconnexion locale et même refus qu'un code faux ou un lien invalide ; aucun écran ne nomme l'autre CSE (encadré de secours neutre : « Ce compte n'a pas accès à ce CSE. »). Compte sans CSE → page `/bienvenue` (nom affiché, `join_org`) ; refus de `join_org` → son message, puis déconnexion locale.
- Socle `platform` : organizations (subdomain, email_domains, settings, branding), memberships (user_id, org_id, role), org_modules (modules activés + rôles par module), invitations, platform_admins, audit_log. Prévus, pas encore créés : notifications, badges communs (les badges de JARGO sont calculés dans son schéma).
- V1 : un compte = un CSE (unique sur `memberships.user_id`).
- Super-admin séparé des clients (décision de Lucas, 21/12/2026) : un compte est soit super-admin, soit membre d'un client, jamais les deux (triggers, migration 42). La console `admin.<domaine>` porte tout ce qui est réservé au super-admin (les clients ; rien de PRONOS, décision du 22/12/2026) ; rien côté client n'y mène.
- `platform_private.current_org_id()` et `platform_private.is_org_admin()` lisent `platform.memberships`. Pas de hook de claims JWT en v1.
- Isolation : `org_id` sur toute table métier, RLS en double verrou (GRANT + politiques), FK composites `(id, org_id)`, écritures uniquement via fonctions `security definer` (avec `set search_path = ''`).
- Toute lecture applicative filtre explicitement sur l'`org_id` du CSE résolu, même si la RLS le ferait déjà : un super-admin voit tous les CSE par la RLS. (Contrôlé : `tests/unit/lectures-cse.test.ts`, exceptions nommées.)
- Storage : bucket public pour assets communs, buckets privés avec politiques par `org_id`.
- Tâches pg_cron préfixées par module (`pronos_*`, `kollek_*`).
- Fonctions et schémas :
  - `platform_private` = fonctions jamais appelées par l'API (aide RLS comme `current_org_id()`, `is_org_admin()`, `is_platform_admin()` ; fonctions internes) et tables internes. Jamais exposé par l'API (`scripts/check-exposed-schemas.mjs`). USAGE + EXECUTE pour `authenticated` sur les seules fonctions d'aide RLS.
  - `platform` = toute fonction appelée par l'API, y compris celles réservées à `service_role` (ex. `join_org` pour `authenticated`, `can_join` pour `service_role`). L'alerte advisor « security definer function executable » (0028/0029, `anon`/`authenticated`) y est une exception voulue, listée nommément dans le plan de la tâche et contrôlée par les tests pgTAP ; la liste des fonctions réservées à `service_role` est fermée de la même façon.
- Extension `pg_graphql` désactivée (le HUB n'utilise pas GraphQL ; sinon l'advisor signale chaque table lisible).

## Façon de travailler
- Tâches de 1 à 2 h, autonomes et testables. Même organisation que Kollex : `docs/phases/demande-*.md` et `plan-*.md`.
- Avant chaque proposition, vérifie l'impact sur l'isolation entre CSE et sur la migration de Kollex.
- Si une décision n'est pas prise, demande au lieu de supposer.
- Fin de tâche : `npm run lint` et `npm run build` passent, puis la CI (lint, build, pgTAP, Playwright) est verte après le push.
- Secrets : jamais dans le dépôt, la conversation ou une variable `NEXT_PUBLIC_*`. Jetons demandés par formulaire sécurisé, comme pour Kollex.
- Messages en français.
