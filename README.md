# HUB

Plateforme multi-applications pour CSE (nom de code). Projet de Lucas et Antoine.
Règles du projet : [`CLAUDE.md`](CLAUDE.md). Historique des tâches : [`docs/phases/`](docs/phases/README.md).

## État actuel (T1 — socle)

- Next.js 16, React 19, Tailwind 4, shadcn/base-ui, motion : une page d'accueil « HUB — socle ».
- Supabase : schéma `platform` vide ; schéma `public` vide et fermé à l'API.
- Pas encore de tables, de connexion ni de proxy.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | lance le site en local (http://localhost:3000) |
| `npm run lint` | ESLint |
| `npm run build` | build + contrôle « aucune clé secrète côté navigateur » |
| `npm run test:db` | tests pgTAP sur la base locale (Docker requis) |
| `npm run test:e2e` | tests Playwright sur la base locale (`SUPABASE_ENV=local`) |
| `npm run db:check-dev` | vérifie que la cible est bien hub-dev |
| `npm run db:push:dev` | applique les migrations sur hub-dev (après vérification de la cible) |

Configuration : copier `.env.example` en `.env.local` ; voir [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Intégration continue

À chaque envoi sur `main` : lint, types, build, tests pgTAP et Playwright sur une base Supabase locale jetable (`.github/workflows/ci.yml`). Aucun test ne vise hub-dev ni la prod.
