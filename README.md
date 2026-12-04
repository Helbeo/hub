# HUB

Plateforme multi-applications pour CSE (nom de code). Projet de Lucas et Antoine.
Règles du projet : [`CLAUDE.md`](CLAUDE.md). Historique des tâches : [`docs/phases/`](docs/phases/README.md).

## État actuel (T5a — invitations, côté base)

- Next.js 16, React 19, Tailwind 4, shadcn/base-ui, motion.
- Chaque CSE est servi sur `<cse>.<ROOT_DOMAIN>` (en local : `demo-a.localhost:3000`) ; en dev, aussi par `?cse=demo-a`. Le proxy (`src/proxy.ts`) résout le CSE et vérifie qu'il existe : sinon 404 « CSE introuvable » (domaine racine compris), et 503 si la base ne répond pas. Il rafraîchit ensuite la session.
- Connexion sur `<cse>.<domaine>/connexion` : e-mail, puis lien (`/auth/confirmer`, bouton « Me connecter ») ou code à 6 chiffres. Cookie de session limité au sous-domaine. Comptes existants uniquement (pas d'inscription).
- Supabase : schéma `platform` (CSE, entités, membres, super-admins, invitations, journal ; RLS et isolation entre CSE ; `get_org_public` lisible avant connexion ; RPC `join_org`, `create_invitation`, `revoke_invitation`) ; `platform_private` (fonctions d'aide RLS et internes, `can_join` et `record_join_attempt` pour le serveur, limitation des essais ; non exposé) ; `public` vide et fermé à l'API. Rejoindre un CSE depuis l'application : T5b.
- Base locale et CI : CSE `demo-a` et `demo-b`, avec `membre@demo-x.test` et `admin@demo-x.test`, et `sans-cse@hub.test` (`supabase/seed.sql`, jamais envoyé sur hub-dev). E-mails lisibles dans Mailpit : http://127.0.0.1:54324.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | lance le site en local (http://localhost:3000) |
| `npm run lint` | ESLint + contrôle des schémas exposés |
| `npm run test:unit` | tests unitaires (choix du CSE, cache, filtre des migrations) |
| `npm run build` | tests unitaires, build + contrôle « aucune clé secrète côté navigateur » |
| `npm run test:db` | tests pgTAP sur la base locale (Docker requis) |
| `npm run test:e2e` | tests Playwright sur la base locale (`SUPABASE_ENV=local`) |
| `npm run db:check-dev` | vérifie que la cible est bien hub-dev |
| `npm run db:push:dev` | applique les migrations sur hub-dev (après vérification de la cible ; `-- --dry-run` : essai à blanc) |

Configuration : copier `.env.example` en `.env.local` ; voir [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Intégration continue

À chaque envoi sur `main` : lint, types, tests unitaires, build, tests pgTAP et Playwright sur une base Supabase locale jetable (`.github/workflows/ci.yml`). Aucun test ne vise hub-dev ni la prod. Captures des écrans clés : artefact `captures-ecrans` de chaque exécution (GitHub → Actions → exécution → *Artifacts*).
